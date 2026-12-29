import { prepareLab, usesServerLab, mountServerLab } from "./jupyter-server.js?v=2";
// Veridian Studio v2 — Home, Reports (Reader + No-Code Dashboard Builder), and Explore
import { downloadChartPng, exportCsv, mountTileChart } from "../report-charts.js";
import {
  applyWidgetStyle,
  mountDashboardBuilder,
  NON_DATA_WIDGETS,
  renderStaticWidgetContent,
  THEME_PRESETS
} from "./dashboard-builder.js?v=2";
import { getFavoriteDashboardIds, renderDashboardsLibrary, toggleFavoriteDashboard } from "./dashboards-library.js?v=1";
import {
  api,
  BIZ_CLASS,
  closeDrawer,
  demoRestrictionReason,
  ensureObjectsAndProposals,
  esc,
  evaluateTargetStatus,
  formatMetricValue,
  getMetricPolarity,
  loadCoreWorkspace,
  openDrawer,
  renderPolarityGaugeSvg,
  setDemoData,
  setMetricPolarity,
  toast,
  v2,
  workspaceHeaders
} from "./core.js";

const CHART_CHOICES = [
  ["KPI", "KPI Scorecard"],
  ["GAUGE", "Target Gauge"],
  ["BAR", "Horizontal Bar"],
  ["COLUMN", "Vertical Column"],
  ["GROUPED_BAR", "Grouped Bar"],
  ["STACKED_BAR", "Stacked Bar"],
  ["STACKED_100", "100% Stacked Bar"],
  ["LINE", "Time Line"],
  ["AREA", "Time Area"],
  ["COMBO", "Combo (Bar + Line)"],
  ["DONUT", "Donut"],
  ["PIE", "Pie"],
  ["WATERFALL", "Waterfall Bridge"],
  ["PIVOT", "2D Pivot Crosstab"],
  ["HEATMAP", "2D Heatmap"],
  ["FUNNEL", "Funnel"],
  ["TREEMAP", "Treemap"],
  ["SCATTER", "Scatter"],
  ["MAP", "Regional Tile Map"],
  ["TABLE", "Table"],
  ["MARKDOWN", "Narrative Card"]
];

const GRAINS = ["CATEGORY", "HOUR", "DAY", "WEEK", "MONTH", "QUARTER", "YEAR"];
const WINDOWS = [
  ["NONE", "None"],
  ["RUNNING_TOTAL", "Running Total"],
  ["PCT_OF_TOTAL", "% of Total"],
  ["MOVING_AVG_3", "3-Period Moving Avg"],
  ["MOVING_AVG_7", "7-Period Moving Avg"],
  ["POP_DELTA", "Period Delta"],
  ["POP_PCT", "Period % Change"],
  ["RANK", "Rank"]
];

const OPERATIONS = [
  ["COUNT", "Count rows"],
  ["SUM", "Sum"],
  ["AVG", "Average"],
  ["MIN", "Minimum"],
  ["MAX", "Maximum"],
  ["DISTINCT_COUNT", "Distinct count"],
  ["RATIO", "Ratio of sums (A ÷ B)"],
  ["MEDIAN", "Median (P50)"],
  ["P90", "90th Percentile"],
  ["P95", "95th Percentile"],
  ["COUNT_IF", "Conditional Count"],
  ["SUM_IF", "Conditional Sum"],
  ["SHARE_IF", "Conditional Share (%)"],
  ["FORMULA", "Custom Formula"]
];

const RELATIVE_PRESETS = [
  ["", "All dates"],
  ["LAST_7_DAYS", "Last 7 complete days"],
  ["LAST_30_DAYS", "Last 30 complete days"],
  ["LAST_90_DAYS", "Last 90 complete days"],
  ["THIS_MONTH", "Month to date"],
  ["LAST_MONTH", "Last month"],
  ["THIS_QUARTER", "Quarter to date"],
  ["THIS_YEAR", "Year to date"],
  ["THIS_FISCAL_YEAR", "Current Fiscal Year"]
];

const opt = (val, label, sel = false) =>
  `<option value="${esc(val)}" ${sel ? "selected" : ""}>${esc(label)}</option>`;

