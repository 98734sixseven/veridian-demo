// Veridian Studio v2 — ChatGPT-Style Unified Conversational AI Agent
// One big prompt field that handles KPIs, Forecasts, SQL, Dashboards, Measures, Alerts, CSVs, RAG & Operations.
import { exportCsv } from "../report-charts.js";
import { bindEvidence, evidenceCards } from "./omni-search.js";
import {
  api,
  esc,
  evaluateTargetStatus,
  formatMetricValue,
  getMetricPolarity,
  loadCoreWorkspace,
  toast,
  updateGlobalBadges,
  v2
} from "./core.js";

function storageKey() {
  return `veridian.v2.agentThreads.${v2.demoData ? "demo" : "live"}.${v2.personaId}`;
}

function loadThreads() {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(storageKey()) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveThreads(threads) {
  try {
    sessionStorage.setItem(storageKey(), JSON.stringify(threads.slice(0, 12)));
  } catch {}
}

function renderSimpleMarkdown(md) {
  const lines = String(md || "").split("\n");
  const html = [];
  let inList = false;
  const inline = (txt) =>
    esc(txt)
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>")
      .replace(/`([^`]+)`/g, "<code>$1</code>");

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      if (inList) {
        html.push("</ul>");
        inList = false;
      }
      continue;
    }
    if (line.startsWith("- ") || line.startsWith("* ")) {
      if (!inList) {
        html.push('<ul class="v2-chat-list">');
        inList = true;
      }
      html.push(`<li>${inline(line.slice(2))}</li>`);
    } else {
      if (inList) {
        html.push("</ul>");
        inList = false;
      }
      html.push(`<p>${inline(line)}</p>`);
    }
  }
  if (inList) html.push("</ul>");
  return html.join("");
}

function renderArtifactHtml(art, msgIdx, artIdx) {
  const idPrefix = `art-${msgIdx}-${artIdx}`;
  const d = art.data || {};

  if (art.kind === "SEARCH_RESULTS") return evidenceCards(d.hits || []);
  if (art.kind === "FORECAST") {
    const m = d.measure || {};
    const fc = d.forecast || {};
    const pts = fc.points || [];
    const hist = (d.primary?.groups || []).slice(-6);
    const allVals = [...hist.map((g) => Number(g.value || 0)), ...pts.map((p) => Number(p.upper ?? p.value ?? 0))];
    const maxV = Math.max(1, ...allVals);

    return `<div class="v2-agent-artifact">
      <div class="v2-between">
        <div>
          <div class="v2-eyebrow">Forecast</div>
          <strong>${esc(art.title)}</strong>
          <div class="v2-desc">${esc(art.subtitle || "")}</div>
        </div>
        <span class="v2-pill v2-pill-green">${esc(fc.method || "Forecast")}</span>
      </div>
      ${
        hist.length || pts.length
          ? `<div class="v2-fc-bars">
              ${hist
                .map(
                  (g) => `<div class="v2-fc-col">
                    <div class="v2-fc-bar actual" style="height:${Math.max(8, Math.round((Math.max(0, Number(g.value || 0)) / maxV) * 86))}px" title="Actual ${esc(g.label)}: ${esc(formatMetricValue(g.value, m.currency, m.unit))}"></div>
                    <span>${esc(String(g.label || "").slice(-5))}</span>
                  </div>`
                )
                .join("")}
              ${pts
                .map(
                  (p) => `<div class="v2-fc-col">
                    <div class="v2-fc-bar projected" style="height:${Math.max(8, Math.round((Math.max(0, Number(p.value || 0)) / maxV) * 86))}px" title="Forecast ${esc(p.label)}: ${esc(formatMetricValue(p.value, m.currency, m.unit))}"></div>
                    <span>${esc(String(p.label || "").slice(-5))}</span>
                  </div>`
                )
                .join("")}
            </div>`
          : ""
      }
      <div class="table-wrap" style="margin-top:10px"><table>
        <thead><tr><th>Future Period</th><th>Projected</th><th>Lower Bound</th><th>Upper Bound</th></tr></thead>
        <tbody>${pts
          .map(
            (pt) => `<tr>
              <td><strong>${esc(pt.label)}</strong></td>
              <td><strong>${esc(formatMetricValue(pt.value, m.currency, m.unit))}</strong></td>
              <td>${esc(formatMetricValue(pt.lower ?? pt.low, m.currency, m.unit))}</td>
              <td>${esc(formatMetricValue(pt.upper ?? pt.high, m.currency, m.unit))}</td>
            </tr>`
          )
          .join("")}</tbody>
      </table></div>
    </div>`;
  }

  if (art.kind === "KPI_RESULT") {
    const m = d.measure || {};
    const groups = d.primary?.groups || [];
    const maxG = Math.max(1, ...groups.map((g) => Math.abs(Number(g.value || 0))));
    return `<div class="v2-agent-artifact">
      <div class="v2-between">
        <div>
          <div class="v2-eyebrow">Certified Measure</div>
          <strong>${esc(art.title)}</strong>
          <div class="v2-desc">${esc(art.subtitle || "")}</div>
        </div>
        <div class="v2-kpi-num" style="margin:0">${esc(formatMetricValue(d.primary?.value, m.currency, m.unit))}</div>
      </div>
      ${
        groups.length
          ? `<div class="report-bars" style="margin-top:10px">
              ${groups
                .slice(0, 10)
                .map(
                  (g) => `<div class="report-bar-row">
                    <span style="font-weight:600">${esc(g.label ?? "(Missing)")}</span>
                    <div class="v2-meter-track"><div class="v2-meter-fill" style="width:${Math.max(5, (Math.abs(Number(g.value || 0)) / maxG) * 100)}%"></div></div>
                    <span>${esc(formatMetricValue(g.value, m.currency, m.unit))}</span>
                  </div>`
                )
                .join("")}
            </div>`
          : ""
      }
    </div>`;
  }

  if (art.kind === "SQL_TABLE") {
    const cols = d.columns || [];
    const rows = d.rows || [];
    return `<div class="v2-agent-artifact">
      <div class="v2-between" style="margin-bottom:8px">
        <div>
          <div class="v2-eyebrow">Lakehouse Data</div>
          <strong>${esc(art.title)}</strong>
          <div class="v2-desc">${esc(art.subtitle || "")}</div>
        </div>
        <div class="v2-row">
          ${d.compiledSql ? `<button type="button" class="v2-btn v2-btn-sm" data-agent-open-sql="${esc(idPrefix)}">Open in SQL Lab →</button>` : ""}
          ${rows.length ? `<button type="button" class="v2-btn v2-btn-sm" data-agent-csv="${esc(idPrefix)}">Export CSV</button>` : ""}
        </div>
      </div>
      ${
        d.compiledSql
          ? `<details style="margin-bottom:8px"><summary style="cursor:pointer;font-size:12px;font-weight:600;color:var(--ink-secondary)">View compiled SQL</summary><pre class="v2-code" style="margin-top:6px">${esc(d.compiledSql)}</pre></details>`
          : ""
      }
      ${
        cols.length
          ? `<div class="table-wrap" style="max-height:260px;overflow:auto"><table>
              <thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead>
              <tbody>${rows
                .slice(0, 20)
                .map((r) => `<tr>${cols.map((c) => `<td>${esc(Array.isArray(r) ? r[cols.indexOf(c)] : r[c] ?? "—")}</td>`).join("")}</tr>`)
                .join("")}</tbody>
            </table></div>`
          : ""
      }
    </div>`;
  }

  if (art.kind === "CREATED_ASSET") {
    const type = d.assetType;
    return `<div class="v2-agent-artifact" style="border-color:var(--brand-border);background:#f7fefb">
      <div class="v2-between" style="align-items:center">
        <div>
          <div class="v2-eyebrow">Created ${esc(type)}</div>
          <strong>${esc(art.title)}</strong>
          <div class="v2-desc">${esc(art.subtitle || "")}</div>
        </div>
        <div class="v2-row">
          ${d.value != null ? `<span class="v2-kpi-num" style="font-size:20px;margin:0">${esc(formatMetricValue(d.value, d.currency, d.unit))}</span>` : ""}
          ${
            type === "REPORT"
              ? `<button type="button" class="v2-btn v2-btn-primary v2-btn-sm" data-agent-goto-rep="${esc(d.id)}">Open Dashboard →</button>`
              : type === "MEASURE"
              ? `<button type="button" class="v2-btn v2-btn-primary v2-btn-sm" data-agent-goto-meas="${esc(d.id)}">Open Measure →</button>`
              : `<button type="button" class="v2-btn v2-btn-primary v2-btn-sm" data-agent-goto-alerts="1">Open Alerts →</button>`
          }
        </div>
      </div>
    </div>`;
  }

  if (art.kind === "REPORT_SUMMARY") {
    const tiles = d.tiles || [];
    return `<div class="v2-agent-artifact">
      <div class="v2-between" style="margin-bottom:10px">
        <div>
          <div class="v2-eyebrow">Dashboard Snapshot</div>
          <strong>${esc(art.title)}</strong>
          <div class="v2-desc">${esc(art.subtitle || "")}</div>
        </div>
        <button type="button" class="v2-btn v2-btn-sm" data-agent-goto-rep="${esc(d.reportId)}">Open Full Report →</button>
      </div>
      <div class="v2-grid-3">
        ${tiles
          .slice(0, 3)
          .map((t) => {
            const polarity = getMetricPolarity(t);
            const st = evaluateTargetStatus(t.value, t.targetValue, t.currency, t.unit, polarity);
            return `<div class="v2-card v2-card-subtle">
              <div class="v2-kpi-label">${esc(t.title)}</div>
              <div class="v2-kpi-num" style="font-size:20px">${esc(formatMetricValue(t.value, t.currency, t.unit))}</div>
              ${st ? `<span class="v2-pill ${st.pillClass}">${esc(st.headline)}</span>` : `<span class="v2-desc">${t.rows ?? 0} rows</span>`}
            </div>`;
          })
          .join("")}
      </div>
    </div>`;
  }

  if (art.kind === "BREACH_DIAGNOSIS") {
    const cols = d.columns || [];
    const rows = d.rows || [];
    return `<div class="v2-agent-artifact" style="border-color:var(--danger-border)">
      <div class="v2-between" style="margin-bottom:8px">
        <div>
          <div class="v2-eyebrow" style="color:var(--danger)">Threshold Breach &amp; Affected Rows</div>
          <strong>${esc(art.title)}</strong>
          <div class="v2-desc">${esc(art.subtitle || "")}</div>
        </div>
        <button type="button" class="v2-btn v2-btn-sm" data-agent-goto-alerts="1">Manage Alerts →</button>
      </div>
      ${
        cols.length && rows.length
          ? `<div class="table-wrap"><table>
              <thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead>
              <tbody>${rows.map((r) => `<tr>${cols.map((c) => `<td>${esc(r[c] ?? "—")}</td>`).join("")}</tr>`).join("")}</tbody>
            </table></div>`
          : ""
      }
    </div>`;
  }

  if (art.kind === "CASCADE_SIM") {
    const sim = d.simulation || {};
    return `<div class="v2-agent-artifact">
      <div class="v2-between">
        <div>
          <div class="v2-eyebrow">Supply Chain Cascade Simulation</div>
          <strong>${esc(art.title)}</strong>
          <div class="v2-desc">${esc(art.subtitle || "")}</div>
        </div>
        <button type="button" class="v2-btn v2-btn-sm" data-agent-goto-ops="1">Open Map →</button>
      </div>
      <ul class="v2-chat-list" style="margin-top:8px">
        ${(sim.impactedNodes || [])
          .slice(0, 6)
          .map((n) => `<li><strong>${esc(n.title)}</strong> (${esc(n.jurisdiction)}) — <strong>${n.impactScore}%</strong> impact (${n.hopDistance}-hop)</li>`)
          .join("")}
      </ul>
    </div>`;
  }

  if (art.kind === "PROPOSAL") {
    const p = d.proposal || {};
    return `<div class="v2-agent-artifact" style="border-color:var(--amber-border);background:var(--amber-soft)">
      <div class="v2-between">
        <div>
          <div class="v2-eyebrow" style="color:var(--amber)">EU AI Act Art. 14 Human Oversight</div>
          <strong>${esc(art.title)}</strong>
          <div class="v2-desc">${esc(p.aiRationale || art.subtitle || "")}</div>
        </div>
        <span class="v2-pill v2-pill-amber" data-prop-badge="${esc(p.id)}">${esc(p.status)}</span>
      </div>
      ${
        p.status === "PENDING_HUMAN_REVIEW"
          ? `<div class="v2-row" style="margin-top:10px" data-prop-actions="${esc(p.id)}">
              <button type="button" class="v2-btn v2-btn-primary v2-btn-sm" data-chat-prop="${esc(p.id)}" data-dec="APPROVE">Approve &amp; Execute</button>
              <button type="button" class="v2-btn v2-btn-danger v2-btn-sm" data-chat-prop="${esc(p.id)}" data-dec="REJECT">Reject</button>
            </div>`
          : ""
      }
    </div>`;
  }

  return "";
}

export async function renderAgent(canvas, navigate) {
  let threads = loadThreads();
  let activeThread = threads[0] || {
    id: `chat-${Date.now()}`,
    title: "New conversation",
    context: {},
    messages: []
  };
  let pendingCsv = null; // { fileName, csvText }
  let sending = false;

  const STARTERS = [
    { icon: "⌕", title: "Search documents & media", prompt: "Search OmniFinder for warehouse" },
    { icon: "⚡", title: "Executive briefing & breaches", prompt: "What needs my attention today? Show active breaches and affected rows." },
    { icon: "📈", title: "Forecast KPIs", prompt: "Forecast European Revenue for the next 6 months" },
    { icon: "🗄️", title: "Query data in SQL", prompt: "Show revenue and order count by status from ds_eu_orders" },
    { icon: "✨", title: "Create a measure", prompt: "Create a measure for average revenue on EU Enterprise Orders" },
    { icon: "📊", title: "Build a dashboard", prompt: "Build a dashboard with European Revenue, Gross Margin %, and Late Order Share %" },
    { icon: "🌍", title: "Simulate disruption", prompt: "Simulate a supply chain disruption at our highest-risk European facility" }
  ];

  function persistActive() {
    if (!activeThread.messages.length) return;
    const idx = threads.findIndex((t) => t.id === activeThread.id);
    if (idx >= 0) threads[idx] = activeThread;
    else threads.unshift(activeThread);
    saveThreads(threads);
  }

  async function submitMessage(text) {
    const clean = (text || "").trim();
    if ((!clean && !pendingCsv) || sending) return;
    const message = clean || `Upload and summarize ${pendingCsv.fileName}`;
    const attachment = pendingCsv;
    pendingCsv = null;
    sending = true;

    if (!activeThread.messages.length) {
      activeThread.title = message.slice(0, 52);
    }
    activeThread.messages.push({
      role: "user",
      content: message,
      attachmentName: attachment?.fileName || null
    });
    paint();

    try {
      const turn = await api("/api/forge/agent/turn", {
        method: "POST",
        body: JSON.stringify({
          message,
          context: activeThread.context || {},
          ...(attachment ? { csvAttachment: attachment } : {})
        })
      });

      activeThread.context = turn.context || activeThread.context;
      activeThread.messages.push({
        role: "assistant",
        content: turn.replyMarkdown,
        steps: turn.steps || [],
        artifacts: turn.artifacts || [],
        suggestions: turn.suggestions || []
      });
      persistActive();

      // If agent created an asset or ingested CSV, refresh workspace core state silently so sidebar/catalog stay up to date
      if (["INGEST_CSV", "CREATE_MEASURE", "CREATE_DASHBOARD", "CREATE_ALERT"].includes(turn.intent)) {
        await loadCoreWorkspace().catch(() => {});
      }
    } catch (err) {
      activeThread.messages.push({
        role: "assistant",
        content: `I encountered an error: **${err.message}**`,
        steps: [],
        artifacts: [],
        suggestions: ["What needs my attention today?"]
      });
    } finally {
      sending = false;
      paint(true);
    }
  }

  function renderComposerHtml(isHero = false) {
    return `
      <form id="v2-agent-composer" class="v2-composer ${isHero ? "v2-composer-hero" : ""}">
        ${
          pendingCsv
            ? `<div class="v2-composer-attachment">
                <span class="v2-pill v2-pill-green">📄 ${esc(pendingCsv.fileName)} attached</span>
                <button type="button" class="v2-btn v2-btn-ghost v2-btn-sm" id="v2-rm-csv">Remove</button>
              </div>`
            : ""
        }
        <textarea
          id="v2-agent-input"
          rows="${isHero ? 3 : 2}"
          placeholder="Ask anything — forecast KPIs, query SQL, diagnose breaches, build a dashboard, set an alert, or simulate operations…"
          ${sending ? "disabled" : ""}
        ></textarea>
        <div class="v2-composer-bar">
          <div class="v2-row">
            <label class="v2-btn v2-btn-ghost v2-btn-sm" style="cursor:pointer" title="Attach a CSV file to ingest and analyze">
              <input type="file" id="v2-agent-csv" accept=".csv,text/csv" class="hidden" />
              <span>📎 Attach CSV</span>
            </label>
            <span class="v2-desc">All workspace tools active · Enter to send</span>
          </div>
          <button type="submit" class="v2-send-btn" ${sending ? "disabled" : ""} aria-label="Send prompt">
            ${sending ? "Running…" : "Send ↑"}
          </button>
        </div>
      </form>
    `;
  }

  function paint(scrollToEnd = false) {
    const isEmpty = activeThread.messages.length === 0;

    if (isEmpty) {
      canvas.innerHTML = `
        <div class="v2-chat-empty">
          <div class="v2-chat-hero-head">
            ${
              threads.length
                ? `<div style="margin-bottom:14px">
                    <select id="v2-thread-select" aria-label="Recent conversations" style="width:auto;max-width:300px">
                      <option value="">New conversation</option>
                      ${threads.map((t) => `<option value="${esc(t.id)}">${esc(t.title)}</option>`).join("")}
                    </select>
                  </div>`
                : ""
            }
            <div class="v2-agent-orb" aria-hidden="true">✦</div>
            <h2 class="v2-chat-hero-title">What would you like to analyze or build?</h2>
            <p class="v2-desc" style="font-size:14px;max-width:560px;margin:6px auto 0">
              One unified Veridian Agent for forecasts, SQL queries, breach diagnostics, dashboard &amp; measure creation, alerts, and supply-chain simulations.
            </p>
          </div>

          ${renderComposerHtml(true)}

          <div class="v2-starter-grid">
            ${STARTERS.map(
              (s, i) => `<button type="button" class="v2-starter-card" data-starter="${i}">
                <span class="v2-starter-icon">${s.icon}</span>
                <div>
                  <strong>${esc(s.title)}</strong>
                  <div class="v2-desc">${esc(s.prompt)}</div>
                </div>
              </button>`
            ).join("")}
          </div>
        </div>
      `;
    } else {
      const lastMsg = activeThread.messages[activeThread.messages.length - 1];
      const suggestions = !sending && lastMsg?.role === "assistant" ? lastMsg.suggestions || [] : [];

      canvas.innerHTML = `
        <div class="v2-chat-shell">
          <div class="v2-chat-toolbar">
            <div class="v2-row">
              <select id="v2-thread-select" aria-label="Conversation history" style="width:auto;max-width:320px;font-weight:600">
                ${[activeThread, ...threads.filter((t) => t.id !== activeThread.id)]
                  .map((t) => `<option value="${esc(t.id)}" ${t.id === activeThread.id ? "selected" : ""}>${esc(t.title)}</option>`)
                  .join("")}
              </select>
            </div>
            <div class="v2-row">
              <button type="button" class="v2-btn v2-btn-sm" id="v2-new-chat">+ New chat</button>
              <button type="button" class="v2-btn v2-btn-ghost v2-btn-sm" id="v2-clear-chats">Clear history</button>
            </div>
          </div>

          <div class="v2-chat-thread" id="v2-chat-thread">
            ${activeThread.messages
              .map((m, mIdx) => {
                if (m.role === "user") {
                  return `<div class="v2-msg-user">
                    <div class="v2-bubble-user">
                      ${m.attachmentName ? `<div style="margin-bottom:4px"><span class="v2-pill v2-pill-green">📄 ${esc(m.attachmentName)}</span></div>` : ""}
                      ${esc(m.content)}
                    </div>
                  </div>`;
                }
                const steps = m.steps || [];
                const totalMs = steps.reduce((acc, s) => acc + (s.durationMs || 0), 0);
                return `<div class="v2-msg-assistant">
                  <div class="v2-agent-avatar" aria-hidden="true">✦</div>
                  <div class="v2-msg-content">
                    ${
                      steps.length
                        ? `<details class="v2-tool-trace">
                            <summary>✓ Used ${steps.length} tool${steps.length > 1 ? "s" : ""} · ${esc(steps.map((s) => s.label).join(" → "))} (${totalMs}ms)</summary>
                            <div class="v2-tool-trace-list">
                              ${steps
                                .map(
                                  (s) =>
                                    `<div><code>${esc(s.tool)}</code> — ${esc(s.label)} <span class="v2-desc">(${s.durationMs}ms · ${esc(s.status)})</span></div>`
                                )
                                .join("")}
                            </div>
                          </details>`
                        : ""
                    }
                    <div class="v2-prose">${renderSimpleMarkdown(m.content)}</div>
                    ${(m.artifacts || []).map((art, aIdx) => renderArtifactHtml(art, mIdx, aIdx)).join("")}
                  </div>
                </div>`;
              })
              .join("")}

            ${
              sending
                ? `<div class="v2-msg-assistant">
                    <div class="v2-agent-avatar" aria-hidden="true">✦</div>
                    <div class="v2-msg-content"><p class="v2-desc">Inspecting workspace data and running tools…</p></div>
                  </div>`
                : ""
            }

            ${
              suggestions.length
                ? `<div class="v2-row" style="padding-left:38px;margin-top:4px">
                    ${suggestions.map((sug) => `<button type="button" class="v2-chip" data-followup="${esc(sug)}">${esc(sug)} →</button>`).join("")}
                  </div>`
                : ""
            }
          </div>

          <div class="v2-chat-Dock">
            ${renderComposerHtml(false)}
          </div>
        </div>
      `;
    }

    // Bind composer & starters
    const form = canvas.querySelector("#v2-agent-composer");
    const input = canvas.querySelector("#v2-agent-input");

    input?.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        form?.requestSubmit();
      }
    });

    form?.addEventListener("submit", (e) => {
      e.preventDefault();
      void submitMessage(input?.value || "");
    });

    canvas.querySelector("#v2-agent-csv")?.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      pendingCsv = { fileName: file.name, csvText: await file.text() };
      paint();
      canvas.querySelector("#v2-agent-input")?.focus();
    });
    canvas.querySelector("#v2-rm-csv")?.addEventListener("click", () => {
      pendingCsv = null;
      paint();
    });

    canvas.querySelectorAll("[data-starter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const st = STARTERS[Number(btn.dataset.starter)];
        if (st) void submitMessage(st.prompt);
      });
    });

    canvas.querySelectorAll("[data-followup]").forEach((chip) => {
      chip.addEventListener("click", () => void submitMessage(chip.dataset.followup));
    });

    canvas.querySelector("#v2-new-chat")?.addEventListener("click", () => {
      activeThread = { id: `chat-${Date.now()}`, title: "New conversation", context: {}, messages: [] };
      paint();
      canvas.querySelector("#v2-agent-input")?.focus();
    });

    canvas.querySelector("#v2-clear-chats")?.addEventListener("click", () => {
      threads = [];
      saveThreads([]);
      activeThread = { id: `chat-${Date.now()}`, title: "New conversation", context: {}, messages: [] };
      paint();
    });

    canvas.querySelector("#v2-thread-select")?.addEventListener("change", (e) => {
      const picked = threads.find((t) => t.id === e.target.value);
      if (picked) {
        activeThread = picked;
        paint(true);
      }
    });

    bindEvidence(canvas);
    // Bind inline artifact action buttons
    canvas.querySelectorAll("[data-agent-goto-rep]").forEach((btn) => {
      btn.addEventListener("click", () => {
        v2.activeReportId = btn.dataset.agentGotoRep;
        v2.reportStudioMode = false;
        navigate("reports");
      });
    });
    canvas.querySelectorAll("[data-agent-goto-meas]").forEach((btn) => {
      btn.addEventListener("click", () => {
        v2.selectedMeasureId = btn.dataset.agentGotoMeas;
        v2.subRoute.explore = "measures";
        navigate("explore");
      });
    });
    canvas.querySelectorAll("[data-agent-goto-alerts]").forEach((btn) => {
      btn.addEventListener("click", () => {
        v2.subRoute.inbox = "alerts";
        navigate("inbox");
      });
    });
    canvas.querySelectorAll("[data-agent-goto-ops]").forEach((btn) => {
      btn.addEventListener("click", () => {
        v2.subRoute.inbox = "ops";
        navigate("inbox");
      });
    });

    // SQL Lab handoff & CSV export from SQL_TABLE artifacts
    canvas.querySelectorAll("[data-agent-open-sql]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const [, mIdx, aIdx] = btn.dataset.agentOpenSql.split("-").map(Number);
        const art = activeThread.messages[mIdx]?.artifacts?.[aIdx];
        if (art?.data?.compiledSql) {
          v2.preselectedSql = art.data.compiledSql;
          v2.subRoute.explore = "sql";
          navigate("explore");
        }
      });
    });
    canvas.querySelectorAll("[data-agent-csv]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const [, mIdx, aIdx] = btn.dataset.agentCsv.split("-").map(Number);
        const art = activeThread.messages[mIdx]?.artifacts?.[aIdx];
        if (art?.data?.columns && art?.data?.rows) {
          const cols = art.data.columns;
          const rows = art.data.rows.map((r) => cols.map((c, idx) => (Array.isArray(r) ? r[idx] : r[c] ?? "")));
          exportCsv("veridian-agent-result.csv", [cols, ...rows]);
        }
      });
    });

    // Inline Art. 14 Approval / Rejection right inside chat!
    canvas.querySelectorAll("[data-chat-prop]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const propId = btn.dataset.chatProp;
        const decision = btn.dataset.dec;
        try {
          await api(`/api/minerva/proposals/${encodeURIComponent(propId)}/decide`, {
            method: "POST",
            body: JSON.stringify({ decision, reviewNote: `Adjudicated inline in Veridian AI Agent` })
          });
          const badge = canvas.querySelector(`[data-prop-badge="${propId}"]`);
          if (badge) {
            badge.textContent = decision === "APPROVE" ? "APPROVED_AND_EXECUTED" : "REJECTED";
            badge.className = `v2-pill ${decision === "APPROVE" ? "v2-pill-green" : "v2-pill-red"}`;
          }
          canvas.querySelector(`[data-prop-actions="${propId}"]`)?.remove();
          updateGlobalBadges();
          toast(decision === "APPROVE" ? "Proposal approved and executed." : "Proposal rejected.");
        } catch (err) {
          toast(err.message, true);
        }
      });
    });

    if (scrollToEnd) {
      canvas.scrollTop = canvas.scrollHeight;
    } else if (isEmpty) {
      input?.focus();
    }
  }

  paint();

  // If navigated here from a Report Tile "Ask" button or Home with a contextual prompt, auto-run it immediately!
  if (v2.askContext?.prompt) {
    const incoming = v2.askContext;
    v2.askContext = null;
    if (incoming.measureKey) {
      const [mId, mVer] = incoming.measureKey.split(":");
      activeThread.context = {
        ...(activeThread.context || {}),
        lastMeasureId: mId,
        lastMeasureVersion: Number(mVer) || 1
      };
    }
    if (incoming.activeFilter) {
      activeThread.context = { ...(activeThread.context || {}), activeFilter: incoming.activeFilter };
    }
    await submitMessage(incoming.prompt);
  }
}