async function downloadBinary(path, body, filename) {
  const res = await fetch(path, {
    method: "POST",
    headers: { ...workspaceHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(err.error || `Export failed (${res.status})`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement("a"), { href: url, download: filename }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Inspect underlying dataset rows directly in Right Drawer (used from Home & Alerts!)
 */
export async function inspectDatasetRecordsInDrawer(datasetId, title, filterPredicate = null) {
  openDrawer({
    eyebrow: "Affected Records",
    title,
    html: `<p class="v2-desc">Loading governed records…</p>`
  });
  try {
    const detail = await api(`/api/forge/bi-catalog/datasets/${encodeURIComponent(datasetId)}/preview?limit=100`);
    const cols = detail.columns || Object.keys((detail.rows || [])[0] || {});
    let rows = detail.rows || [];
    if (typeof filterPredicate === "function") {
      rows = rows.filter(filterPredicate);
    }
    openDrawer({
      eyebrow: `${detail.datasetName || datasetId} · ${rows.length} matching rows`,
      title,
      html: rows.length
        ? `<div class="v2-row" style="justify-content:space-between">
            <span class="v2-desc">Showing ${Math.min(50, rows.length)} of ${rows.length} records</span>
            <button type="button" class="v2-btn v2-btn-sm" id="v2-drawer-export-csv">Export CSV</button>
          </div>
          <div class="table-wrap"><table>
            <thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead>
            <tbody>${rows
              .slice(0, 50)
              .map((r) => `<tr>${cols.map((c) => `<td>${esc(r[c] ?? "—")}</td>`).join("")}</tr>`)
              .join("")}</tbody>
          </table></div>`
        : `<p class="v2-desc">No matching records found for your role.</p>`,
      onMount: (body) => {
        body.querySelector("#v2-drawer-export-csv")?.addEventListener("click", () => {
          exportCsv(`${datasetId}-records.csv`, [cols, ...rows.map((r) => cols.map((c) => r[c] ?? ""))]);
        });
      }
    });
  } catch (err) {
    openDrawer({
      eyebrow: "Affected Records",
      title,
      html: `<div class="v2-banner v2-banner-danger">${esc(err.message)}</div>`
    });
  }
}

/* ============================================================================
 * 1. HOME — Welcome to Veridian Studio (Fast Navigation, Resources & Recents)
 * ========================================================================== */
const RECENT_ASSETS_KEY = "veridian.v2.recentAssets";

function loadRecentMap() {
  try {
    return JSON.parse(localStorage.getItem(RECENT_ASSETS_KEY) || "{}");
  } catch {
    return {};
  }
}

function markRecentAsset(type, id) {
  const map = loadRecentMap();
  map[`${type}:${id}`] = Date.now();
  try {
    localStorage.setItem(RECENT_ASSETS_KEY, JSON.stringify(map));
  } catch {}
}

function homeRelTime(ts) {
  if (!ts) return "—";
  const ms = typeof ts === "number" ? ts : Date.parse(ts);
  if (!Number.isFinite(ms)) return "—";
  const sec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (sec < 60) return "Just now";
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day}d ago`;
  return `${Math.floor(day / 30)}mo ago`;
}

export async function renderHome(canvas, navigate) {
  const [nbRes, wfRes] = await Promise.all([
    api("/api/forge/notebooks?summary=1").catch(() => ({ notebooks: [] })),
    api("/api/forge/flows").catch(() => ({ workflows: [] }))
  ]);
  if (v2.route !== "home") return;

  const datasets = v2.datasets || [];
  const reports = v2.reports || [];
  const measures = v2.measures || [];
  const notebooks = nbRes.notebooks || [];
  const workflows = wfRes.workflows || [];
  const breachedCount = (v2.metricsPayload?.metrics || []).filter((m) => m.breached).length;

  let activeTab = "recents";
  let searchQ = "";

  function buildFeed() {
    const recents = loadRecentMap();
    const favs = getFavoriteDashboardIds();
    const items = [
      ...reports.map((r) => ({
        type: "REPORT",
        typeLabel: "Dashboard",
        id: r.id,
        name: r.name,
        sub: r.publishedRevision != null ? "Published" : "Draft",
        ts: Math.max(recents[`REPORT:${r.id}`] || 0, Date.parse(r.savedAt || 0) || 0),
        fav: favs.has(r.id)
      })),
      ...notebooks.map((n) => ({
        type: "NOTEBOOK",
        typeLabel: "Notebook",
        id: n.id,
        name: n.title || n.name || n.id,
        sub: n.language || "Python",
        ts: Math.max(recents[`NOTEBOOK:${n.id}`] || 0, Date.parse(n.updatedAt || n.savedAt || 0) || 0),
        fav: false
      })),
      ...datasets.map((d) => ({
        type: "DATASET",
        typeLabel: "Table",
        id: d.id,
        name: d.name,
        sub: `${Number(d.rowCount || 0).toLocaleString()} rows`,
        ts: Math.max(recents[`DATASET:${d.id}`] || 0, Date.parse(d.lastIngestedAt || d.updatedAt || 0) || 0),
        fav: false
      })),
      ...measures.map((m) => ({
        type: "MEASURE",
        typeLabel: "Measure",
        id: m.id,
        name: m.name,
        sub: `v${m.version} · ${m.operation || "METRIC"}`,
        ts: Math.max(recents[`MEASURE:${m.id}`] || 0, Date.parse(m.updatedAt || 0) || 0),
        fav: false
      })),
      ...workflows.map((w) => ({
        type: "WORKFLOW",
        typeLabel: "Workflow",
        id: w.id,
        name: w.name,
        sub: w.status || "Pipeline",
        ts: Math.max(recents[`WORKFLOW:${w.id}`] || 0, Date.parse(w.updatedAt || 0) || 0),
        fav: false
      }))
    ];

    const q = searchQ.trim().toLowerCase();
    return items
      .filter((it) => {
        if (q && !it.name.toLowerCase().includes(q) && !it.typeLabel.toLowerCase().includes(q) && !it.sub.toLowerCase().includes(q)) {
          return false;
        }
        if (activeTab === "favorites") return it.fav;
        if (activeTab !== "recents") return it.type === activeTab;
        return true;
      })
      .sort((a, b) => (b.ts || 0) - (a.ts || 0))
      .slice(0, 16);
  }

  function openItem(type, id) {
    markRecentAsset(type, id);
    if (type === "REPORT") {
      const rep = reports.find((r) => r.id === id);
      v2.activeReportId = id;
      v2.createNewReportDraft = false;
      v2.reportStudioMode = Boolean(rep && rep.publishedRevision == null && rep.editable);
      void navigate("reports");
    } else if (type === "NOTEBOOK") {
      v2.selectedNotebookId = id;
      v2.jupyterTab = "server";
      void navigate("jupyter");
    } else if (type === "DATASET") {
      v2.selectedDatasetId = id;
      v2.subRoute.data = "catalog";
      void navigate("data");
    } else if (type === "MEASURE") {
      v2.selectedMeasureId = id;
      v2.subRoute.explore = "measures";
      void navigate("explore");
    } else if (type === "WORKFLOW") {
      v2.selectedWorkflowId = id;
      v2.subRoute.automate = "workflows";
      void navigate("automate");
    }
  }

  function paint() {
    const feed = buildFeed();
    const userLabel = v2.bootstrap?.activePersona?.name || "";

    canvas.innerHTML = `<div class="hm-page">
      <section class="hm-hero">
        <div class="v2-between" style="align-items:flex-end;flex-wrap:wrap;gap:10px">
          <div>
            <h1 class="hm-welcome">Welcome to Veridian Studio${userLabel ? `, ${esc(userLabel)}` : ""}</h1>
            <p class="hm-sub">Jump back into your recent dashboards, notebooks, tables, and SQL queries.</p>
          </div>
          ${
            breachedCount
              ? `<button type="button" class="v2-btn v2-btn-sm" id="hm-alerts-pill" style="border-color:#fecdd3;background:#fff1f2;color:#be123c">${breachedCount} active alert${breachedCount === 1 ? "" : "s"} →</button>`
              : ""
          }
        </div>

        <div class="dl-search-wrap" style="margin-bottom:0">
          <svg class="dl-search-ico" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7.5"/><line x1="20" y1="20" x2="16.4" y2="16.4"/></svg>
          <input type="search" class="dl-search-input" id="hm-search" value="${esc(searchQ)}" placeholder="Search dashboards, notebooks, tables, measures… (Enter for Universal Search)" autocomplete="off" />
        </div>
      </section>

      <section class="hm-actions-grid" aria-label="Quick actions">
        <button type="button" class="hm-action-card" id="hm-act-dash">
          <span class="hm-action-ico" style="background:#edf5fc;color:#2272b4">
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3v18h18"/><path d="M7 16v-5M12 16V8M17 16v-9"/></svg>
          </span>
          <span>
            <div class="hm-action-title">Create dashboard</div>
            <div class="hm-action-desc">No-code canvas builder</div>
          </span>
        </button>

        <button type="button" class="hm-action-card" id="hm-act-nb">
          <span class="hm-action-ico" style="background:#f5f3ff;color:#6d28d9">
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4z"/><path d="M8 4v16"/></svg>
          </span>
          <span>
            <div class="hm-action-title">New notebook</div>
            <div class="hm-action-desc">Python, SQL &amp; JupyterLab</div>
          </span>
        </button>

        <button type="button" class="hm-action-card" id="hm-act-sql">
          <span class="hm-action-ico" style="background:#ecfdf5;color:#047857">
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>
          </span>
          <span>
            <div class="hm-action-title">SQL editor</div>
            <div class="hm-action-desc">Query tables &amp; measures</div>
          </span>
        </button>

        <button type="button" class="hm-action-card" id="hm-act-data">
          <span class="hm-action-ico" style="background:#fffbeb;color:#b45309">
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2"><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.66 3.58 3 8 3s8-1.34 8-3V5"/></svg>
          </span>
          <span>
            <div class="hm-action-title">Add data</div>
            <div class="hm-action-desc">Upload CSV or connect source</div>
          </span>
        </button>

        <button type="button" class="hm-action-card" id="hm-act-ai">
          <span class="hm-action-ico" style="background:#fdf2f8;color:#be185d">
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/></svg>
          </span>
          <span>
            <div class="hm-action-title">Ask AI agent</div>
            <div class="hm-action-desc">Analyze &amp; forecast in chat</div>
          </span>
        </button>
      </section>

      <section>
        <div class="v2-eyebrow" style="margin-bottom:8px">Your Resources</div>
        <div class="hm-resources-row">
          <button type="button" class="hm-res-card" data-hm-go="reports">
            <span class="hm-res-label">Dashboards</span>
            <span class="hm-res-count">${reports.length}</span>
          </button>
          <button type="button" class="hm-res-card" data-hm-go="ws-nb">
            <span class="hm-res-label">Notebooks</span>
            <span class="hm-res-count">${notebooks.length}</span>
          </button>
          <button type="button" class="hm-res-card" data-hm-go="data">
            <span class="hm-res-label">Tables</span>
            <span class="hm-res-count">${datasets.length}</span>
          </button>
          <button type="button" class="hm-res-card" data-hm-go="measures">
            <span class="hm-res-label">Measures</span>
            <span class="hm-res-count">${measures.length}</span>
          </button>
          <button type="button" class="hm-res-card" data-hm-go="automate">
            <span class="hm-res-label">Jobs &amp; Pipelines</span>
            <span class="hm-res-count">${workflows.length}</span>
          </button>
          <button type="button" class="hm-res-card" data-hm-go="workspace">
            <span class="hm-res-label">Workspace</span>
            <span class="hm-res-count" style="font-size:14px;color:#2272b4">→</span>
          </button>
        </div>
      </section>

      <section>
        <div class="hm-section-head">
          <div class="hm-tabs">
            ${[
              ["recents", "Recents"],
              ["favorites", "Favorites"],
              ["REPORT", "Dashboards"],
              ["NOTEBOOK", "Notebooks"],
              ["DATASET", "Tables"],
              ["MEASURE", "Measures"]
            ]
              .map(([k, lbl]) => `<button type="button" class="hm-tab ${activeTab === k ? "active" : ""}" data-hm-tab="${k}">${lbl}</button>`)
              .join("")}
          </div>
          <button type="button" class="db-link-btn" id="hm-open-ws" style="font-size:12.5px">View all in Workspace →</button>
        </div>

        <div class="dl-table-wrap">
          <table class="dl-table">
            <thead>
              <tr>
                <th style="width:52%">Name</th>
                <th style="width:18%">Type</th>
                <th style="width:18%">Details</th>
                <th style="width:12%">Last activity</th>
              </tr>
            </thead>
            <tbody>
              ${
                feed.length
                  ? feed
                      .map(
                        (it) => `<tr class="dl-row" data-hm-open-type="${esc(it.type)}" data-hm-open-id="${esc(it.id)}">
                          <td>
                            <div class="dl-name-cell">
                              <span class="dl-row-name">${esc(it.name)}</span>
                              ${
                                it.type === "REPORT"
                                  ? `<button type="button" class="dl-act-btn ${it.fav ? "starred" : ""}" data-hm-fav="${esc(it.id)}" title="Favorite" style="margin-left:auto">${it.fav ? "★" : "☆"}</button>`
                                  : ""
                              }
                            </div>
                          </td>
                          <td><span class="dl-tag">${esc(it.typeLabel)}</span></td>
                          <td class="dl-muted">${esc(it.sub)}</td>
                          <td class="dl-muted">${esc(homeRelTime(it.ts))}</td>
                        </tr>`
                      )
                      .join("")
                  : `<tr><td colspan="4" style="text-align:center;padding:34px;color:#64748b">
                      ${
                        activeTab === "favorites"
                          ? "No favorited dashboards yet. Click ☆ on any dashboard to pin it here."
                          : "No recent items yet. Create a dashboard, notebook, or add data above to get started."
                      }
                    </td></tr>`
              }
            </tbody>
          </table>
        </div>
      </section>
    </div>`;

    const searchEl = canvas.querySelector("#hm-search");
    searchEl?.addEventListener("input", () => {
      searchQ = searchEl.value;
      const pos = searchEl.selectionStart;
      paint();
      const next = canvas.querySelector("#hm-search");
      if (next) {
        next.focus();
        next.setSelectionRange(pos, pos);
      }
    });
    searchEl?.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && searchEl.value.trim()) {
        v2.omniSearch = { query: searchEl.value.trim(), category: "all" };
        void navigate("search");
      }
    });

    canvas.querySelector("#hm-alerts-pill")?.addEventListener("click", () => {
      v2.subRoute.inbox = "alerts";
      void navigate("inbox");
    });
    canvas.querySelector("#hm-act-dash")?.addEventListener("click", () => {
      v2.activeReportId = null;
      v2.createNewReportDraft = true;
      v2.reportStudioMode = true;
      void navigate("reports");
    });
    canvas.querySelector("#hm-act-nb")?.addEventListener("click", () => {
      v2.jupyterTab = "server";
      v2.createNewNotebookDraft = true;
      void navigate("jupyter");
    });
    canvas.querySelector("#hm-act-sql")?.addEventListener("click", () => {
      v2.subRoute.explore = "sql";
      void navigate("explore");
    });
    canvas.querySelector("#hm-act-data")?.addEventListener("click", () => {
      v2.subRoute.data = "add";
      void navigate("data");
    });
    canvas.querySelector("#hm-act-ai")?.addEventListener("click", () => void navigate("agent"));
    canvas.querySelector("#hm-open-ws")?.addEventListener("click", () => void navigate("workspace"));

    canvas.querySelectorAll("[data-hm-go]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const dest = btn.dataset.hmGo;
        if (dest === "reports") {
          v2.activeReportId = null;
          v2.reportStudioMode = false;
          v2.createNewReportDraft = false;
          void navigate("reports");
        } else if (dest === "ws-nb") {
          v2.workspaceSelectedNode = "grp:notebooks";
          void navigate("workspace");
        } else if (dest === "measures") {
          v2.subRoute.explore = "measures";
          void navigate("explore");
        } else {
          void navigate(dest);
        }
      });
    });

    canvas.querySelectorAll("[data-hm-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeTab = btn.dataset.hmTab;
        paint();
      });
    });

    canvas.querySelectorAll("[data-hm-fav]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleFavoriteDashboard(btn.dataset.hmFav);
        paint();
      });
    });

    canvas.querySelectorAll("[data-hm-open-id]").forEach((row) => {
      row.addEventListener("click", (e) => {
        if (e.target.closest("[data-hm-fav]")) return;
        openItem(row.dataset.hmOpenType, row.dataset.hmOpenId);
      });
    });
  }

  paint();
}

/* ============================================================================
 * 2. REPORTS — Clean Reader Mode (KPIs <250px) + Single-Inspector Studio Mode
 * ========================================================================== */
export async function renderReports(canvas, navigate) {
  const isManager = Boolean(v2.bootstrap?.activePersona?.canManageOntology);
  let reports = v2.reports || [];
  let measures = v2.measures || [];

  // Default Dashboards Library view (replaces the old single-report-first landing!)
  if (!v2.createNewReportDraft && !v2.activeReportId) {
    renderDashboardsLibrary(canvas, {
      reports,
      onOpenDashboard: (id) => {
        v2.activeReportId = id;
        v2.reportStudioMode = false;
        v2.createNewReportDraft = false;
        void renderReports(canvas, navigate);
      },
      onEditDashboard: (id) => {
        v2.activeReportId = id;
        v2.reportStudioMode = true;
        v2.createNewReportDraft = false;
        void renderReports(canvas, navigate);
      },
      onCreateDashboard: () => {
        v2.activeReportId = null;
        v2.pendingTemplateId = null;
        v2.createNewReportDraft = true;
        v2.reportStudioMode = true;
        void renderReports(canvas, navigate);
      },
      onCreateFromTemplate: (tplId) => {
        v2.activeReportId = null;
        v2.pendingTemplateId = tplId;
        v2.createNewReportDraft = true;
        v2.reportStudioMode = true;
        void renderReports(canvas, navigate);
      },
      onImportJson: async (parsed) => {
        const spec = parsed?.spec || parsed;
        if (!spec || !Array.isArray(spec.tiles)) {
          toast("JSON must contain a valid dashboard spec with tiles.", true);
          return;
        }
        const created = await api("/api/forge/reports", { method: "POST", body: JSON.stringify(spec) });
        await loadCoreWorkspace();
        v2.activeReportId = created.id;
        v2.reportStudioMode = true;
        toast("Dashboard imported.");
        void renderReports(canvas, navigate);
      },
      onDeleteDashboard: async () => {
        await loadCoreWorkspace();
        void renderReports(canvas, navigate);
      }
    });
    return;
  }

  let activeId = v2.createNewReportDraft ? null : v2.activeReportId;
  let activeDraft = false;
  let activeFilter = v2.activeReportFilter || null;
  let activePage = "Overview";
  let whatIfMultiplier = 1;
  let whatIfOpen = false;
  let filtersOpen = false;
  let extraFilters = []; // Array<{ field, op, value, values?, valueTo? }>
  let activePeriod = null; // { field, from, to } | null
  let dataSourcesOpen = false;
  let studioTab = "tile"; // tile | compute | settings
  let availableConnectors = [];
  api("/api/forge/connectors")
    .then((res) => {
      availableConnectors = res?.connectors || [];
      if (canvas.isConnected && dataSourcesOpen) paint();
    })
    .catch(() => {});
  let activeReport = null;
  let lastEvaluation = null;
  let studioDraft = null;
  let permittedFilterValues = [];

  function columnsForMeasure(measureId) {
    const m = measures.find((x) => x.id === measureId);
    if (!m) return [];
    const baseDs = (v2.datasets || []).find((d) => d.id === m.datasetId);
    const cols = [...(baseDs?.schemaColumns || [])];
    for (const j of m.joins || []) {
      const targetDs = (v2.datasets || []).find((d) => d.id === j.datasetId);
      for (const c of targetDs?.schemaColumns || []) cols.push(`${j.alias}.${c}`);
    }
    return [...new Set(cols)];
  }

  /**
   * FIX FOR ASTRA FINDING #1 ("January is offered as a region"):
   * Strictly collect permitted dimension values ONLY from tiles whose group matches filterField!
   * Never pollute Region filter chips with month labels from time-series tiles!
   */
  function updatePermittedFilterUniverse(evaluated) {
    const found = new Set(activeFilter ? permittedFilterValues : []);
    for (const tile of evaluated?.tiles || []) {
      if (!tile.filterField) continue;
      // Only harvest group labels when the tile is actually grouped by the bound filterField in CATEGORY grain!
      if (tile.view?.group === tile.filterField && (tile.view?.grain || "CATEGORY") === "CATEGORY") {
        for (const g of tile.data?.groups || []) {
          if (g.label != null && String(g.label).trim() !== "") {
            found.add(String(g.label).trim());
          }
        }
      }
    }
    permittedFilterValues = [...found].sort((a, b) => a.localeCompare(b));
  }

  async function loadActiveReport(id, forceDraft = null) {
    if (v2.createNewReportDraft || !id) {
      activeReport = null;
      activeDraft = true;
      const d = new Date();
      const pad = (n) => String(n).padStart(2, "0");
      const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
      studioDraft = {
        id: null,
        revision: null,
        name: `New Dashboard ${stamp}`,
        description: "",
        filterLabel: "",
        pages: ["Untitled page"],
        theme: { ...THEME_PRESETS.clean },
        compute: { engine: "AUTO", targetId: "", label: "" },
        tiles: [
          {
            title: "Text block",
            chart: "MARKDOWN",
            width: "FULL",
            colSpan: 12,
            layout: { x: 0, y: 0, w: 12, h: 2 },
            page: "Untitled page",
            view: { group: "", grain: "CATEGORY", secondaryGroup: "", windowCalc: "NONE" },
            filterField: "",
            detailFields: [],
            markdown: "Click to type notes, headings, or executive context…"
          },
          {
            title: "Widget title",
            description: "",
            chart: "BAR",
            width: "HALF",
            colSpan: 6,
            layout: { x: 0, y: 2, w: 6, h: 7 },
            page: "Untitled page",
            view: { group: "", grain: "CATEGORY", secondaryGroup: "", windowCalc: "NONE" },
            filterField: "",
            detailFields: [],
            markdown: "",
            targetValue: null,
            showForecast: false,
            showAnomalies: false
          },
          {
            title: "Image",
            chart: "IMAGE",
            width: "HALF",
            colSpan: 6,
            layout: { x: 6, y: 2, w: 6, h: 7 },
            page: "Untitled page",
            view: { group: "", grain: "CATEGORY", secondaryGroup: "", windowCalc: "NONE" },
            filterField: "",
            detailFields: [],
            markdown: "",
            imageUrl: ""
          }
        ]
      };
      v2.selectedTileIndex = 0;
      paint();
      return;
    }

    const summary = reports.find((r) => r.id === id);
    activeDraft = forceDraft !== null ? forceDraft : v2.reportStudioMode ? true : summary ? summary.publishedRevision === null : false;
    activeReport = await api(`/api/forge/reports/${encodeURIComponent(id)}?draft=${activeDraft ? "true" : "false"}`);
    if (v2.reportStudioMode) {
      studioDraft = {
        id: activeReport.id,
        revision: activeReport.draftRevision,
        name: activeReport.spec.name,
        description: activeReport.spec.description || "",
        filterLabel: activeReport.spec.filterLabel || "",
        pages: activeReport.spec.pages ? [...activeReport.spec.pages] : undefined,
        controls: activeReport.spec.controls ? structuredClone(activeReport.spec.controls) : [],
        theme: activeReport.spec.theme ? structuredClone(activeReport.spec.theme) : { ...THEME_PRESETS.clean },
        compute: activeReport.spec.compute
          ? structuredClone(activeReport.spec.compute)
          : { engine: "AUTO", targetId: "", label: "" },
        tiles: structuredClone(activeReport.spec.tiles || [])
      };
      if (v2.selectedTileIndex >= studioDraft.tiles.length) v2.selectedTileIndex = 0;
    }
    await evaluateAndPaint();
  }

  async function evaluateAndPaint() {
    if (!activeReport) {
      paint();
      return;
    }
    try {
      lastEvaluation = await api(`/api/forge/reports/${encodeURIComponent(activeReport.id)}/run`, {
        method: "POST",
        body: JSON.stringify({
          draft: activeDraft,
          filter: activeFilter,
          ...(extraFilters.length ? { extraFilters } : {}),
          ...(activePeriod ? { period: activePeriod } : {}),
          ...(whatIfMultiplier !== 1 ? { whatIfMultiplier } : {})
        })
      });
      if (!activeFilter) permittedFilterValues = [];
      updatePermittedFilterUniverse(lastEvaluation);
      paint();
    } catch (err) {
      toast(err.message, true);
    }
  }

  function renderTileBody(container, tile, tileIdx) {
    if (tile.error) {
      container.innerHTML = `<div class="v2-banner v2-banner-danger">${esc(tile.error)}</div>`;
      return;
    }
    if (NON_DATA_WIDGETS.has(tile.chart)) {
      renderStaticWidgetContent(container, tile, {
        interactive: true,
        activeFilter: activeFilter || "",
        onNavigatePage: (targetPage) => {
          activePage = targetPage;
          paint();
        },
        onNavigateRoute: (route) => navigate(route),
        onApplyFilter: (val) => {
          activeFilter = val;
          v2.activeReportFilter = val;
          void evaluateAndPaint();
        }
      });
      return;
    }
    if (tile.measureName === "Unbound Visualization") {
      container.innerHTML = `<div class="db-empty-viz">No fields bound to this visualization yet.</div>`;
      return;
    }
    const polarity = getMetricPolarity(tile);
    if (tile.chart === "GAUGE") {
      container.innerHTML = `<div class="${tile.drillable ? "v2-drill-clickable" : ""}" style="${tile.drillable ? "cursor:pointer" : ""}" title="${tile.drillable ? "Click to drill down into supporting records" : ""}">
        ${renderPolarityGaugeSvg(tile.data?.value, tile.targetValue, tile.currency, tile.unit, polarity)}
        ${tile.drillable ? `<div class="v2-desc" style="text-align:center;font-size:11px;margin-top:4px;color:var(--brand)">Click to drill down (${tile.data?.rows ?? 0} rows) ↘</div>` : ""}
      </div>`;
      if (tile.drillable) {
        container.firstElementChild?.addEventListener("click", () => void openReportDrillDrawer(tileIdx, { kind: "TOTAL" }));
      }
      return;
    }
    if (tile.chart === "KPI") {
      const status = evaluateTargetStatus(tile.data?.value, tile.targetValue, tile.currency, tile.unit, polarity);
      const base = tile.baselineData?.value;
      let deltaHtml = "";
      if (tile.data?.value != null && base != null) {
        const diff = tile.data.value - base;
        const good = polarity === "LOWER_IS_BETTER" ? diff <= 0 : diff >= 0;
        deltaHtml = `<span class="v2-pill ${good ? "v2-pill-green" : "v2-pill-red"}">${diff >= 0 ? "▲ +" : "▼ "}${esc(formatMetricValue(diff, tile.currency, tile.unit))}</span>`;
      }
      container.innerHTML = `
        <div class="${tile.drillable ? "v2-drill-clickable" : ""}" style="${tile.drillable ? "cursor:pointer" : ""}" title="${tile.drillable ? "Click to drill down into supporting records" : ""}">
          <div class="v2-row" style="justify-content:space-between;margin-top:4px">
            ${status ? `<span class="v2-pill ${status.pillClass}">${esc(status.headline)}</span>` : `<span class="v2-desc">${tile.data?.rows ?? 0} rows</span>`}
            ${deltaHtml}
          </div>
          ${
            status
              ? `<div class="v2-meter-wrap">
                  <div class="v2-meter-meta"><span>${esc(status.goalText)}</span><span>${tile.data?.rows ?? 0} rows</span></div>
                  <div class="v2-meter-track"><div class="v2-meter-fill ${status.tone}" style="width:${status.barPct.toFixed(0)}%"></div></div>
                </div>`
              : ""
          }
          ${tile.drillable ? `<div style="font-size:11px;color:var(--brand);margin-top:6px;font-weight:500">Drill down into ${tile.data?.rows ?? 0} records ↘</div>` : ""}
        </div>
      `;
      if (tile.drillable) {
        container.firstElementChild?.addEventListener("click", () => void openReportDrillDrawer(tileIdx, { kind: "TOTAL" }));
      }
      return;
    }

    const chartHost = document.createElement("div");
    container.innerHTML = "";
    container.appendChild(chartHost);

    mountTileChart(chartHost, tile, {
      filter: (val) => {
        // Only apply cross-filter if the clicked chart is actually grouped by the report's filterField!
        if (tile.filterField && tile.view?.group === tile.filterField) {
          activeFilter = activeFilter === val ? null : val;
          v2.activeReportFilter = activeFilter;
          void evaluateAndPaint();
        } else if (tile.drillable) {
          void openReportDrillDrawer(tileIdx, { kind: "GROUP", label: val });
        }
      },
      drill: (selection) => void openReportDrillDrawer(tileIdx, selection)
    });

    // Quick slice drill-down chips for grouped charts (lets users drill directly into any bar/slice/point!)
    const groups = tile.data?.groups || [];
    if (!v2.reportStudioMode && tile.drillable && groups.length > 0 && tile.chart !== "PIVOT" && tile.chart !== "TABLE") {
      const strip = document.createElement("div");
      strip.className = "v2-row";
      strip.style.cssText = "margin-top:8px;padding-top:6px;border-top:1px dashed var(--border);gap:4px;flex-wrap:wrap;align-items:center";
      strip.innerHTML = `<span class="v2-desc" style="font-size:10.5px;margin-right:2px">Drill slice:</span>${groups
        .slice(0, 6)
        .map(
          (g) =>
            `<button type="button" class="v2-chip" style="font-size:11px;padding:1px 7px" data-quick-drill="${esc(g.label ?? "")}" title="Inspect supporting rows for ${esc(g.label ?? "(Missing)")}">${esc(g.label ?? "(Missing)")} ↘</button>`
        )
        .join("")}`;
      strip.querySelectorAll("[data-quick-drill]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const lbl = btn.dataset.quickDrill;
          void openReportDrillDrawer(tileIdx, { kind: "GROUP", label: lbl === "" ? null : lbl });
        });
      });
      container.appendChild(strip);
    }
  }

  async function openReportDrillDrawer(tileIndex, selection, offset = 0) {
    if (!activeReport || !lastEvaluation) return;
    const tile = lastEvaluation.tiles[tileIndex];
    const scopeTitle = selection.kind === "GROUP" ? `${tile?.title} · ${selection.label ?? "(Missing)"}` : `${tile?.title} · All Rows`;
    openDrawer({
      eyebrow: "Supporting Records",
      title: scopeTitle,
      html: `<p class="v2-desc">Querying governed records…</p>`
    });
    try {
      const data = await api(`/api/forge/reports/${encodeURIComponent(activeReport.id)}/drill`, {
        method: "POST",
        body: JSON.stringify({
          draft: activeDraft,
          filter: activeFilter,
          tile: tileIndex,
          revision: lastEvaluation.revision,
          selection,
          offset,
          limit: 50
        })
      });
      const limit = 50;
      const startRow = data.rowCount > 0 ? offset + 1 : 0;
      const endRow = Math.min(offset + data.rows.length, data.rowCount);
      const tileGroups = tile?.data?.groups || [];
      const rawTile = activeReport.spec.tiles[tileIndex];
      const backingMeasure = measures.find((m) => m.id === rawTile?.measureId);
      const backingDatasetId = backingMeasure?.datasetId || null;

      openDrawer({
        eyebrow: `Rows ${startRow}–${endRow} of ${data.rowCount} · Source ${new Date(data.observed).toLocaleTimeString()}`,
        title: scopeTitle,
        html: `
          <div class="v2-row" style="justify-content:space-between;flex-wrap:wrap;gap:6px;margin-bottom:8px">
            <div class="v2-row" style="gap:6px">
              ${selection.kind === "GROUP" ? `<button type="button" class="v2-btn v2-btn-sm" id="v2-drill-up">← All Rows</button>` : ""}
              ${activeFilter ? `<span class="v2-pill v2-pill-green">Filter: ${esc(activeReport.spec.filterLabel)} = ${esc(activeFilter)}</span>` : ""}
            </div>
            <div class="v2-row" style="gap:6px">
              ${backingDatasetId ? `<button type="button" class="v2-btn v2-btn-sm" id="v2-drill-sql">Open in SQL Lab</button>` : ""}
              <button type="button" class="v2-btn v2-btn-sm" id="v2-drill-ask">✦ Ask AI</button>
              <button type="button" class="v2-btn v2-btn-sm" id="v2-drill-csv">Export CSV</button>
            </div>
          </div>

          ${
            selection.kind === "TOTAL" && tileGroups.length > 0
              ? `<div class="v2-row" style="gap:4px;flex-wrap:wrap;margin-bottom:8px;padding:6px 8px;background:var(--bg-subtle);border-radius:7px">
                  <span class="v2-desc" style="font-size:11px;margin-right:4px">Drill into group:</span>
                  ${tileGroups
                    .slice(0, 12)
                    .map(
                      (g) =>
                        `<button type="button" class="v2-chip" style="font-size:11px;padding:2px 8px" data-drawer-group="${esc(g.label ?? "")}">${esc(g.label ?? "(Missing)")} (${esc(formatMetricValue(g.value, tile.currency, tile.unit))})</button>`
                    )
                    .join("")}
                </div>`
              : ""
          }

          <div class="v2-row" style="justify-content:space-between;margin-bottom:8px;gap:8px">
            <input type="search" id="v2-drill-search" placeholder="Filter visible rows…" style="flex:1;min-height:30px;padding:4px 9px;font-size:12.5px" />
            <div class="v2-row" style="gap:4px">
              <button type="button" class="v2-btn v2-btn-sm" id="v2-drill-prev" ${offset <= 0 ? "disabled" : ""}>← Prev</button>
              <button type="button" class="v2-btn v2-btn-sm" id="v2-drill-next" ${offset + data.rows.length >= data.rowCount ? "disabled" : ""}>Next →</button>
            </div>
          </div>

          <div class="table-wrap"><table>
            <thead><tr>${data.columns.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead>
            <tbody id="v2-drill-tbody">${data.rows.map((r) => `<tr>${r.map((v) => `<td>${esc(v == null ? "—" : String(v))}</td>`).join("")}</tr>`).join("")}</tbody>
          </table></div>
        `,
        onMount: (body) => {
          body.querySelector("#v2-drill-up")?.addEventListener("click", () => {
            void openReportDrillDrawer(tileIndex, { kind: "TOTAL" }, 0);
          });
          body.querySelectorAll("[data-drawer-group]").forEach((btn) => {
            btn.addEventListener("click", () => {
              const lbl = btn.dataset.drawerGroup;
              void openReportDrillDrawer(tileIndex, { kind: "GROUP", label: lbl === "" ? null : lbl }, 0);
            });
          });
          body.querySelector("#v2-drill-prev")?.addEventListener("click", () => {
            void openReportDrillDrawer(tileIndex, selection, Math.max(0, offset - limit));
          });
          body.querySelector("#v2-drill-next")?.addEventListener("click", () => {
            void openReportDrillDrawer(tileIndex, selection, offset + limit);
          });
          body.querySelector("#v2-drill-search")?.addEventListener("input", (e) => {
            const q = e.target.value.trim().toLowerCase();
            const tbody = body.querySelector("#v2-drill-tbody");
            if (!tbody) return;
            const filtered = q
              ? data.rows.filter((r) => r.some((cell) => String(cell ?? "").toLowerCase().includes(q)))
              : data.rows;
            tbody.innerHTML = filtered
              .map((r) => `<tr>${r.map((v) => `<td>${esc(v == null ? "—" : String(v))}</td>`).join("")}</tr>`)
              .join("");
          });
          body.querySelector("#v2-drill-sql")?.addEventListener("click", () => {
            if (!backingDatasetId) return;
            closeDrawer();
            const cleanTbl = backingDatasetId.replace(/[^a-zA-Z0-9_]/g, "_");
            const groupCol = tile?.view?.group;
            const wherePart =
              selection.kind === "GROUP" && groupCol && selection.label != null
                ? ` WHERE CAST("${groupCol}" AS VARCHAR) = '${String(selection.label).replace(/'/g, "''")}'`
                : "";
            v2.preselectedSql = `SELECT * FROM ${cleanTbl}${wherePart} LIMIT 100`;
            v2.subRoute.explore = "sql";
            void navigate("explore");
          });
          body.querySelector("#v2-drill-csv")?.addEventListener("click", () => {
            exportCsv("veridian-supporting-records.csv", [data.columns, ...data.rows]);
          });
          body.querySelector("#v2-drill-ask")?.addEventListener("click", () => {
            closeDrawer();
            v2.askContext = {
              measureKey: rawTile?.measureId ? `${rawTile.measureId}:${rawTile.measureVersion || 1}` : "",
              activeFilter,
              prompt: `Analyze ${tile.title}${selection.kind === "GROUP" ? ` (${selection.label})` : ""}${activeFilter ? ` for ${activeFilter}` : ""} and explain key drivers`
            };
            navigate("agent");
          });
        }
      });
    } catch (err) {
      openDrawer({
        eyebrow: "Supporting Records",
        title: scopeTitle,
        html: `<div class="v2-banner v2-banner-danger">${esc(err.message)}</div>`
      });
    }
  }

  async function openCommentsDrawer() {
    if (!activeReport) return;
    const res = await api(`/api/forge/reports/${encodeURIComponent(activeReport.id)}/comments`).catch(() => ({ comments: [] }));
    const writeBlocked = demoRestrictionReason("semantic_write");
    openDrawer({
      eyebrow: `${activeReport.spec.name}`,
      title: `Comments & Decisions (${res.comments.length})`,
      html: `
        ${
          writeBlocked
            ? `<div class="v2-banner v2-banner-warn">${esc(writeBlocked)}</div>`
            : `<form id="v2-comment-form" class="v2-row">
                <input type="text" name="body" required maxlength="2000" placeholder="Record a note or @mention…" style="flex:1" />
                <button type="submit" class="v2-btn v2-btn-primary">Post</button>
              </form>`
        }
        <div style="display:flex;flex-direction:column;gap:8px">
          ${
            res.comments.length
              ? res.comments
                  .map(
                    (c) => `<div class="v2-card v2-card-subtle">
                      <div class="v2-between"><strong>${esc(c.authorName)}</strong><span class="v2-desc">${esc(new Date(c.createdAt).toLocaleString())}</span></div>
                      <p style="margin-top:4px">${esc(c.body)}</p>
                    </div>`
                  )
                  .join("")
              : `<p class="v2-desc">No annotations on this report yet.</p>`
          }
        </div>
      `,
      onMount: (body) => {
        body.querySelector("#v2-comment-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const txt = e.target.elements.body.value.trim();
          if (!txt) return;
          try {
            await api(`/api/forge/reports/${encodeURIComponent(activeReport.id)}/comments`, {
              method: "POST",
              body: JSON.stringify({ body: txt })
            });
            toast("Comment posted.");
            void openCommentsDrawer();
          } catch (err) {
            toast(err.message, true);
          }
        });
      }
    });
  }

  async function openHistoryDrawer() {
    if (!activeReport) return;
    const hist = await api(`/api/forge/reports/${encodeURIComponent(activeReport.id)}/revisions`);
    openDrawer({
      eyebrow: activeReport.spec.name,
      title: "Revision History",
      html: `<div class="table-wrap"><table>
        <thead><tr><th>Rev</th><th>Status</th><th>Tiles</th><th>Saved</th><th></th></tr></thead>
        <tbody>${(hist.revisions || [])
          .map(
            (r) => `<tr>
              <td><strong>r${r.revision}</strong></td>
              <td>${r.revision === hist.publishedRevision ? `<span class="v2-pill v2-pill-green">Published</span>` : r.revision === hist.draftRevision ? `<span class="v2-pill v2-pill-amber">Draft</span>` : "Archived"}</td>
              <td>${r.tiles}</td>
              <td>${esc(new Date(r.savedAt).toLocaleDateString())}</td>
              <td>${r.revision !== hist.draftRevision ? `<button type="button" class="v2-btn v2-btn-sm" data-restore-rev="${r.revision}">Restore</button>` : ""}</td>
            </tr>`
          )
          .join("")}</tbody>
      </table></div>`,
      onMount: (body) => {
        body.querySelectorAll("[data-restore-rev]").forEach((btn) => {
          btn.addEventListener("click", async () => {
            try {
              await api(`/api/forge/reports/${encodeURIComponent(activeReport.id)}/restore`, {
                method: "POST",
                body: JSON.stringify({ revision: activeReport.draftRevision, fromRevision: Number(btn.dataset.restoreRev) })
              });
              closeDrawer();
              toast(`Restored revision r${btn.dataset.restoreRev} as draft.`);
              await loadCoreWorkspace();
              reports = v2.reports;
              await loadActiveReport(activeReport.id, true);
            } catch (err) {
              toast(err.message, true);
            }
          });
        });
      }
    });
  }

  function paint() {
    // Full No-Code Dashboard Builder when Studio Mode is active!
    if (v2.reportStudioMode && studioDraft) {
      const saveSpec = async (spec) => {
        try {
          let savedId;
          let nextRev;
          if (studioDraft.id) {
            const res = await api(`/api/forge/reports/${encodeURIComponent(studioDraft.id)}`, {
              method: "PUT",
              body: JSON.stringify({ revision: studioDraft.revision, spec })
            });
            savedId = studioDraft.id;
            nextRev = res.revision;
          } else {
            const created = await api("/api/forge/reports", { method: "POST", body: JSON.stringify(spec) });
            savedId = created.id;
            nextRev = created.revision;
          }
          studioDraft.id = savedId;
          studioDraft.revision = nextRev;
          v2.createNewReportDraft = false;
          v2.activeReportId = savedId;
          activeId = savedId;
          await loadCoreWorkspace();
          reports = v2.reports || [];
          activeReport = await api(`/api/forge/reports/${encodeURIComponent(savedId)}?draft=true`);
          toast("Dashboard draft saved.");
          return { id: savedId, revision: nextRev };
        } catch (err) {
          toast(err.message, true);
          return null;
        }
      };

      const pendingTpl = v2.pendingTemplateId || null;
      v2.pendingTemplateId = null;

      mountDashboardBuilder(canvas, {
        initialDraft: studioDraft,
        initialEvaluation: lastEvaluation,
        initialTemplate: pendingTpl,
        measures,
        datasets: v2.datasets || [],
        columnsForMeasure,
        navigate,
        onSaveDraft: saveSpec,
        onPublish: async (spec) => {
          const saved = await saveSpec(spec);
          if (!saved) return;
          try {
            const refreshed = await api(`/api/forge/reports/${encodeURIComponent(saved.id)}?draft=true`);
            await api(`/api/forge/reports/${encodeURIComponent(saved.id)}/publish`, {
              method: "POST",
              body: JSON.stringify({ revision: refreshed.draftRevision })
            });
            v2.reportStudioMode = false;
            v2.createNewReportDraft = false;
            v2.activeReportId = saved.id;
            activeId = saved.id;
            await loadCoreWorkspace();
            reports = v2.reports || [];
            toast("Dashboard published.");
            await loadActiveReport(saved.id, false);
          } catch (err) {
            toast(err.message, true);
          }
        },
        onExitBuilder: async () => {
          v2.reportStudioMode = false;
          v2.createNewReportDraft = false;
          v2.activeReportId = null;
          await loadCoreWorkspace();
          await renderReports(canvas, navigate);
        },
        onShare: () => {
          const shareUrl = activeId ? `${location.origin}${location.pathname}?report=${encodeURIComponent(activeId)}#reports` : location.href;
          navigator.clipboard?.writeText(shareUrl).then(
            () => toast("Dashboard link copied to clipboard."),
            () => toast(`Share link: ${shareUrl}`)
          );
        },
        onOpenHistory: () => {
          if (activeReport) void openHistoryDrawer();
          else toast("Save your draft first to view revision history.");
        }
      });
      return;
    }

    const pages = lastEvaluation?.pages || ["Overview"];
    if (!pages.includes(activePage)) activePage = pages[0] || "Overview";
    const filterLabel = v2.reportStudioMode ? studioDraft?.filterLabel : activeReport?.spec?.filterLabel;
    const canEdit = Boolean(v2.createNewReportDraft || activeReport?.editable);

    const activeTilesList = (v2.reportStudioMode ? studioDraft?.tiles : activeReport?.spec?.tiles) || [];
    const connectedDatasets = (() => {
      const ids = new Set();
      for (const t of activeTilesList) {
        const m = measures.find((x) => x.id === t.measureId);
        if (!m) continue;
        if (m.datasetId) ids.add(m.datasetId);
        for (const j of m.joins || []) {
          if (j.datasetId) ids.add(j.datasetId);
        }
      }
      return [...ids].map((id) => (v2.datasets || []).find((d) => d.id === id) || { id, name: id, connectorType: "TABLE", rowCount: 0 });
    })();

    const activeCompute = (v2.reportStudioMode ? studioDraft?.compute : activeReport?.spec?.compute || lastEvaluation?.compute) || {
      engine: "AUTO",
      targetId: "",
      label: ""
    };
    const COMPUTE_LABELS = {
      AUTO: "Auto (DuckDB v2 / SQLite)",
      DUCKDB: "Embedded DuckDB v2",
      SQLITE: "Local SQLite",
      CLICKHOUSE: "ClickHouse Warehouse",
      SPARK_WORKER: "Spark / DataFusion Pool",
      EXTERNAL_SQL: "External SQL Compute"
    };
    const computeBadgeText = `${COMPUTE_LABELS[activeCompute.engine] || activeCompute.engine}${activeCompute.targetId ? ` · ${activeCompute.targetId}` : ""}`;

    // Compact Reader / Studio Header (keeps KPIs within top <250px!)
    const headerHtml = `
      <section class="v2-card v2-card-compact v2-no-print">
        <div class="v2-between" style="align-items:center">
          <div class="v2-row" style="gap:10px;flex-wrap:wrap">
            <button type="button" class="v2-btn v2-btn-ghost v2-btn-sm" id="v2-rep-back-lib" title="Back to Dashboards list">← Dashboards</button>
            ${
              v2.createNewReportDraft
                ? `<strong class="v2-h2">New Dashboard Draft</strong>`
                : `<select id="v2-rep-picker" aria-label="Select dashboard" style="width:auto;min-width:240px;font-weight:600">
                    ${reports.map((r) => opt(r.id, r.name, r.id === activeId)).join("")}
                  </select>`
            }
            ${
              lastEvaluation
                ? `<span class="v2-pill ${activeDraft ? "v2-pill-amber" : "v2-pill-green"}">${activeDraft ? `Draft r${lastEvaluation.revision}` : `Published r${lastEvaluation.revision}`}</span>
                   <span class="v2-desc">Updated ${esc(new Date(lastEvaluation.evaluatedAt).toLocaleTimeString())}</span>`
                : ""
            }
          </div>

          <div class="v2-row">
            ${
              v2.reportStudioMode
                ? `
                  <button type="button" class="v2-btn ${dataSourcesOpen ? "v2-btn-primary" : ""}" id="v2-rep-sources-btn">
                    Data Sources (${(v2.datasets || []).length + availableConnectors.length})
                  </button>
                  <button type="button" class="v2-btn" id="v2-studio-exit">Exit Studio</button>
                  ${activeReport ? `<button type="button" class="v2-btn" id="v2-rep-history">History</button>` : ""}
                  <button type="button" class="v2-btn v2-btn-primary" id="v2-studio-save">Save Draft</button>
                  ${
                    activeReport && isManager
                      ? `<button type="button" class="v2-btn v2-btn-primary" id="v2-studio-publish">Publish</button>`
                      : ""
                  }
                  ${
                    activeReport?.publishedRevision && isManager
                      ? `<button type="button" class="v2-btn v2-btn-danger" id="v2-studio-unpublish">Unpublish</button>`
                      : ""
                  }
                `
                : `
                  <button type="button" class="v2-btn" id="v2-rep-new">+ New Dashboard</button>
                  <button type="button" class="v2-btn" id="v2-rep-refresh" title="Refresh report data">↻ Refresh</button>
                  <button type="button" class="v2-btn ${filtersOpen || extraFilters.length || activePeriod || activeFilter ? "v2-btn-primary" : ""}" id="v2-rep-filters-btn" title="Filter dashboard by columns, operators, or date range">
                    Filters${extraFilters.length + (activePeriod ? 1 : 0) + (activeFilter ? 1 : 0) > 0 ? ` (${extraFilters.length + (activePeriod ? 1 : 0) + (activeFilter ? 1 : 0)})` : ""}
                  </button>
                  <button type="button" class="v2-btn ${dataSourcesOpen ? "v2-btn-primary" : ""}" id="v2-rep-sources-btn" title="Show available datasets & live connectors">
                    Data Sources (${(v2.datasets || []).length + availableConnectors.length})
                  </button>
                  <button type="button" class="v2-btn" id="v2-rep-ask-ai" title="Analyze this dashboard with AI Agent">✦ Ask AI</button>
                  ${activeReport && canEdit ? `<button type="button" class="v2-btn" id="v2-rep-duplicate" title="Clone dashboard into a new draft">Duplicate</button>` : ""}
                  <button type="button" class="v2-btn ${whatIfMultiplier !== 1 ? "v2-btn-primary" : ""}" id="v2-whatif-btn">
                    Scenario${whatIfMultiplier !== 1 ? ` (${Math.round(whatIfMultiplier * 100)}%)` : ""}
                  </button>
                  <button type="button" class="v2-btn" id="v2-comments-btn">Comments</button>

                  <div style="position:relative">
                    <button type="button" class="v2-btn" id="v2-share-trigger">Share ▾</button>
                    <div class="v2-menu v2-menu-right hidden" id="v2-share-menu">
                      <button type="button" id="v2-copy-link">Copy report link</button>
                      ${activeReport?.publishedRevision ? `<button type="button" id="v2-subscribe-rep">Schedule delivery</button>` : ""}
                      ${activeReport?.publishedRevision && isManager ? `<button type="button" id="v2-embed-rep">Signed embed link</button>` : ""}
                    </div>
                  </div>

                  <div style="position:relative">
                    <button type="button" class="v2-btn" id="v2-export-trigger">Export ▾</button>
                    <div class="v2-menu v2-menu-right hidden" id="v2-export-menu">
                      <button type="button" id="v2-exp-csv">Download CSV</button>
                      <button type="button" id="v2-exp-xlsx">Download Excel (.xlsx)</button>
                      <button type="button" id="v2-exp-pdf">Download PDF</button>
                      <button type="button" id="v2-exp-print">Print layout</button>
                      <button type="button" id="v2-exp-tv">Toggle TV Mode</button>
                    </div>
                  </div>

                  ${canEdit ? `<button type="button" class="v2-btn v2-btn-primary" id="v2-enter-studio">Edit in Studio</button>` : ""}
                `
            }
          </div>
        </div>

        <div class="v2-row" style="margin-top:8px;padding-top:8px;border-top:1px solid var(--border);gap:6px;flex-wrap:wrap;align-items:center">
          <span class="v2-kpi-label">Compute:</span>
          <span class="v2-pill ${activeCompute.engine === "AUTO" || activeCompute.engine === "DUCKDB" ? "v2-pill-green" : "v2-pill-amber"}" style="font-size:11px" title="Dashboard compute engine binding (configurable in Edit in Studio)">⚡ ${esc(computeBadgeText)}</span>
          <span class="v2-kpi-label" style="margin-left:6px">Hooked up to:</span>
          ${
            connectedDatasets.length > 0
              ? connectedDatasets
                  .map(
                    (ds) =>
                      `<button type="button" class="v2-chip" data-src-inspect="${esc(ds.id)}" style="font-size:11.5px;padding:2px 9px" title="Inspect backing table '${esc(ds.name)}' in Data Catalog">
                        ${esc(ds.name)} · ${esc(ds.connectorType || "TABLE")} (${Number(ds.rowCount || 0).toLocaleString()} rows) ↗
                      </button>`
                  )
                  .join("")
              : `<span class="v2-desc" style="font-size:12px">No dataset wired to tiles yet</span>
                 <button type="button" class="v2-btn v2-btn-sm" id="v2-rep-hook-data" style="padding:2px 8px;font-size:11px">+ Connect Data</button>`
          }
        </div>

        ${
          /* Active Filter Pills Summary (always visible when any filter is active!) */
          !v2.reportStudioMode && (activeFilter !== null || extraFilters.length > 0 || activePeriod)
            ? `<div class="v2-row" style="margin-top:10px;padding-top:8px;border-top:1px solid var(--border);gap:6px;flex-wrap:wrap;align-items:center">
                <span class="v2-kpi-label">Active Filters:</span>
                ${
                  activeFilter !== null
                    ? `<span class="v2-pill v2-pill-green" style="gap:5px">${esc(filterLabel || "Filter")} = ${esc(activeFilter)} <button type="button" id="v2-filter-clear" style="border:none;background:none;color:inherit;cursor:pointer;font-weight:700;padding:0 2px">×</button></span>`
                    : ""
                }
                ${extraFilters
                  .map(
                    (f, idx) =>
                      `<span class="v2-pill v2-pill-green" style="gap:5px">${esc(f.field)} ${esc(f.op)} ${esc(
                        f.values ? f.values.join(", ") : f.op === "BETWEEN" ? `${f.value}..${f.valueTo || ""}` : f.op === "IS_NULL" || f.op === "IS_NOT_NULL" ? "" : f.value
                      )} <button type="button" data-rm-extra-filter="${idx}" style="border:none;background:none;color:inherit;cursor:pointer;font-weight:700;padding:0 2px">×</button></span>`
                  )
                  .join("")}
                ${
                  activePeriod
                    ? `<span class="v2-pill v2-pill-green" style="gap:5px">${esc(activePeriod.field)}: ${esc(activePeriod.from)} → ${esc(activePeriod.to)} <button type="button" id="v2-period-clear" style="border:none;background:none;color:inherit;cursor:pointer;font-weight:700;padding:0 2px">×</button></span>`
                    : ""
                }
                <button type="button" class="v2-btn v2-btn-ghost v2-btn-sm" id="v2-filters-clear-all">Clear all</button>
              </div>`
            : ""
        }

        ${
          /* Scoped Typed Filter Bar — ONLY valid values for the bound dimension */
          !v2.reportStudioMode && filterLabel
            ? `<div class="v2-row" style="margin-top:10px;padding-top:10px;border-top:1px solid var(--border);flex-wrap:wrap">
                <span class="v2-kpi-label">${esc(filterLabel)}:</span>
                <button type="button" class="v2-chip ${activeFilter === null ? "selected" : ""}" data-filter-chip="">All</button>
                ${permittedFilterValues
                  .map(
                    (val) =>
                      `<button type="button" class="v2-chip ${activeFilter === val ? "selected" : ""}" data-filter-chip="${esc(val)}">${esc(val)}</button>`
                  )
                  .join("")}
                ${
                  !permittedFilterValues.length
                    ? `<form id="v2-exact-filter-form" class="v2-row"><input type="text" name="f" value="${esc(activeFilter || "")}" placeholder="Filter ${esc(filterLabel)}…" style="width:170px;min-height:28px;padding:3px 8px" /><button class="v2-btn v2-btn-sm">Apply</button></form>`
                    : ""
                }
              </div>`
            : ""
        }

        ${
          /* Advanced Multi-Column & Date-Range Filter Builder */
          !v2.reportStudioMode && filtersOpen
            ? (() => {
                const allCols = [
                  ...new Set(
                    ((activeReport?.spec?.tiles || []).flatMap((t) => columnsForMeasure(t.measureId)))
                      .concat((v2.datasets || []).flatMap((d) => d.schemaColumns || []))
                  )
                ].sort((a, b) => a.localeCompare(b));
                const dateCols = allCols.filter((c) => /date|time|day|month|year|at$/i.test(c));
                const defaultDateCol = activePeriod?.field || dateCols[0] || allCols[0] || "";
                return `<div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--border);display:flex;flex-direction:column;gap:8px">
                  <form id="v2-add-filter-form" class="v2-row" style="flex-wrap:wrap;gap:6px;align-items:center">
                    <span class="v2-kpi-label" style="min-width:84px">Column Filter:</span>
                    <select name="field" style="width:auto;min-width:150px;min-height:30px;padding:3px 8px;font-size:12.5px">
                      ${allCols.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("")}
                    </select>
                    <select name="op" id="v2-filter-op-sel" style="width:auto;min-height:30px;padding:3px 8px;font-size:12.5px">
                      <option value="EQ">= Equals</option>
                      <option value="NEQ">≠ Not equals</option>
                      <option value="CONTAINS">Contains</option>
                      <option value="STARTS_WITH">Starts with</option>
                      <option value="IN">In list (a, b)</option>
                      <option value="NOT_IN">Not in list</option>
                      <option value="GT">&gt; Greater than</option>
                      <option value="GTE">≥ At least</option>
                      <option value="LT">&lt; Less than</option>
                      <option value="LTE">≤ At most</option>
                      <option value="BETWEEN">Between</option>
                      <option value="IS_NULL">Is empty</option>
                      <option value="IS_NOT_NULL">Is not empty</option>
                    </select>
                    <input type="text" name="value" placeholder="Value (or comma-separated for IN)…" style="width:190px;min-height:30px;padding:3px 8px;font-size:12.5px" />
                    <input type="text" name="valueTo" id="v2-filter-val-to" placeholder="To value…" class="hidden" style="width:120px;min-height:30px;padding:3px 8px;font-size:12.5px" />
                    <button type="submit" class="v2-btn v2-btn-sm v2-btn-primary">+ Add Filter</button>
                  </form>

                  <form id="v2-period-form" class="v2-row" style="flex-wrap:wrap;gap:6px;align-items:center">
                    <span class="v2-kpi-label" style="min-width:84px">Date Range:</span>
                    <select name="field" style="width:auto;min-width:150px;min-height:30px;padding:3px 8px;font-size:12.5px">
                      ${(dateCols.length ? dateCols : allCols).map((c) => `<option value="${esc(c)}" ${c === defaultDateCol ? "selected" : ""}>${esc(c)}</option>`).join("")}
                    </select>
                    <input type="date" name="from" value="${esc(activePeriod?.from || "")}" style="width:auto;min-height:30px;padding:3px 8px;font-size:12.5px" />
                    <span class="v2-desc">to</span>
                    <input type="date" name="to" value="${esc(activePeriod?.to || "")}" style="width:auto;min-height:30px;padding:3px 8px;font-size:12.5px" />
                    <button type="submit" class="v2-btn v2-btn-sm">Apply Dates</button>
                    <button type="button" class="v2-chip" data-date-preset="7" style="font-size:11px;padding:2px 7px">Last 7d</button>
                    <button type="button" class="v2-chip" data-date-preset="30" style="font-size:11px;padding:2px 7px">Last 30d</button>
                    <button type="button" class="v2-chip" data-date-preset="90" style="font-size:11px;padding:2px 7px">Last 90d</button>
                    <button type="button" class="v2-chip" data-date-preset="ytd" style="font-size:11px;padding:2px 7px">YTD</button>
                  </form>
                </div>`;
              })()
            : ""
        }

        ${
          whatIfOpen && !v2.reportStudioMode
            ? `<div class="v2-row" style="margin-top:10px;padding-top:10px;border-top:1px solid var(--border);justify-content:space-between">
                <div class="v2-row">
                  <span class="v2-kpi-label">Volume What-If Multiplier: <strong>${Math.round(whatIfMultiplier * 100)}%</strong></span>
                  <input type="range" id="v2-whatif-range" min="50" max="200" step="5" value="${Math.round(whatIfMultiplier * 100)}" style="width:190px" />
                  <button type="button" class="v2-btn v2-btn-sm" id="v2-whatif-reset">Reset 100%</button>
                </div>
                <span class="v2-desc">Scales additive volume/currency metrics · Percentage &amp; share ratios stay scale-invariant</span>
              </div>`
            : ""
        }

        ${
          pages.length > 1
            ? `<div class="v2-row" style="margin-top:10px;padding-top:10px;border-top:1px solid var(--border)">
                ${pages
                  .map(
                    (p) =>
                      `<button type="button" class="v2-subtab ${p === activePage ? "active" : ""}" data-rep-page="${esc(p)}">${esc(p)}</button>`
                  )
                  .join("")}
              </div>`
            : ""
        }
      </section>
    `;

    // Render Tiles Grid
    const tilesToRender = v2.reportStudioMode
      ? (studioDraft?.tiles || []).map((raw, index) => {
          const evalMatch = lastEvaluation?.tiles?.[index];
          return { raw, tile: evalMatch || { ...raw, measureName: "Draft tile", measureVersion: 1, data: { value: null, rows: 0, groups: [] } }, index };
        })
      : (lastEvaluation?.tiles || [])
          .map((tile, index) => ({ raw: activeReport?.spec?.tiles?.[index], tile, index }))
          .filter(({ tile }) => pages.length <= 1 || (tile.page || "Overview") === activePage);

    const gridHtml = `<div class="report-grid-12" id="v2-report-grid">
      ${tilesToRender
        .map(({ tile, index }) => {
          const span = tile.colSpan || (tile.width === "FULL" ? 12 : 6);
          const isSelected = v2.reportStudioMode && index === v2.selectedTileIndex;
          const isStaticBlock = NON_DATA_WIDGETS.has(tile.chart);
          const showBigNumber = !isStaticBlock && tile.chart !== "GAUGE" && tile.measureName !== "Unbound Visualization" && !tile.error;
          const whatIfTag =
            whatIfMultiplier !== 1 && !isStaticBlock
              ? tile.whatIfScaled
                ? `<span class="v2-pill v2-pill-blue">×${whatIfMultiplier.toFixed(2)} Scenario</span>`
                : `<span class="v2-pill">Rate invariant</span>`
              : "";

          const rawTileDef = activeTilesList[index];
          const tileMeasure = measures.find((m) => m.id === (rawTileDef?.measureId || tile.measureId));
          const tileDs = tileMeasure ? (v2.datasets || []).find((d) => d.id === tileMeasure.datasetId) : null;
          const tileSourceHtml = tileDs
            ? ` · <button type="button" data-src-inspect="${esc(tileDs.id)}" style="border:none;background:none;padding:0;font:inherit;color:var(--brand);cursor:pointer;text-decoration:underline;text-underline-offset:2px" title="Open backing dataset in Catalog">← ${esc(tileDs.name)} (${esc(tileDs.connectorType || "TABLE")})${tileMeasure?.joins?.length ? ` +${tileMeasure.joins.length} join` : ""}</button>`
            : "";

          const hideHeader = tile.chart === "HERO" || tile.chart === "BUTTON" || tile.chart === "DIVIDER" || tile.chart === "IMAGE";
          const st = tile.style || {};
          const cardInlineStyle = [
            st.bg ? `background:${st.bg}` : "",
            st.textColor ? `color:${st.textColor}` : "",
            st.borderColor ? `border-color:${st.borderColor}` : "",
            st.borderRadius != null ? `border-radius:${st.borderRadius}px` : "",
            tile.chart === "HERO" ? "padding:0;overflow:hidden" : ""
          ].filter(Boolean).join(";");

          return `<article class="v2-card span-${span} ${v2.reportStudioMode ? "v2-tile-selectable" : ""} ${isSelected ? "v2-tile-selected" : ""}" data-tile-card="${index}" style="${cardInlineStyle}">
            ${
              hideHeader
                ? ""
                : `<div class="v2-between">
              <div>
                <div class="v2-kpi-label">${esc(tile.title || "Untitled tile")}</div>
                ${
                  tile.description
                    ? `<div class="v2-desc" style="margin-top:2px">${esc(tile.description)}</div>`
                    : ""
                }
                ${
                  !isStaticBlock && tile.measureName !== "Unbound Visualization"
                    ? `<div class="v2-desc">${esc(tile.measureName || "Measure")} v${tile.measureVersion || 1}${tileSourceHtml}${tile.forecast ? ` · +${tile.forecast.horizon}m forecast` : ""}${tile.anomalies?.length ? ` · ${tile.anomalies.length} anomaly` : ""}</div>`
                    : ""
                }
              </div>
              <div class="v2-row v2-no-print">
                ${whatIfTag}
                ${
                  !v2.reportStudioMode && !isStaticBlock && tile.measureName !== "Unbound Visualization"
                    ? `<button type="button" class="v2-btn v2-btn-ghost v2-btn-sm" data-tile-ask="${index}" title="Explore in AI Analyst">Ask</button>
                       <button type="button" class="v2-btn v2-btn-ghost v2-btn-sm" data-tile-evidence="${index}" title="Search related documents and media">Evidence</button>`
                    : ""
                }
                ${
                  !v2.reportStudioMode && tile.drillable
                    ? `<button type="button" class="v2-btn v2-btn-ghost v2-btn-sm" data-tile-drill="${index}" title="Drill down into supporting records">Drill down ↘</button>`
                    : ""
                }
                ${
                  !v2.reportStudioMode && ["LINE", "AREA", "PIE", "DONUT", "WATERFALL", "COLUMN", "COMBO", "STACKED_BAR", "STACKED_100", "GROUPED_BAR", "SCATTER"].includes(tile.chart)
                    ? `<button type="button" class="v2-btn v2-btn-ghost v2-btn-sm" data-tile-png="${index}" title="Download chart PNG">PNG</button>`
                    : ""
                }
              </div>
            </div>`
            }
            ${showBigNumber ? `<div class="v2-kpi-num">${esc(formatMetricValue(tile.data?.value, tile.currency, tile.unit))}</div>` : ""}
            <div class="tile-chart-body" data-v2-chart="${index}"></div>
          </article>`;
        })
        .join("")}
    </div>`;

    // Single-Tile Studio Inspector (replaces the 97-field scroll wall!)
    let studioInspectorHtml = "";
    if (v2.reportStudioMode && studioDraft) {
      const selTile = studioDraft.tiles[v2.selectedTileIndex] || null;
      const cols = selTile?.measureId ? columnsForMeasure(selTile.measureId) : [];
      const colOpts = (cur) => opt("", "(None)", !cur) + cols.map((c) => opt(c, c, cur === c)).join("");
      const curPolarity = selTile ? getMetricPolarity(selTile) : "HIGHER_IS_BETTER";

      studioInspectorHtml = `<aside class="v2-card v2-inspector-sticky" style="display:flex;flex-direction:column;gap:12px">
        <div class="v2-between" style="align-items:center">
          <div>
            <div class="v2-eyebrow" style="margin:0">Report Studio</div>
            <h3 class="v2-h2" style="margin-top:2px">${esc(studioDraft.name || "Untitled Dashboard")}</h3>
          </div>
          <span class="v2-pill">${studioDraft.tiles.length} tiles</span>
        </div>

        <!-- Quick Add Bar -->
        <div class="v2-row" style="gap:5px;padding-bottom:10px;border-bottom:1px solid var(--border)">
          <select id="v2-st-add-meas" style="flex:1;min-height:30px;font-size:12px">${measures.map((m) => opt(m.id, m.name)).join("")}</select>
          <button type="button" class="v2-btn v2-btn-sm v2-btn-primary" id="v2-st-add-tile">+ Tile</button>
          <button type="button" class="v2-btn v2-btn-sm" id="v2-st-add-md">+ Note</button>
        </div>

        <!-- Unified 3-Tab Studio Inspector -->
        <div class="v2-subnav" style="margin:0">
          <button type="button" class="v2-subtab ${studioTab === "tile" ? "active" : ""}" data-studio-tab="tile">Tile</button>
          <button type="button" class="v2-subtab ${studioTab === "compute" ? "active" : ""}" data-studio-tab="compute">Compute &amp; Data</button>
          <button type="button" class="v2-subtab ${studioTab === "settings" ? "active" : ""}" data-studio-tab="settings">Settings</button>
        </div>

        ${
          studioTab === "settings"
            ? `<div style="display:flex;flex-direction:column;gap:10px">
                <label class="v2-field">Dashboard title<input id="v2-st-name" value="${esc(studioDraft.name)}" maxlength="100" /></label>
                <label class="v2-field">Shared filter label<input id="v2-st-filter-lbl" value="${esc(studioDraft.filterLabel)}" placeholder="e.g. Region" maxlength="80" /></label>
                <p class="v2-desc" style="font-size:11.5px">Bind any tile's filter column under the <strong>Tile</strong> tab to enable scoped filter chips for readers.</p>
              </div>`
            : studioTab === "compute"
            ? `<div style="display:flex;flex-direction:column;gap:10px">
                <label class="v2-field">Attached Compute Engine
                  <select id="v2-st-compute-eng">
                    ${opt("AUTO", "Auto (Default Workspace)", (studioDraft.compute?.engine || "AUTO") === "AUTO")}
                    ${opt("DUCKDB", "Embedded DuckDB v2 (OLAP)", studioDraft.compute?.engine === "DUCKDB")}
                    ${opt("SQLITE", "Local SQLite", studioDraft.compute?.engine === "SQLITE")}
                    ${opt("CLICKHOUSE", "ClickHouse Warehouse (Remote)", studioDraft.compute?.engine === "CLICKHOUSE")}
                    ${opt("SPARK_WORKER", "Spark / DataFusion Worker Pool", studioDraft.compute?.engine === "SPARK_WORKER")}
                    ${opt("EXTERNAL_SQL", "External SQL Endpoint", studioDraft.compute?.engine === "EXTERNAL_SQL")}
                  </select>
                </label>
                <label class="v2-field">Compute Cluster / Endpoint ID
                  <input id="v2-st-compute-target" value="${esc(studioDraft.compute?.targetId || "")}" placeholder="e.g. ch-eu-fra-01 (optional)" maxlength="120" />
                </label>
                <div style="border-top:1px solid var(--border);padding-top:10px">
                  <div class="v2-eyebrow" style="margin-bottom:6px">Connected Datasets (${connectedDatasets.length})</div>
                  ${
                    connectedDatasets.length
                      ? `<div style="display:flex;flex-direction:column;gap:5px">
                          ${connectedDatasets
                            .map(
                              (ds) => `<div class="v2-between" style="font-size:12px">
                                <span><strong>${esc(ds.name)}</strong> <span class="v2-desc">(${esc(ds.connectorType || "TABLE")})</span></span>
                                <button type="button" class="v2-btn v2-btn-sm" data-src-inspect="${esc(ds.id)}" style="padding:1px 6px;font-size:11px">Inspect</button>
                              </div>`
                            )
                            .join("")}
                        </div>`
                      : `<p class="v2-desc" style="font-size:12px">Add a metric tile to bind a backing dataset.</p>`
                  }
                </div>
              </div>`
            : selTile
            ? `<div style="display:flex;flex-direction:column;gap:10px">
                <div class="v2-between" style="align-items:center">
                  <div class="v2-row" style="gap:4px;flex-wrap:wrap">
                    ${studioDraft.tiles
                      .map(
                        (_t, i) =>
                          `<button type="button" class="v2-chip ${i === v2.selectedTileIndex ? "selected" : ""}" data-pick-tile="${i}" style="font-size:11px;padding:1px 7px">#${i + 1}</button>`
                      )
                      .join("")}
                  </div>
                  <button type="button" class="v2-btn v2-btn-danger v2-btn-sm" id="v2-st-rm-tile">Remove</button>
                </div>
                <label class="v2-field">Tile title<input id="v2-ti-title" value="${esc(selTile.title || "")}" /></label>
                <div class="v2-grid-2" style="gap:8px">
                  <label class="v2-field">Visualization<select id="v2-ti-chart">${CHART_CHOICES.map(([v, l]) => opt(v, l, selTile.chart === v)).join("")}</select></label>
                  <label class="v2-field">Width<select id="v2-ti-span">${[[3, "3 / 12"], [4, "4 / 12"], [5, "5 / 12"], [6, "6 / 12"], [7, "7 / 12"], [8, "8 / 12"], [12, "12 / 12"]].map(([n, l]) => opt(String(n), l, (selTile.colSpan || 6) === n)).join("")}</select></label>
                </div>
                ${
                  selTile.chart === "MARKDOWN"
                    ? `<label class="v2-field">Markdown text<textarea id="v2-ti-md" rows="4">${esc(selTile.markdown || "")}</textarea></label>`
                    : `
                      <div class="v2-grid-2" style="gap:8px">
                        <label class="v2-field">Group by<select id="v2-ti-group">${colOpts(selTile.view?.group || "")}</select></label>
                        <label class="v2-field">Grain<select id="v2-ti-grain">${GRAINS.map((g) => opt(g, g, (selTile.view?.grain || "CATEGORY") === g)).join("")}</select></label>
                      </div>
                      <label class="v2-field">Bound report filter column<select id="v2-ti-filter">${colOpts(selTile.filterField || "")}</select></label>
                      <details>
                        <summary style="cursor:pointer;font-size:12px;font-weight:600;color:var(--ink-secondary)">Targets, Pivot, Window &amp; Forecast</summary>
                        <div style="display:flex;flex-direction:column;gap:8px;margin-top:8px">
                          <div class="v2-grid-2" style="gap:8px">
                            <label class="v2-field">Target / Limit<input type="number" step="any" id="v2-ti-target" value="${selTile.targetValue ?? ""}" placeholder="Inherited" /></label>
                            <label class="v2-field">Target direction<select id="v2-ti-polarity">
                              ${opt("HIGHER_IS_BETTER", "Higher is better (Goal)", curPolarity === "HIGHER_IS_BETTER")}
                              ${opt("LOWER_IS_BETTER", "Lower is better (Ceiling)", curPolarity === "LOWER_IS_BETTER")}
                            </select></label>
                          </div>
                          <label class="v2-field">Secondary pivot column<select id="v2-ti-sec">${colOpts(selTile.view?.secondaryGroup || "")}</select></label>
                          <label class="v2-field">Window calculation<select id="v2-ti-win">${WINDOWS.map(([v, l]) => opt(v, l, (selTile.view?.windowCalc || "NONE") === v)).join("")}</select></label>
                          <label class="v2-field">Page tab<input id="v2-ti-page" value="${esc(selTile.page || "Overview")}" /></label>
                          <div class="v2-row">
                            <label style="display:flex;align-items:center;gap:5px;font-size:12px"><input type="checkbox" id="v2-ti-fc" ${selTile.showForecast ? "checked" : ""} /> Forecast</label>
                            <label style="display:flex;align-items:center;gap:5px;font-size:12px"><input type="checkbox" id="v2-ti-anom" ${selTile.showAnomalies ? "checked" : ""} /> Anomalies</label>
                          </div>
                        </div>
                      </details>
                    `
                }
              </div>`
            : `<p class="v2-desc">Click <strong>+ Tile</strong> above to add your first metric card.</p>`
        }
      </aside>`;
    }

    const usedDatasetIds = new Set(
      ((v2.reportStudioMode ? studioDraft?.tiles : activeReport?.spec?.tiles) || [])
        .map((t) => measures.find((m) => m.id === t.measureId)?.datasetId)
        .filter(Boolean)
    );

    const datasetsList = v2.datasets || [];
    const dataSourcesHtml = dataSourcesOpen
      ? `<section class="v2-card v2-card-compact v2-no-print" style="margin-top:10px">
          <div class="v2-between" style="align-items:center;margin-bottom:8px">
            <div class="v2-row" style="gap:8px">
              <span class="v2-eyebrow" style="margin:0">Available Data Sources</span>
              <span class="v2-pill">${datasetsList.length} datasets</span>
              <span class="v2-pill">${availableConnectors.length} connectors</span>
            </div>
            <div class="v2-row" style="gap:6px">
              <button type="button" class="v2-btn v2-btn-sm" id="v2-rep-goto-measures">+ New Measure</button>
              <button type="button" class="v2-btn v2-btn-sm v2-btn-primary" id="v2-rep-connect-data">+ Connect Data Source</button>
              <button type="button" class="v2-btn v2-btn-ghost v2-btn-sm" id="v2-rep-sources-close" title="Hide data sources">Hide</button>
            </div>
          </div>
          ${
            datasetsList.length === 0 && availableConnectors.length === 0
              ? `<p class="v2-desc">No datasets connected yet. Click <strong>+ Connect Data Source</strong> to upload CSV/JSON or connect Postgres, SAP, Snowflake, or APIs.</p>`
              : `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:8px">
                  ${datasetsList
                    .map((d) => {
                      const inUse = usedDatasetIds.has(d.id);
                      const colsCount = Array.isArray(d.schemaColumns) ? d.schemaColumns.length : 0;
                      return `<div style="border:1px solid ${inUse ? "var(--brand-border)" : "var(--border)"};background:${inUse ? "var(--brand-soft)" : "var(--bg-subtle)"};border-radius:8px;padding:8px 10px;display:flex;flex-direction:column;gap:6px">
                        <div class="v2-between" style="align-items:flex-start;gap:6px">
                          <div style="min-width:0">
                            <div style="font-weight:600;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="${esc(d.name)}">${esc(d.name)}</div>
                            <div class="v2-desc" style="font-size:11px">${Number(d.rowCount || 0).toLocaleString()} rows · ${colsCount} cols · ${esc(d.connectorType || "TABLE")}</div>
                          </div>
                          ${inUse ? `<span class="v2-pill v2-pill-green" style="font-size:10px;padding:1px 6px">In Report</span>` : ""}
                        </div>
                        <div class="v2-row" style="gap:4px">
                          <button type="button" class="v2-btn v2-btn-sm" data-src-inspect="${esc(d.id)}" style="padding:2px 7px;font-size:11px">Inspect</button>
                          <button type="button" class="v2-btn v2-btn-sm" data-src-sql="${esc(d.id)}" style="padding:2px 7px;font-size:11px">SQL Lab</button>
                          <button type="button" class="v2-btn v2-btn-sm" data-src-measure="${esc(d.id)}" style="padding:2px 7px;font-size:11px">+ Measure</button>
                        </div>
                      </div>`;
                    })
                    .join("")}
                  ${availableConnectors
                    .map(
                      (c) => `<div style="border:1px dashed var(--border-strong);background:var(--bg-surface);border-radius:8px;padding:8px 10px;display:flex;flex-direction:column;gap:6px">
                        <div class="v2-between" style="align-items:flex-start;gap:6px">
                          <div style="min-width:0">
                            <div style="font-weight:600;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="${esc(c.name)}">${esc(c.name)}</div>
                            <div class="v2-desc" style="font-size:11px">Live Connector · ${esc(c.driver || c.driverKind || c.type || "REMOTE")}</div>
                          </div>
                          <span class="v2-pill" style="font-size:10px;padding:1px 6px">${esc(c.status || "READY")}</span>
                        </div>
                        <div class="v2-row" style="gap:4px">
                          <button type="button" class="v2-btn v2-btn-sm" data-src-open-connectors="1" style="padding:2px 7px;font-size:11px">Manage Connector</button>
                        </div>
                      </div>`
                    )
                    .join("")}
                </div>`
          }
        </section>`
      : "";

    canvas.innerHTML = `<div class="v2-container">
      ${headerHtml}
      ${dataSourcesHtml}
      ${
        v2.reportStudioMode
          ? `<div class="v2-studio-split">${gridHtml}${studioInspectorHtml}</div>`
          : gridHtml
      }
    </div>`;

    // Mount chart bodies
    for (const { tile, index } of tilesToRender) {
      const host = canvas.querySelector(`[data-v2-chart="${index}"]`);
      if (host && lastEvaluation) renderTileBody(host, tile, index);
    }

    // Bind Header & Reader Controls
    canvas.querySelector("#v2-rep-back-lib")?.addEventListener("click", () => {
      v2.activeReportId = null;
      v2.reportStudioMode = false;
      v2.createNewReportDraft = false;
      void renderReports(canvas, navigate);
    });

    canvas.querySelector("#v2-rep-picker")?.addEventListener("change", (e) => {
      activeId = e.target.value;
      v2.activeReportId = activeId;
      activeFilter = null;
      v2.activeReportFilter = null;
      permittedFilterValues = [];
      void loadActiveReport(activeId);
    });

    canvas.querySelectorAll("[data-filter-chip]").forEach((chip) => {
      chip.addEventListener("click", () => {
        const val = chip.dataset.filterChip;
        activeFilter = val === "" || activeFilter === val ? null : val;
        v2.activeReportFilter = activeFilter;
        void evaluateAndPaint();
      });
    });

    canvas.querySelector("#v2-exact-filter-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const val = e.target.elements.f.value.trim();
      activeFilter = val || null;
      v2.activeReportFilter = activeFilter;
      void evaluateAndPaint();
    });

    canvas.querySelector("#v2-filter-clear")?.addEventListener("click", () => {
      activeFilter = null;
      v2.activeReportFilter = null;
      void evaluateAndPaint();
    });

    canvas.querySelectorAll("[data-rep-page]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activePage = btn.dataset.repPage;
        paint();
      });
    });

    canvas.querySelector("#v2-whatif-btn")?.addEventListener("click", () => {
      whatIfOpen = !whatIfOpen;
      paint();
    });

    canvas.querySelector("#v2-rep-new")?.addEventListener("click", () => {
      v2.createNewReportDraft = true;
      v2.reportStudioMode = true;
      void loadActiveReport(null);
    });

    canvas.querySelector("#v2-rep-refresh")?.addEventListener("click", async () => {
      toast("Refreshing dashboard data…");
      await loadCoreWorkspace();
      reports = v2.reports || [];
      measures = v2.measures || [];
      await evaluateAndPaint();
    });

    canvas.querySelector("#v2-rep-filters-btn")?.addEventListener("click", () => {
      filtersOpen = !filtersOpen;
      paint();
    });
    canvas.querySelector("#v2-filters-clear-all")?.addEventListener("click", () => {
      activeFilter = null;
      v2.activeReportFilter = null;
      extraFilters = [];
      activePeriod = null;
      void evaluateAndPaint();
    });
    canvas.querySelectorAll("[data-rm-extra-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        extraFilters.splice(Number(btn.dataset.rmExtraFilter), 1);
        void evaluateAndPaint();
      });
    });
    canvas.querySelector("#v2-period-clear")?.addEventListener("click", () => {
      activePeriod = null;
      void evaluateAndPaint();
    });
    canvas.querySelector("#v2-filter-op-sel")?.addEventListener("change", (e) => {
      const valTo = canvas.querySelector("#v2-filter-val-to");
      if (valTo) valTo.classList.toggle("hidden", e.target.value !== "BETWEEN");
    });
    canvas.querySelector("#v2-add-filter-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const field = String(fd.get("field") || "").trim();
      const op = String(fd.get("op") || "EQ");
      const value = String(fd.get("value") || "").trim();
      const valueTo = String(fd.get("valueTo") || "").trim();
      if (!field) return;
      if (op !== "IS_NULL" && op !== "IS_NOT_NULL" && !value) {
        toast("Enter a filter value.", true);
        return;
      }
      if (op === "IN" || op === "NOT_IN") {
        const values = value.split(",").map((s) => s.trim()).filter(Boolean);
        extraFilters.push({ field, op, value: "", values });
      } else if (op === "BETWEEN") {
        extraFilters.push({ field, op, value, valueTo });
      } else {
        extraFilters.push({ field, op, value: op === "IS_NULL" || op === "IS_NOT_NULL" ? "" : value });
      }
      void evaluateAndPaint();
    });
    canvas.querySelector("#v2-period-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const field = String(fd.get("field") || "").trim();
      const from = String(fd.get("from") || "").trim();
      const to = String(fd.get("to") || "").trim();
      if (!field || !from || !to) {
        toast("Select a date field, start date, and end date.", true);
        return;
      }
      if (from >= to) {
        toast("End date must be after start date.", true);
        return;
      }
      activePeriod = { field, from, to };
      void evaluateAndPaint();
    });
    canvas.querySelectorAll("[data-date-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const form = canvas.querySelector("#v2-period-form");
        const field = form?.elements?.field?.value;
        if (!field) return;
        const now = new Date();
        const to = now.toISOString().slice(0, 10);
        let fromDate;
        if (btn.dataset.datePreset === "ytd") {
          fromDate = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
        } else {
          const days = Number(btn.dataset.datePreset || 30);
          fromDate = new Date(now.getTime() - days * 86400_000);
        }
        activePeriod = { field, from: fromDate.toISOString().slice(0, 10), to };
        void evaluateAndPaint();
      });
    });

    canvas.querySelector("#v2-rep-sources-btn")?.addEventListener("click", () => {
      dataSourcesOpen = !dataSourcesOpen;
      paint();
    });
    canvas.querySelector("#v2-rep-sources-close")?.addEventListener("click", () => {
      dataSourcesOpen = false;
      paint();
    });

    canvas.querySelector("#v2-rep-ask-ai")?.addEventListener("click", () => {
      v2.askContext = {
        prompt: `Analyze the "${activeReport?.spec?.name || "current"}" dashboard and highlight the top anomalies or trends.`,
        scope: "MEASURES"
      };
      void navigate("agent");
    });

    canvas.querySelector("#v2-rep-duplicate")?.addEventListener("click", () => {
      if (!activeReport) return;
      v2.createNewReportDraft = true;
      v2.reportStudioMode = true;
      studioDraft = {
        id: null,
        revision: null,
        name: `${activeReport.spec.name} (Copy)`,
        description: activeReport.spec.description || "",
        filterLabel: activeReport.spec.filterLabel || "",
        tiles: structuredClone(activeReport.spec.tiles || [])
      };
      activeReport = null;
      v2.selectedTileIndex = 0;
      toast("Cloned dashboard into a new draft — click Save Draft to persist.");
      paint();
    });

    canvas.querySelector("#v2-rep-connect-data")?.addEventListener("click", () => {
      v2.subRoute.data = "add";
      void navigate("data");
    });
    canvas.querySelector("#v2-rep-hook-data")?.addEventListener("click", () => {
      v2.subRoute.data = "add";
      void navigate("data");
    });
    canvas.querySelector("#v2-rep-goto-measures")?.addEventListener("click", () => {
      v2.subRoute.explore = "measures";
      void navigate("explore");
    });
    canvas.querySelectorAll("[data-src-inspect]").forEach((btn) => {
      btn.addEventListener("click", () => {
        v2.selectedDatasetId = btn.dataset.srcInspect;
        v2.subRoute.data = "catalog";
        void navigate("data");
      });
    });
    canvas.querySelectorAll("[data-src-sql]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const cleanTbl = btn.dataset.srcSql.replace(/[^a-zA-Z0-9_]/g, "_");
        v2.preselectedSql = `SELECT * FROM ${cleanTbl} LIMIT 50`;
        v2.subRoute.explore = "sql";
        void navigate("explore");
      });
    });
    canvas.querySelectorAll("[data-src-measure]").forEach((btn) => {
      btn.addEventListener("click", () => {
        v2.selectedDatasetId = btn.dataset.srcMeasure;
        v2.subRoute.explore = "measures";
        void navigate("explore");
      });
    });
    canvas.querySelectorAll("[data-src-open-connectors]").forEach((btn) => {
      btn.addEventListener("click", () => {
        v2.subRoute.data = "add";
        void navigate("data");
      });
    });
    canvas.querySelector("#v2-whatif-range")?.addEventListener("change", (e) => {
      whatIfMultiplier = Number(e.target.value) / 100;
      void evaluateAndPaint();
    });
    canvas.querySelector("#v2-whatif-reset")?.addEventListener("click", () => {
      whatIfMultiplier = 1;
      void evaluateAndPaint();
    });

    canvas.querySelector("#v2-comments-btn")?.addEventListener("click", () => void openCommentsDrawer());

    // Menus (Share & Export)
    const toggleMenu = (triggerSel, menuSel) => {
      const trig = canvas.querySelector(triggerSel);
      const menu = canvas.querySelector(menuSel);
      if (!trig || !menu) return;
      trig.addEventListener("click", (e) => {
        e.stopPropagation();
        menu.classList.toggle("hidden");
      });
    };
    toggleMenu("#v2-share-trigger", "#v2-share-menu");
    toggleMenu("#v2-export-trigger", "#v2-export-menu");

    canvas.querySelector("#v2-copy-link")?.addEventListener("click", () => {
      const url = `${location.origin}/v2/?report=${encodeURIComponent(activeReport.id)}#reports`;
      navigator.clipboard?.writeText(url).catch(() => {});
      toast(`Copied link: ${url}`);
    });
    canvas.querySelector("#v2-subscribe-rep")?.addEventListener("click", () => {
      v2.subscriptionReportId = activeReport.id;
      v2.subRoute.inbox = "schedules";
      navigate("inbox");
    });
    canvas.querySelector("#v2-embed-rep")?.addEventListener("click", async () => {
      try {
        const res = await api(`/api/forge/reports/${encodeURIComponent(activeReport.id)}/embed-token`, {
          method: "POST",
          body: JSON.stringify({ lockedFilter: activeFilter, ttlSeconds: 86400 })
        });
        window.prompt("Signed 24-hour external embed URL:", `${location.origin}${res.embedUiPath}`);
      } catch (err) {
        toast(err.message, true);
      }
    });

    canvas.querySelector("#v2-exp-csv")?.addEventListener("click", () => {
      if (!lastEvaluation) return;
      const rows = [["Report", "Revision", "Tile", "Group", "Value", "Unit", "Rows", "Filter"]];
      for (const t of lastEvaluation.tiles) {
        rows.push([lastEvaluation.name, lastEvaluation.revision, t.title, "Total", t.data?.value ?? "", t.unit ?? "", t.data?.rows ?? 0, lastEvaluation.filter ?? ""]);
        for (const g of t.data?.groups || []) {
          rows.push([lastEvaluation.name, lastEvaluation.revision, t.title, g.label ?? "", g.value ?? "", t.unit ?? "", g.rows ?? 0, lastEvaluation.filter ?? ""]);
        }
      }
      exportCsv("veridian-report.csv", rows);
    });
    canvas.querySelector("#v2-exp-xlsx")?.addEventListener("click", async () => {
      try {
        await downloadBinary(
          `/api/forge/reports/${encodeURIComponent(activeReport.id)}/export.xlsx`,
          { draft: activeDraft, filter: activeFilter, whatIfMultiplier },
          `${lastEvaluation.name.replace(/[^A-Za-z0-9_-]/g, "_")}.xlsx`
        );
        toast("Downloaded Excel (.xlsx) workbook.");
      } catch (err) {
        toast(err.message, true);
      }
    });
    canvas.querySelector("#v2-exp-pdf")?.addEventListener("click", async () => {
      try {
        await downloadBinary(
          `/api/forge/reports/${encodeURIComponent(activeReport.id)}/export.pdf`,
          { draft: activeDraft, filter: activeFilter, whatIfMultiplier },
          `${lastEvaluation.name.replace(/[^A-Za-z0-9_-]/g, "_")}.pdf`
        );
        toast("Downloaded PDF snapshot.");
      } catch (err) {
        toast(err.message, true);
      }
    });
    canvas.querySelector("#v2-exp-print")?.addEventListener("click", () => window.print());
    canvas.querySelector("#v2-exp-tv")?.addEventListener("click", () => document.body.classList.toggle("tv-mode"));

    // Tile Contextual Actions (Drill Rows, Ask AI, PNG, Studio Select)
    canvas.querySelectorAll("[data-tile-drill]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        void openReportDrillDrawer(Number(btn.dataset.tileDrill), { kind: "TOTAL" });
      });
    });
    canvas.querySelectorAll("[data-tile-evidence]").forEach(btn => {
      btn.addEventListener("click", event => {
        event.stopPropagation();
        const tile = lastEvaluation?.tiles?.[Number(btn.dataset.tileEvidence)];
        const filterLabel = activeReport?.spec?.filterLabel || "";
        v2.omniSearch = {
          chart: tile?.title || tile?.measureName,
          query: tile?.measureName || tile?.title || "",
          filter: activeFilter ? [filterLabel, activeFilter].filter(Boolean).join(" · ") : "",
          region: /^region$/i.test(filterLabel) ? activeFilter : undefined
        };
        void navigate("search");
      });
    });
    canvas.querySelectorAll("[data-tile-ask]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const idx = Number(btn.dataset.tileAsk);
        const raw = activeReport?.spec?.tiles?.[idx];
        const evaluatedTile = lastEvaluation?.tiles?.[idx];
        v2.askContext = {
          measureKey: raw?.measureId ? `${raw.measureId}:${raw.measureVersion || 1}` : "",
          activeFilter,
          prompt: `Forecast ${evaluatedTile?.measureName || evaluatedTile?.title || "Revenue"} for the next 3 months`
        };
        navigate("agent");
      });
    });
    canvas.querySelectorAll("[data-tile-png]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const idx = Number(btn.dataset.tilePng);
        const host = canvas.querySelector(`[data-v2-chart="${idx}"]`);
        if (host && downloadChartPng(host, `veridian-tile-${idx + 1}.png`)) toast("Downloaded chart PNG.");
      });
    });

    // Studio Mode Bindings (Single Tile Inspector!)
    canvas.querySelector("#v2-enter-studio")?.addEventListener("click", async () => {
      v2.reportStudioMode = true;
      await loadActiveReport(activeId, true);
    });
    canvas.querySelector("#v2-studio-exit")?.addEventListener("click", async () => {
      v2.reportStudioMode = false;
      v2.createNewReportDraft = false;
      await loadActiveReport(activeId || reports[0]?.id, null);
    });
    canvas.querySelector("#v2-rep-history")?.addEventListener("click", () => void openHistoryDrawer());

    if (v2.reportStudioMode && studioDraft) {
      canvas.querySelectorAll("[data-tile-card]").forEach((card) => {
        card.addEventListener("click", () => {
          v2.selectedTileIndex = Number(card.dataset.tileCard);
          paint();
        });
      });

      canvas.querySelectorAll("[data-studio-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          studioTab = btn.dataset.studioTab;
          paint();
        });
      });
      canvas.querySelectorAll("[data-pick-tile]").forEach((btn) => {
        btn.addEventListener("click", () => {
          v2.selectedTileIndex = Number(btn.dataset.pickTile);
          paint();
        });
      });

      canvas.querySelector("#v2-st-name")?.addEventListener("input", (e) => (studioDraft.name = e.target.value));
      canvas.querySelector("#v2-st-filter-lbl")?.addEventListener("input", (e) => (studioDraft.filterLabel = e.target.value));
      canvas.querySelector("#v2-st-compute-eng")?.addEventListener("change", (e) => {
        studioDraft.compute = { ...(studioDraft.compute || { targetId: "", label: "" }), engine: e.target.value };
      });
      canvas.querySelector("#v2-st-compute-target")?.addEventListener("input", (e) => {
        studioDraft.compute = { ...(studioDraft.compute || { engine: "AUTO", label: "" }), targetId: e.target.value.trim() };
      });

      canvas.querySelector("#v2-st-add-tile")?.addEventListener("click", () => {
        const mId = canvas.querySelector("#v2-st-add-meas")?.value;
        const m = measures.find((x) => x.id === mId);
        if (!m) return toast("Create a measure under Explore → Measures first.", true);
        studioDraft.tiles.push({
          measureId: m.id,
          measureVersion: m.version,
          title: m.name,
          chart: m.view?.group ? "BAR" : "KPI",
          width: "HALF",
          colSpan: 6,
          page: "Overview",
          view: { ...(m.view || { group: "", grain: "CATEGORY" }) },
          filterField: "",
          detailFields: columnsForMeasure(m.id).slice(0, 5),
          targetValue: m.targetValue ?? null,
          showForecast: false,
          showAnomalies: false
        });
        v2.selectedTileIndex = studioDraft.tiles.length - 1;
        paint();
      });

      canvas.querySelector("#v2-st-add-md")?.addEventListener("click", () => {
        studioDraft.tiles.push({
          title: "Executive Note",
          chart: "MARKDOWN",
          width: "FULL",
          colSpan: 12,
          page: "Overview",
          view: { group: "", grain: "CATEGORY" },
          filterField: "",
          detailFields: [],
          markdown: "## Operational Summary\nKey takeaways and owner actions."
        });
        v2.selectedTileIndex = studioDraft.tiles.length - 1;
        paint();
      });

      const sel = studioDraft.tiles[v2.selectedTileIndex];
      if (sel) {
        canvas.querySelector("#v2-st-rm-tile")?.addEventListener("click", () => {
          studioDraft.tiles.splice(v2.selectedTileIndex, 1);
          v2.selectedTileIndex = Math.max(0, v2.selectedTileIndex - 1);
          paint();
        });
        canvas.querySelector("#v2-ti-title")?.addEventListener("input", (e) => (sel.title = e.target.value));
        canvas.querySelector("#v2-ti-chart")?.addEventListener("change", (e) => {
          sel.chart = e.target.value;
          if (sel.chart === "KPI" || sel.chart === "GAUGE") {
            sel.view = { ...(sel.view || {}), group: "", grain: "CATEGORY" };
          }
          paint();
        });
        canvas.querySelector("#v2-ti-span")?.addEventListener("change", (e) => {
          sel.colSpan = Number(e.target.value);
          sel.width = sel.colSpan >= 12 ? "FULL" : "HALF";
          paint();
        });
        canvas.querySelector("#v2-ti-md")?.addEventListener("input", (e) => (sel.markdown = e.target.value));
        canvas.querySelector("#v2-ti-group")?.addEventListener("change", (e) => {
          sel.view = { ...(sel.view || { grain: "CATEGORY" }), group: e.target.value };
        });
        canvas.querySelector("#v2-ti-grain")?.addEventListener("change", (e) => {
          sel.view = { ...(sel.view || { group: "" }), grain: e.target.value };
        });
        canvas.querySelector("#v2-ti-filter")?.addEventListener("change", (e) => (sel.filterField = e.target.value));
        canvas.querySelector("#v2-ti-target")?.addEventListener("input", (e) => {
          sel.targetValue = e.target.value === "" ? null : Number(e.target.value);
        });
        canvas.querySelector("#v2-ti-polarity")?.addEventListener("change", (e) => {
          setMetricPolarity(sel.measureId || sel.title, e.target.value);
          paint();
        });
        canvas.querySelector("#v2-ti-sec")?.addEventListener("change", (e) => {
          sel.view = { ...(sel.view || { group: "", grain: "CATEGORY" }), secondaryGroup: e.target.value };
        });
        canvas.querySelector("#v2-ti-win")?.addEventListener("change", (e) => {
          sel.view = { ...(sel.view || { group: "", grain: "CATEGORY" }), windowCalc: e.target.value };
        });
        canvas.querySelector("#v2-ti-page")?.addEventListener("input", (e) => (sel.page = e.target.value.trim() || "Overview"));
        canvas.querySelector("#v2-ti-fc")?.addEventListener("change", (e) => (sel.showForecast = e.target.checked));
        canvas.querySelector("#v2-ti-anom")?.addEventListener("change", (e) => (sel.showAnomalies = e.target.checked));
      }

      const saveStudioDraft = async () => {
        if (!studioDraft.tiles.length) {
          toast("Add at least one tile before saving.", true);
          return null;
        }
        const hasFilterField = studioDraft.tiles.some((t) => Boolean(t.filterField));
        const cleanFilterLabel = hasFilterField ? studioDraft.filterLabel.trim() || "Filter" : "";
        const spec = {
          name: studioDraft.name.trim() || "Untitled Dashboard",
          description: studioDraft.description.trim(),
          filterLabel: cleanFilterLabel,
          compute: {
            engine: studioDraft.compute?.engine || "AUTO",
            targetId: studioDraft.compute?.targetId || "",
            label: studioDraft.compute?.label || ""
          },
          tiles: studioDraft.tiles.map((t) => ({
            ...(t.measureId ? { measureId: t.measureId, measureVersion: t.measureVersion || 1 } : {}),
            title: (t.title || "Tile").trim(),
            chart: t.chart,
            width: (t.colSpan || 6) >= 12 ? "FULL" : "HALF",
            colSpan: t.colSpan || 6,
            page: t.page || "Overview",
            view: {
              group: t.view?.group || "",
              grain: t.view?.grain || "CATEGORY",
              secondaryGroup: t.view?.secondaryGroup || "",
              windowCalc: t.view?.windowCalc || "NONE"
            },
            filterField: cleanFilterLabel ? t.filterField || "" : "",
            detailFields: t.detailFields || [],
            markdown: t.markdown || "",
            targetValue: t.targetValue ?? null,
            showForecast: Boolean(t.showForecast),
            showAnomalies: Boolean(t.showAnomalies)
          }))
        };
        if (studioDraft.id) {
          await api(`/api/forge/reports/${encodeURIComponent(studioDraft.id)}`, {
            method: "PUT",
            body: JSON.stringify({ revision: studioDraft.revision, spec })
          });
          return studioDraft.id;
        } else {
          const created = await api("/api/forge/reports", { method: "POST", body: JSON.stringify(spec) });
          return created.id;
        }
      };

      canvas.querySelector("#v2-studio-save")?.addEventListener("click", async () => {
        try {
          const savedId = await saveStudioDraft();
          if (!savedId) return;
          v2.createNewReportDraft = false;
          v2.activeReportId = savedId;
          activeId = savedId;
          await loadCoreWorkspace();
          reports = v2.reports;
          toast("Draft saved.");
          await loadActiveReport(savedId, true);
        } catch (err) {
          toast(err.message, true);
        }
      });

      canvas.querySelector("#v2-studio-publish")?.addEventListener("click", async () => {
        try {
          const savedId = await saveStudioDraft();
          if (!savedId) return;
          const refreshed = await api(`/api/forge/reports/${encodeURIComponent(savedId)}?draft=true`);
          await api(`/api/forge/reports/${encodeURIComponent(savedId)}/publish`, {
            method: "POST",
            body: JSON.stringify({ revision: refreshed.draftRevision })
          });
          v2.reportStudioMode = false;
          v2.createNewReportDraft = false;
          v2.activeReportId = savedId;
          activeId = savedId;
          await loadCoreWorkspace();
          reports = v2.reports;
          toast("Dashboard published.");
          await loadActiveReport(savedId, false);
        } catch (err) {
          toast(err.message, true);
        }
      });

      canvas.querySelector("#v2-studio-unpublish")?.addEventListener("click", async () => {
        try {
          await api(`/api/forge/reports/${encodeURIComponent(activeReport.id)}/unpublish`, {
            method: "POST",
            body: "{}"
          });
          await loadCoreWorkspace();
          reports = v2.reports;
          toast("Dashboard unpublished.");
          await loadActiveReport(activeReport.id, true);
        } catch (err) {
          toast(err.message, true);
        }
      });
    }
  }

  await loadActiveReport(activeId);
}

/* ============================================================================
 * 3. EXPLORE — Manual Power-User Workbenches Only (Measures · SQL Lab · Notebooks)
 *    All conversational AI & forecasting now lives in the unified 'AI Agent' section!
 * ========================================================================== */
export async function renderExplore(canvas, navigate) {
  const validSubs = new Set(["sql", "measures"]);
  const sub = validSubs.has(v2.subRoute.explore) ? v2.subRoute.explore : "sql";
  v2.subRoute.explore = sub;

  const subNavHtml = `
    <div class="v2-between" style="align-items:center">
      <div class="v2-subnav">
        <button type="button" class="v2-subtab ${sub === "sql" ? "active" : ""}" data-exp-sub="sql">SQL Editor</button>
        <button type="button" class="v2-subtab ${sub === "measures" ? "active" : ""}" data-exp-sub="measures">Measures (${v2.measures.length})</button>
      </div>
      <div class="v2-row" style="gap:8px">
        <button type="button" class="v2-btn v2-btn-sm" id="v2-explore-goto-ws">Open Notebooks in Workspace →</button>
        <button type="button" class="v2-btn v2-btn-sm" id="v2-explore-goto-agent">✦ Ask AI Agent →</button>
      </div>
    </div>
  `;

  canvas.innerHTML = `<div class="v2-container">${subNavHtml}<div id="v2-explore-body"></div></div>`;
  canvas.querySelectorAll("[data-exp-sub]").forEach((btn) => {
    btn.addEventListener("click", () => {
      v2.subRoute.explore = btn.dataset.expSub;
      void renderExplore(canvas, navigate);
    });
  });
  canvas.querySelector("#v2-explore-goto-ws")?.addEventListener("click", () => {
    v2.workspaceSelectedNode = "grp:notebooks";
    void navigate("workspace");
  });
  canvas.querySelector("#v2-explore-goto-agent")?.addEventListener("click", () => navigate("agent"));

  const body = canvas.querySelector("#v2-explore-body");
  if (sub === "measures") await mountProgressiveMeasures(body, navigate);
  else await mountCleanSqlLab(body, navigate);
}

/* --- 3A. Unified Ask & Forecast (Consolidates all 3 AI Prompt Surfaces!) --- */
async function mountUnifiedAsk(host) {
  const catRes = await api("/api/forge/analyst").catch(() => ({ measures: [], reports: [] }));
  const catalog = catRes.measures || [];
  let activeScope = v2.askContext?.scope || "MEASURES"; // MEASURES | SQL | DOCS
  const initialMeasure = v2.askContext?.measureKey || (catalog[0] ? `${catalog[0].measure.id}:${catalog[0].measure.version}` : "");
  const initialPrompt = v2.askContext?.prompt || "";
  v2.askContext = null;

  const MODEL_NAMES = {
    TIMESTRAL: "Mistral Timestral-209M",
    LINEAR: "Linear Regression (OLS)",
    BOOSTED_TREE: "Gradient-Boosted Trees"
  };
  const REASON_EXPLANATIONS = {
    TIMESTRAL_DEFAULT: "Heuristic default (12+ historical periods, non-flat series)",
    SHORT_HISTORY: "Short-history guardrail (<12 periods) → routed to Linear OLS",
    FLAT_SERIES: "Constant/flat-series guardrail → routed to Linear OLS",
    EXPLICIT_REQUEST: "User-requested method in prompt",
    EXOGENOUS_DRIVERS: "Exogenous driver regression",
    AGREEMENT_OVERRIDE: "Historical rolling cross-validation + router agreement",
    DECISIVE_CV_OVERRIDE: "Historical backtest override"
  };

  function render() {
    const sqlBlocked = activeScope === "SQL" ? demoRestrictionReason("sql_execute") : null;
    const docsBlocked = activeScope === "DOCS" ? demoRestrictionReason("admin_mutation") : null;
    const activeCand = catalog.find((c) => `${c.measure.id}:${c.measure.version}` === (host.querySelector("#v2-ask-meas")?.value || initialMeasure)) || catalog[0];
    const mName = activeCand?.measure?.name || "Revenue";

    host.innerHTML = `
      <section class="v2-card">
        <div class="v2-between" style="margin-bottom:12px">
          <div>
            <h2 class="v2-h2">Ask, Compare &amp; Forecast</h2>
            <p class="v2-desc">We recommend a calculation or forecast method using available history and show why—without opaque black-box answers.</p>
          </div>
          <div class="v2-subnav" aria-label="Question data scope">
            <button type="button" class="v2-subtab ${activeScope === "MEASURES" ? "active" : ""}" data-ask-scope="MEASURES">Certified Measures</button>
            <button type="button" class="v2-subtab ${activeScope === "SQL" ? "active" : ""}" data-ask-scope="SQL">Raw Tables (SQL)</button>
            <button type="button" class="v2-subtab ${activeScope === "DOCS" ? "active" : ""}" data-ask-scope="DOCS">Operations &amp; Docs</button>
          </div>
        </div>


        <form id="v2-ask-form" style="display:flex;flex-direction:column;gap:12px;margin-top:${sqlBlocked || docsBlocked ? "12px" : "0"}">
          <div class="v2-row" style="align-items:flex-end">
            ${
              activeScope === "MEASURES"
                ? `<label class="v2-field" style="min-width:230px">Active measure
                    <select id="v2-ask-meas" name="measure">
                      ${catalog.map((c) => opt(`${c.measure.id}:${c.measure.version}`, `${c.measure.name} (v${c.measure.version})`, `${c.measure.id}:${c.measure.version}` === initialMeasure)).join("")}
                    </select>
                  </label>`
                : ""
            }
            <label class="v2-field" style="flex:1">Question
              <input type="text" id="v2-ask-q" name="q" required value="${esc(initialPrompt)}" placeholder="${
                activeScope === "MEASURES"
                  ? `e.g. Forecast ${mName} for the next 3 months, or compare by region`
                  : activeScope === "SQL"
                  ? "e.g. Show total revenue and order count per region"
                  : "e.g. Summarize high-risk European facilities and open supply-chain dossiers"
              }" />
            </label>
            <button type="submit" class="v2-btn v2-btn-primary" ${sqlBlocked || docsBlocked ? "disabled" : ""}>Run Analysis</button>
          </div>

          ${
            activeScope === "MEASURES" && catalog.length
              ? `<div class="v2-row">
                  <span class="v2-desc">Quick tasks:</span>
                  <button type="button" class="v2-chip" data-preset="Forecast ${esc(mName)} for the next 3 months">Forecast 3 months</button>
                  <button type="button" class="v2-chip" data-preset="Forecast ${esc(mName)} for the next 6 months">Forecast 6 months</button>
                  <button type="button" class="v2-chip" data-preset="Forecast linear trend of ${esc(mName)} for the next 6 months">Linear OLS baseline</button>
                  <button type="button" class="v2-chip" data-preset="Show ${esc(mName)} by month">Monthly breakdown</button>
                </div>`
              : ""
          }
        </form>
      </section>
      <div id="v2-ask-output" style="margin-top:14px"></div>
    `;

    host.querySelectorAll("[data-ask-scope]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeScope = btn.dataset.askScope;
        render();
      });
    });

    host.querySelectorAll("[data-preset]").forEach((chip) => {
      chip.addEventListener("click", () => {
        host.querySelector("#v2-ask-q").value = chip.dataset.preset;
        host.querySelector("#v2-ask-form").requestSubmit();
      });
    });

    host.querySelector("#v2-ask-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const out = host.querySelector("#v2-ask-output");
      const question = host.querySelector("#v2-ask-q").value.trim();
      if (!question) return;
      out.innerHTML = `<section class="v2-card"><p class="v2-desc">Evaluating governed data and validating calculation plan…</p></section>`;

      try {
        if (activeScope === "MEASURES") {
          const measVal = host.querySelector("#v2-ask-meas")?.value || "";
          const [mId, mVer] = measVal.split(":");
          const isExplicit = /\b(linear|ols|boosted\s+trees?|timestral|mistral)\b/i.test(question);
          const planned = await api("/api/forge/analyst/plan", {
            method: "POST",
            body: JSON.stringify({
              question,
              ...(mId ? { measure: { id: mId, version: Number(mVer) || 1 } } : {}),
              useModel: true,
              verify: true
            })
          });
          if (planned.plan?.forecast && !isExplicit) {
            planned.plan.forecast.autoSelect = true;
          }
          const answer = await api("/api/forge/analyst/run", {
            method: "POST",
            body: JSON.stringify(planned.plan)
          });

          const fc = answer.forecast;
          const selReason = fc?.selectionReason ? REASON_EXPLANATIONS[fc.selectionReason] || fc.selectionReason : null;
          out.innerHTML = `<section class="v2-card">
            <div class="v2-between">
              <div>
                <div class="v2-eyebrow">${esc(answer.measure.name)} · Revision v${answer.measure.version}</div>
                <div class="v2-kpi-num">${esc(formatMetricValue(answer.primary.value, answer.measure.currency, answer.measure.unit))}</div>
                <div class="v2-desc">${answer.primary.rows} contributing rows · Grain: ${esc(answer.plan.view.grain)}${answer.plan.view.group ? ` by ${esc(answer.plan.view.group)}` : ""}</div>
              </div>
              <div class="v2-row">
                ${fc ? `<span class="v2-pill v2-pill-green">Method: ${esc(MODEL_NAMES[fc.method] || fc.method)}</span>` : ""}
                <span class="v2-pill">${esc(planned.planner === "MODEL" ? "LLM + Verified Plan" : "Deterministic Plan")}</span>
              </div>
            </div>

            ${
              fc
                ? `<div class="v2-banner v2-banner-brand" style="margin-top:12px">
                    <div>
                      <strong>Why this method was chosen:</strong> ${esc(selReason || "Selected from series history")}.
                      ${fc.points?.length ? ` Projected next ${fc.points.length} period(s) shown with uncertainty bounds below.` : ""}
                    </div>
                  </div>
                  <div class="table-wrap" style="margin-top:12px"><table>
                    <thead><tr><th>Future Period</th><th>Forecast</th><th>Lower Bound</th><th>Upper Bound</th></tr></thead>
                    <tbody>${(fc.points || [])
                      .map(
                        (pt) => `<tr>
                          <td><strong>${esc(pt.label)}</strong></td>
                          <td><strong>${esc(formatMetricValue(pt.value, answer.measure.currency, answer.measure.unit))}</strong></td>
                          <td>${esc(formatMetricValue(pt.lower ?? pt.low, answer.measure.currency, answer.measure.unit))}</td>
                          <td>${esc(formatMetricValue(pt.upper ?? pt.high, answer.measure.currency, answer.measure.unit))}</td>
                        </tr>`
                      )
                      .join("")}</tbody>
                  </table></div>`
                : ""
            }

            ${
              answer.primary.groups?.length
                ? `<div class="table-wrap" style="margin-top:12px"><table>
                    <thead><tr><th>${esc(answer.plan.view.group || "Period / Group")}</th><th>Value</th><th>Rows</th></tr></thead>
                    <tbody>${answer.primary.groups
                      .map(
                        (g) => `<tr>
                          <td>${esc(g.label ?? "(Missing)")}</td>
                          <td>${esc(formatMetricValue(g.value, answer.measure.currency, answer.measure.unit))}</td>
                          <td>${g.rows}</td>
                        </tr>`
                      )
                      .join("")}</tbody>
                  </table></div>`
                : ""
            }

            <details style="margin-top:12px">
              <summary style="cursor:pointer;font-size:12px;font-weight:600;color:var(--ink-secondary)">Inspect verified execution plan &amp; filters</summary>
              <pre class="v2-code" style="margin-top:8px">${esc(JSON.stringify(answer.plan, null, 2))}</pre>
            </details>
          </section>`;
        } else if (activeScope === "SQL") {
          const res = await api("/api/forge/duckdb/ask", {
            method: "POST",
            body: JSON.stringify({ question, model: "phi4:14b", verify: true })
          });
          const cols = res.duckdb?.columns || [];
          out.innerHTML = `<section class="v2-card">
            <div class="v2-between">
              <div>
                <div class="v2-eyebrow">Compiled Lakehouse SQL · ${esc(res.plannerUsed)}</div>
                <div class="v2-desc">${res.duckdb?.rowCount || 0} rows in ${res.duckdb?.durationMs || 0}ms</div>
              </div>
              <span class="v2-pill v2-pill-green">${res.verification?.repaired ? "Critic Auto-Repaired" : "Verified Read-Only SQL"}</span>
            </div>
            <pre class="v2-code" style="margin-top:10px">${esc(res.compiledSql)}</pre>
            <div class="table-wrap" style="margin-top:10px"><table>
              <thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead>
              <tbody>${(res.duckdb?.rows || []).slice(0, 25).map((r) => `<tr>${cols.map((c) => `<td>${esc(r[c] ?? "—")}</td>`).join("")}</tr>`).join("")}</tbody>
            </table></div>
          </section>`;
        } else {
          const res = await api("/api/minerva/copilot", {
            method: "POST",
            body: JSON.stringify({ prompt: question })
          });
          out.innerHTML = `<section class="v2-card">
            <div class="v2-between">
              <div class="v2-eyebrow">Operations &amp; Documents Response · ${esc(res.providerUsed)}</div>
              <span class="v2-pill">Read-only informational answer</span>
            </div>
            <div class="v2-code" style="margin-top:10px;background:#ffffff">${esc(res.answerMarkdown)}</div>
          </section>`;
        }
      } catch (err) {
        out.innerHTML = `<div class="v2-banner v2-banner-danger">${esc(err.message)}</div>`;
      }
    });
  }

  render();
  if (initialPrompt) {
    host.querySelector("#v2-ask-form")?.requestSubmit();
  }
}

/* --- 3B. Progressive Measure Builder (3 Fields for a Count, 4 for a Sum!) --- */
async function mountProgressiveMeasures(host) {
  const datasets = v2.datasets || [];
  const canPublish = Boolean(v2.bootstrap?.activePersona?.canManageOntology);
  const relRes = await api("/api/forge/semantic/relationships").catch(() => ({ relationships: [] }));
  const relationships = relRes.relationships || [];

  let editingMeasure = v2.selectedMeasureId ? v2.measures.find((m) => m.id === v2.selectedMeasureId) || null : null;
  v2.selectedMeasureId = "";

  let draft = editingMeasure
    ? structuredClone(editingMeasure)
    : {
        name: "Orders",
        datasetId: datasets[0]?.id || "",
        operation: "COUNT",
        field: "",
        denominator: "",
        formula: "",
        condition: "",
        unit: "",
        currency: "",
        targetValue: null,
        published: false,
        joins: [],
        filters: [],
        relativeDate: null,
        view: { group: "", grain: "CATEGORY", secondaryGroup: "", windowCalc: "NONE" }
      };

  let previewState = null;

  function availableCols() {
    const ds = datasets.find((d) => d.id === draft.datasetId);
    const cols = [...(ds?.schemaColumns || [])];
    for (const j of draft.joins || []) {
      const target = datasets.find((d) => d.id === j.datasetId);
      for (const c of target?.schemaColumns || []) cols.push(`${j.alias}.${c}`);
    }
    return [...new Set(cols)];
  }

  let previewSeq = 0;
  let previewTimer = null;

  function formatShortPreviewError(rawMsg) {
    const msg = String(rawMsg || "Unable to preview measure.");
    try {
      const parsed = JSON.parse(msg);
      if (Array.isArray(parsed) && parsed[0]?.message) {
        const first = parsed[0];
        const path = Array.isArray(first.path) && first.path.length ? `${first.path.join(".")}: ` : "";
        return `${path}${first.message}`.slice(0, 140);
      }
    } catch {}
    return msg.length > 140 ? `${msg.slice(0, 137)}…` : msg;
  }

  async function runLivePreview() {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(async () => {
      const el = host.querySelector("#v2-meas-live-preview");
      if (!draft.datasetId) {
        if (el) el.innerHTML = `<span class="v2-desc">Select a table and calculation to see a live preview.</span>`;
        return;
      }
      const payload = buildMeasurePayload();
      const op = payload.operation;
      if (!["COUNT", "FORMULA"].includes(op) && !payload.field) {
        if (el) el.innerHTML = `<span class="v2-desc">Select a column to preview ${esc(op)}.</span>`;
        return;
      }
      if (op === "RATIO" && !payload.denominator) {
        if (el) el.innerHTML = `<span class="v2-desc">Select a denominator column to preview ratio.</span>`;
        return;
      }
      if (op === "FORMULA" && !payload.formula.trim()) {
        if (el) el.innerHTML = `<span class="v2-desc">Enter a formula expression to preview.</span>`;
        return;
      }
      if (["COUNT_IF", "SUM_IF", "SHARE_IF"].includes(op) && !payload.condition.trim()) {
        if (el) el.innerHTML = `<span class="v2-desc">Enter a filter condition to preview.</span>`;
        return;
      }

      const seq = ++previewSeq;
      try {
        const { view, ...spec } = payload;
        previewState = await api("/api/forge/semantic/preview", {
          method: "POST",
          body: JSON.stringify({ spec, view })
        });
        if (seq !== previewSeq || !host.isConnected) return;
        const curEl = host.querySelector("#v2-meas-live-preview");
        if (curEl && previewState) {
          curEl.innerHTML = `<strong>Live Preview:</strong> ${esc(payload.name)} = <strong>${esc(formatMetricValue(previewState.value, payload.currency, payload.unit))}</strong> <span class="v2-desc">(${previewState.rows} rows · ${esc(view.group ? `${view.group} [${view.grain}]` : "Total")})</span>`;
        }
      } catch (err) {
        if (seq !== previewSeq || !host.isConnected) return;
        const curEl = host.querySelector("#v2-meas-live-preview");
        if (curEl) curEl.innerHTML = `<span class="v2-desc" style="color:var(--danger)">${esc(formatShortPreviewError(err.message))}</span>`;
      }
    }, 260);
  }

  function buildMeasurePayload() {
    const op = draft.operation;
    const needsField = !["COUNT", "FORMULA"].includes(op);
    const isCond = ["COUNT_IF", "SUM_IF", "SHARE_IF"].includes(op);
    return {
      name: (draft.name || "Untitled Measure").trim(),
      datasetId: draft.datasetId,
      operation: op,
      // Acceptance Test #3: Changing calculation automatically clears incompatible hidden settings!
      field: needsField ? draft.field : "",
      denominator: op === "RATIO" ? draft.denominator : "",
      formula: op === "FORMULA" ? draft.formula : "",
      condition: isCond ? draft.condition : "",
      unit: op === "SHARE_IF" ? "%" : (draft.unit || "").trim(),
      currency: op === "COUNT" || op === "SHARE_IF" ? "" : (draft.currency || "").trim(),
      targetValue: draft.targetValue === "" || draft.targetValue == null ? null : Number(draft.targetValue),
      published: Boolean(draft.published),
      joins: draft.joins || [],
      filters: (draft.filters || []).filter((f) => f.field),
      relativeDate: draft.relativeDate,
      view: {
        group: draft.view?.group || "",
        grain: draft.view?.group ? draft.view?.grain || "CATEGORY" : "CATEGORY",
        secondaryGroup: draft.view?.group ? draft.view?.secondaryGroup || "" : "",
        windowCalc: draft.view?.group ? draft.view?.windowCalc || "NONE" : "NONE"
      }
    };
  }

  function paint() {
    const cols = availableCols();
    const op = draft.operation;
    const needsField = !["COUNT", "FORMULA"].includes(op);
    const needsDenom = op === "RATIO";
    const needsFormula = op === "FORMULA";
    const needsCond = ["COUNT_IF", "SUM_IF", "SHARE_IF"].includes(op);
    if (needsField && !draft.field && cols.length) {
      draft.field = cols.find((c) => /revenue|amount|cost|price|qty|score/i.test(c)) || cols[0];
    }

    const visibleCoreFieldCount = 3 + (needsField ? 1 : 0) + (needsDenom ? 1 : 0) + (needsFormula || needsCond ? 1 : 0);

    host.innerHTML = `
      <div class="v2-catalog-split">
        <!-- Left: Separate Browse State -->
        <aside class="v2-card">
          <div class="v2-between" style="margin-bottom:10px">
            <strong class="v2-h2">Saved Measures</strong>
            <button type="button" class="v2-btn v2-btn-primary v2-btn-sm" id="v2-meas-new-btn">+ New</button>
          </div>
          <div style="display:flex;flex-direction:column;gap:4px">
            ${
              v2.measures.length
                ? v2.measures
                    .map(
                      (m) => `<button type="button" class="v2-asset-btn ${editingMeasure?.id === m.id ? "active" : ""}" data-pick-meas="${esc(m.id)}">
                        <span>${esc(m.name)}</span>
                        <span class="v2-pill ${m.published ? "v2-pill-green" : ""}">v${m.version}</span>
                      </button>`
                    )
                    .join("")
                : `<p class="v2-desc">No saved measures yet.</p>`
            }
          </div>
        </aside>

        <!-- Right: Progressive Create / Edit Form -->
        <section class="v2-card">
          <div class="v2-between" style="margin-bottom:12px">
            <div>
              <div class="v2-eyebrow">${editingMeasure ? `Editing v${editingMeasure.version}` : "Create Measure"} · ${visibleCoreFieldCount} core fields</div>
              <h2 class="v2-h2">${op === "COUNT" ? "Three fields for a row count" : `Progressive ${op} definition`}</h2>
            </div>
            ${editingMeasure?.editable ? `<button type="button" class="v2-btn v2-btn-danger v2-btn-sm" id="v2-meas-archive">Archive</button>` : ""}
          </div>

          <form id="v2-meas-form" style="display:flex;flex-direction:column;gap:14px">
            <div class="v2-form-grid">
              <label class="v2-field">Dataset
                <select id="v2-m-ds">${datasets.map((d) => opt(d.id, d.name, d.id === draft.datasetId)).join("")}</select>
              </label>
              <label class="v2-field">Calculation
                <select id="v2-m-op">${OPERATIONS.map(([v, l]) => opt(v, l, v === op)).join("")}</select>
              </label>
              ${
                needsField
                  ? `<label class="v2-field">Column
                      <select id="v2-m-field">${cols.map((c) => opt(c, c, c === draft.field)).join("")}</select>
                    </label>`
                  : ""
              }
              ${
                needsDenom
                  ? `<label class="v2-field">Denominator column
                      <select id="v2-m-denom">${cols.map((c) => opt(c, c, c === draft.denominator)).join("")}</select>
                    </label>`
                  : ""
              }
              <label class="v2-field">Measure name
                <input id="v2-m-name" required maxlength="100" value="${esc(draft.name)}" />
              </label>
            </div>

            ${
              needsFormula || needsCond
                ? `<label class="v2-field">${needsFormula ? "Formula expression" : "Filter condition (e.g. status = 'LATE')"}
                    <input id="v2-m-expr" required value="${esc(needsFormula ? draft.formula : draft.condition)}" placeholder="${needsFormula ? "(SUM(revenue) - SUM(cost)) / NULLIF(SUM(revenue), 0) * 100" : "status = 'LATE'"}" />
                  </label>`
                : ""
            }

            <!-- Always-Visible Live Calculation & Grain Preview -->
            <div class="v2-banner v2-banner-brand" id="v2-meas-live-preview">
              Calculating live preview…
            </div>

            <!-- Progressive Disclosure for Grouping, Units & Access -->
            <details ${(draft.view?.group || draft.unit || draft.targetValue != null || draft.joins?.length) ? "open" : ""}>
              <summary style="cursor:pointer;font-weight:600;color:var(--ink-secondary)">Grouping, display units, targets &amp; joins (optional)</summary>
              <div style="display:flex;flex-direction:column;gap:12px;margin-top:12px;padding-top:12px;border-top:1px solid var(--border)">
                <div class="v2-form-grid">
                  <label class="v2-field">Default group by
                    <select id="v2-m-group">${opt("", "All rows (Total)", !draft.view?.group)}${cols.map((c) => opt(c, c, c === draft.view?.group)).join("")}</select>
                  </label>
                  ${
                    draft.view?.group
                      ? `<label class="v2-field">Calendar grain
                          <select id="v2-m-grain">${GRAINS.map((g) => opt(g, g, g === (draft.view?.grain || "CATEGORY"))).join("")}</select>
                        </label>
                        <label class="v2-field">Secondary pivot
                          <select id="v2-m-sec">${opt("", "(None)", !draft.view?.secondaryGroup)}${cols.map((c) => opt(c, c, c === draft.view?.secondaryGroup)).join("")}</select>
                        </label>
                        <label class="v2-field">Window calculation
                          <select id="v2-m-win">${WINDOWS.map(([v, l]) => opt(v, l, v === (draft.view?.windowCalc || "NONE"))).join("")}</select>
                        </label>`
                      : ""
                  }
                </div>

                <div class="v2-form-grid">
                  ${
                    op !== "COUNT" && op !== "SHARE_IF"
                      ? `<label class="v2-field">Currency (ISO)<input id="v2-m-curr" maxlength="10" value="${esc(draft.currency || "")}" placeholder="EUR, USD, CHF" /></label>
                         <label class="v2-field">Unit<input id="v2-m-unit" maxlength="30" value="${esc(draft.unit || "")}" placeholder="%, days, units" /></label>`
                      : ""
                  }
                  <label class="v2-field">Target / Ceiling<input type="number" step="any" id="v2-m-target" value="${draft.targetValue ?? ""}" placeholder="Optional goal" /></label>
                  <label class="v2-field">Visibility
                    <select id="v2-m-pub">
                      ${opt("false", "Private draft", !draft.published)}
                      ${canPublish ? opt("true", "Published to workspace", Boolean(draft.published)) : ""}
                    </select>
                  </label>
                </div>

                ${
                  relationships.length
                    ? `<div class="v2-row">
                        <select id="v2-m-rel" style="max-width:280px">
                          <option value="">Attach saved relationship…</option>
                          ${relationships.map((r) => opt(r.id, `${r.name} (${r.join.alias})`)).join("")}
                        </select>
                        <button type="button" class="v2-btn v2-btn-sm" id="v2-m-add-rel">Attach Join</button>
                        ${(draft.joins || []).map((j, idx) => `<span class="v2-pill v2-pill-blue">${esc(j.alias)} (${esc(j.sourceField)}→${esc(j.targetField)}) <button type="button" data-rm-j="${idx}" style="border:none;background:none;cursor:pointer;font-weight:700">×</button></span>`).join("")}
                      </div>`
                    : ""
                }
              </div>
            </details>

            <div class="v2-row">
              <button type="submit" class="v2-btn v2-btn-primary">${editingMeasure ? "Save New Revision" : "Save Measure"}</button>
              <button type="button" class="v2-btn" id="v2-m-recalc">Refresh Preview</button>
            </div>
          </form>
        </section>
      </div>
    `;

    void runLivePreview();

    host.querySelectorAll("[data-pick-meas]").forEach((btn) => {
      btn.addEventListener("click", () => {
        editingMeasure = v2.measures.find((m) => m.id === btn.dataset.pickMeas) || null;
        if (editingMeasure) draft = structuredClone(editingMeasure);
        paint();
      });
    });
    host.querySelector("#v2-meas-new-btn")?.addEventListener("click", () => {
      editingMeasure = null;
      draft = {
        name: "Orders",
        datasetId: datasets[0]?.id || "",
        operation: "COUNT",
        field: "",
        denominator: "",
        formula: "",
        condition: "",
        unit: "",
        currency: "",
        targetValue: null,
        published: false,
        joins: [],
        filters: [],
        relativeDate: null,
        view: { group: "", grain: "CATEGORY", secondaryGroup: "", windowCalc: "NONE" }
      };
      paint();
    });

    host.querySelector("#v2-m-ds")?.addEventListener("change", (e) => {
      draft.datasetId = e.target.value;
      draft.field = "";
      draft.joins = [];
      paint();
    });
    host.querySelector("#v2-m-op")?.addEventListener("change", (e) => {
      const nextOp = e.target.value;
      draft.operation = nextOp;
      // Clear incompatible hidden settings automatically!
      if (nextOp === "COUNT") {
        draft.field = "";
        draft.currency = "";
        draft.unit = "";
        if (draft.name === "Revenue") draft.name = "Orders";
      } else if (nextOp === "SUM" && draft.name === "Orders") {
        draft.name = "Revenue";
      }
      if (nextOp !== "RATIO") draft.denominator = "";
      if (nextOp !== "FORMULA") draft.formula = "";
      if (!["COUNT_IF", "SUM_IF", "SHARE_IF"].includes(nextOp)) draft.condition = "";
      paint();
    });
    host.querySelector("#v2-m-field")?.addEventListener("change", (e) => {
      draft.field = e.target.value;
      void runLivePreview();
    });
    host.querySelector("#v2-m-denom")?.addEventListener("change", (e) => {
      draft.denominator = e.target.value;
      void runLivePreview();
    });
    host.querySelector("#v2-m-name")?.addEventListener("input", (e) => {
      draft.name = e.target.value;
    });
    host.querySelector("#v2-m-expr")?.addEventListener("input", (e) => {
      if (draft.operation === "FORMULA") draft.formula = e.target.value;
      else draft.condition = e.target.value;
    });
    host.querySelector("#v2-m-group")?.addEventListener("change", (e) => {
      draft.view = { ...(draft.view || {}), group: e.target.value };
      paint();
    });
    host.querySelector("#v2-m-grain")?.addEventListener("change", (e) => {
      draft.view.grain = e.target.value;
      void runLivePreview();
    });
    host.querySelector("#v2-m-sec")?.addEventListener("change", (e) => {
      draft.view.secondaryGroup = e.target.value;
      void runLivePreview();
    });
    host.querySelector("#v2-m-win")?.addEventListener("change", (e) => {
      draft.view.windowCalc = e.target.value;
      void runLivePreview();
    });
    host.querySelector("#v2-m-curr")?.addEventListener("input", (e) => (draft.currency = e.target.value));
    host.querySelector("#v2-m-unit")?.addEventListener("input", (e) => (draft.unit = e.target.value));
    host.querySelector("#v2-m-target")?.addEventListener("input", (e) => (draft.targetValue = e.target.value));
    host.querySelector("#v2-m-pub")?.addEventListener("change", (e) => (draft.published = e.target.value === "true"));

    host.querySelector("#v2-m-add-rel")?.addEventListener("click", () => {
      const rId = host.querySelector("#v2-m-rel")?.value;
      const rel = relationships.find((r) => r.id === rId);
      if (rel) {
        draft.joins = [...(draft.joins || []), structuredClone(rel.join)];
        paint();
      }
    });
    host.querySelectorAll("[data-rm-j]").forEach((b) => {
      b.addEventListener("click", () => {
        draft.joins.splice(Number(b.dataset.rmJ), 1);
        paint();
      });
    });

    host.querySelector("#v2-m-recalc")?.addEventListener("click", () => void runLivePreview());

    host.querySelector("#v2-meas-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        const payload = buildMeasurePayload();
        const saved = editingMeasure
          ? await api(`/api/forge/semantic/${encodeURIComponent(editingMeasure.id)}`, {
              method: "PUT",
              body: JSON.stringify(payload)
            })
          : await api("/api/forge/semantic", { method: "POST", body: JSON.stringify(payload) });
        await loadCoreWorkspace();
        editingMeasure = v2.measures.find((m) => m.id === saved.id) || saved;
        toast(`Saved measure '${payload.name}' (v${saved.version || 1}).`);
        paint();
      } catch (err) {
        toast(err.message, true);
      }
    });

    host.querySelector("#v2-meas-archive")?.addEventListener("click", async () => {
      if (!editingMeasure || !confirm(`Archive measure '${editingMeasure.name}'?`)) return;
      try {
        await api(`/api/forge/semantic/${encodeURIComponent(editingMeasure.id)}`, { method: "DELETE" });
        await loadCoreWorkspace();
        editingMeasure = null;
        toast("Measure archived.");
        paint();
      } catch (err) {
        toast(err.message, true);
      }
    });
  }

  paint();
}

/* --- 3C. Clean SQL Lab (Capability-Aware Before Click + Preserves Selected Table!) --- */
async function mountCleanSqlLab(host) {
  const lab = await api("/api/forge/sql-lab/state").catch(() => ({ savedQueries: [], history: [], configuredEngine: "auto" }));
  const datasets = v2.datasets || [];
  const restricted = demoRestrictionReason("sql_execute");
  const defaultTable = v2.selectedDatasetId
    ? v2.selectedDatasetId.replace(/[^a-zA-Z0-9_]/g, "_")
    : datasets[0]
    ? datasets[0].id.replace(/[^a-zA-Z0-9_]/g, "_")
    : "ontology_objects";
  const starterSql = v2.preselectedSql || `SELECT * FROM ${defaultTable} LIMIT 25`;
  v2.preselectedSql = "";

  // In Demo Mode, fetch an example table snapshot upfront so the user gets immediate value AND sees why Run SQL is disabled!
  let demoSample = null;
  if (restricted && datasets[0]) {
    const targetDs = datasets.find((d) => d.id === v2.selectedDatasetId) || datasets[0];
    demoSample = await api(`/api/forge/bi-catalog/datasets/${encodeURIComponent(targetDs.id)}/preview?limit=25`).catch(() => null);
  }

  host.innerHTML = `
    <div class="v2-catalog-split" style="margin-top:${restricted ? "12px" : "0"}">
      <aside class="v2-card">
        <div class="v2-eyebrow">Schema Explorer</div>
        <div style="display:flex;flex-direction:column;gap:6px;margin-top:10px">
          ${datasets
            .map((d) => {
              const sqlName = d.id.replace(/[^a-zA-Z0-9_]/g, "_");
              return `<details ${d.id === v2.selectedDatasetId ? "open" : ""}>
                <summary style="cursor:pointer;font-weight:600;font-size:12.5px">${esc(sqlName)} <span class="v2-desc">(${d.rowCount})</span></summary>
                <div class="v2-desc" style="padding:4px 0 4px 12px">${(d.schemaColumns || []).map((c) => esc(c)).join(", ")}</div>
                <button type="button" class="v2-btn v2-btn-ghost v2-btn-sm" data-insert-tbl="${esc(sqlName)}">Select top 25 →</button>
              </details>`;
            })
            .join("")}
        </div>
      </aside>

      <section class="v2-card" style="display:flex;flex-direction:column;gap:12px">
        <div class="v2-between">
          <div class="v2-row">
            <select id="v2-sql-engine" style="width:auto">
              ${opt("auto", "Engine: Auto (DuckDB / SQLite)", lab.configuredEngine === "auto")}
              ${opt("duckdb", "DuckDB v2 OLAP", lab.configuredEngine === "duckdb")}
              ${opt("sqlite", "Embedded SQLite", lab.configuredEngine === "sqlite")}
            </select>
            ${
              lab.savedQueries?.length
                ? `<select id="v2-sql-saved" style="width:auto"><option value="">Saved queries (${lab.savedQueries.length})…</option>${lab.savedQueries.map((q) => opt(q.id, q.name)).join("")}</select>`
                : ""
            }
          </div>
          <div class="v2-row">
            <button type="button" class="v2-btn v2-btn-primary" id="v2-sql-run" ${restricted ? 'disabled' : ""}>
              Run SQL
            </button>
            <button type="button" class="v2-btn" id="v2-sql-save" ${restricted ? "disabled" : ""}>Save</button>
            <button type="button" class="v2-btn" id="v2-sql-mat" ${restricted ? "disabled" : ""}>Materialize View</button>
            <button type="button" class="v2-btn" id="v2-sql-xlsx" ${restricted ? "disabled" : ""}>.XLSX</button>
          </div>
        </div>

        <textarea id="v2-sql-editor" class="v2-code" rows="7" ${restricted ? "readonly" : ""}>${esc(starterSql)}</textarea>
        <div id="v2-sql-params" class="v2-row"></div>

        <div id="v2-sql-result">
          ${
            restricted && demoSample?.rows?.length
              ? `<div class="v2-between" style="margin-bottom:8px">
                  <span class="v2-pill">${esc(demoSample.datasetName)}</span>
                  <span class="v2-desc">${demoSample.rows.length} rows</span>
                </div>
                <div class="table-wrap"><table>
                  <thead><tr>${(demoSample.columns || []).map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead>
                  <tbody>${demoSample.rows.slice(0, 12).map((r) => `<tr>${(demoSample.columns || []).map((c) => `<td>${esc(r[c] ?? "—")}</td>`).join("")}</tr>`).join("")}</tbody>
                </table></div>`
              : `<p class="v2-desc">Write read-only analytical SQL with optional <code>{{param}}</code> placeholders and click <strong>Run SQL</strong>.</p>`
          }
        </div>

        ${
          lab.history?.length
            ? `<details>
                <summary style="cursor:pointer;font-size:12px;font-weight:600;color:var(--ink-secondary)">Recent query history (${lab.history.length})</summary>
                <div class="table-wrap" style="margin-top:8px"><table>
                  <thead><tr><th>Time</th><th>Status</th><th>Rows</th><th>Duration</th><th>SQL</th></tr></thead>
                  <tbody>${lab.history.slice(0, 10).map((h) => `<tr><td>${esc(new Date(h.executedAt).toLocaleTimeString())}</td><td><span class="v2-pill ${h.status === "OK" ? "v2-pill-green" : "v2-pill-red"}">${esc(h.status)}</span></td><td>${h.rowCount}</td><td>${h.durationMs}ms</td><td><code>${esc(h.sql.slice(0, 80))}</code></td></tr>`).join("")}</tbody>
                </table></div>
              </details>`
            : ""
        }
      </section>
    </div>
  `;

  const editor = host.querySelector("#v2-sql-editor");
  const paramsEl = host.querySelector("#v2-sql-params");
  const resultEl = host.querySelector("#v2-sql-result");

  function syncParams() {
    const names = [...new Set([...editor.value.matchAll(/\{\{\s*([A-Za-z_][A-Za-z0-9_]{0,50})\s*\}\}/g)].map((m) => m[1]))];
    paramsEl.innerHTML = names
      .map((n) => `<label class="v2-field" style="width:180px">{{${esc(n)}}}<input data-sql-p="${esc(n)}" placeholder="Value" /></label>`)
      .join("");
  }
  editor.addEventListener("input", syncParams);
  syncParams();

  host.querySelectorAll("[data-insert-tbl]").forEach((btn) => {
    btn.addEventListener("click", () => {
      editor.value = `SELECT * FROM ${btn.dataset.insertTbl} LIMIT 25`;
      syncParams();
    });
  });

  host.querySelector("#v2-sql-saved")?.addEventListener("change", (e) => {
    const q = (lab.savedQueries || []).find((x) => x.id === e.target.value);
    if (q) {
      editor.value = q.sql;
      syncParams();
    }
  });

  const readParamPayload = () => {
    const parameters = [];
    const paramValues = {};
    paramsEl.querySelectorAll("[data-sql-p]").forEach((inp) => {
      parameters.push({ name: inp.dataset.sqlP, type: "STRING", defaultValue: inp.value });
      paramValues[inp.dataset.sqlP] = inp.value;
    });
    return { parameters, paramValues };
  };

  host.querySelector("#v2-sql-run")?.addEventListener("click", async () => {
    resultEl.innerHTML = `<p class="v2-desc">Executing query…</p>`;
    try {
      const { parameters, paramValues } = readParamPayload();
      const engine = host.querySelector("#v2-sql-engine")?.value || "auto";
      const res = await api("/api/forge/sql-lab/execute", {
        method: "POST",
        body: JSON.stringify({ sql: editor.value, parameters, paramValues, engine })
      });
      resultEl.innerHTML = `
        <div class="v2-between" style="margin-bottom:8px">
          <span class="v2-desc"><strong>${res.rowCount} rows</strong> in ${res.durationMs}ms · Engine: <strong>${esc(res.engine.toUpperCase())}</strong></span>
          ${res.cacheHit ? `<span class="v2-pill v2-pill-green">Cache Hit</span>` : ""}
        </div>
        <div class="table-wrap"><table>
          <thead><tr>${res.columns.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead>
          <tbody>${res.rows.slice(0, 100).map((r) => `<tr>${res.columns.map((c) => `<td>${esc(r[c] ?? "—")}</td>`).join("")}</tr>`).join("")}</tbody>
        </table></div>`;
    } catch (err) {
      resultEl.innerHTML = `<div class="v2-banner v2-banner-danger">${esc(err.message)}</div>`;
    }
  });

  host.querySelector("#v2-sql-save")?.addEventListener("click", async () => {
    const name = window.prompt("Saved query name:", "Analytical SQL Query");
    if (!name) return;
    try {
      const { parameters } = readParamPayload();
      await api("/api/forge/sql-lab/queries", {
        method: "POST",
        body: JSON.stringify({ name, sql: editor.value, parameters, published: false })
      });
      toast(`Saved query '${name}'.`);
      void mountCleanSqlLab(host);
    } catch (err) {
      toast(err.message, true);
    }
  });

  host.querySelector("#v2-sql-mat")?.addEventListener("click", async () => {
    const name = window.prompt("Materialized dataset name:", "Curated SQL View");
    if (!name) return;
    try {
      const { parameters, paramValues } = readParamPayload();
      const res = await api("/api/forge/sql-lab/materialize", {
        method: "POST",
        body: JSON.stringify({ datasetName: name, sql: editor.value, parameters, paramValues })
      });
      await loadCoreWorkspace();
      toast(`Materialized '${res.datasetName}' (${res.rowCount} rows) into Veridian Catalog.`);
    } catch (err) {
      toast(err.message, true);
    }
  });

  host.querySelector("#v2-sql-xlsx")?.addEventListener("click", async () => {
    try {
      const { parameters, paramValues } = readParamPayload();
      await downloadBinary("/api/forge/sql-lab/export.xlsx", { title: "SQL_Lab_Result", sql: editor.value, parameters, paramValues }, "veridian-sql-lab.xlsx");
      toast("Downloaded SQL result (.xlsx).");
    } catch (err) {
      toast(err.message, true);
    }
  });
}

