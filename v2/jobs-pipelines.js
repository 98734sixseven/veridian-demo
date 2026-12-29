// Veridian Studio v2 — Unified Jobs & Pipelines Landing Page
import { api, demoRestrictionReason, esc, toast, v2 } from "./core.js";

const JP_FAV_KEY = "veridian.v2.favoriteJobsPipelines";

function loadFavs() {
  try {
    return new Set(JSON.parse(localStorage.getItem(JP_FAV_KEY) || "[]"));
  } catch {
    return new Set();
  }
}

function saveFavs(set) {
  try {
    localStorage.setItem(JP_FAV_KEY, JSON.stringify([...set]));
  } catch {}
}

const ICONS = {
  ingest: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 6h4v4H4zM16 14h4v4h-4zM8 8h4a2 2 0 0 1 2 2v4a2 2 0 0 0 2 2"/></svg>`,
  etl: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.5 6H14a2 2 0 0 1 2 2v7.5"/></svg>`,
  job: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="6" cy="6" r="2"/><circle cx="18" cy="6" r="2"/><circle cx="12" cy="18" r="2"/><path d="M8 6h8M7 7.8l4 8.4M17 7.8l-4 8.4"/></svg>`,
  user: `<svg viewBox="0 0 24 24" width="13.5" height="13.5" fill="none" stroke="#64748b" stroke-width="1.9"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`
};

export async function mountJobsAndPipelines(canvas, navigate, callbacks) {
  const { onOpenWorkflows, onOpenTransforms } = callbacks;
  const [jobsData, flowsData, tfData] = await Promise.all([
    api("/api/forge/jobs").catch(() => ({ scheduled: false, jobs: [], runs: [], targets: { datasets: [] } })),
    api("/api/forge/flows").catch(() => ({ workflows: [] })),
    api("/api/forge/transforms").catch(() => ({ transforms: [] }))
  ]);

  const jobs = jobsData.jobs || [];
  const runs = jobsData.runs || [];
  const workflows = flowsData.workflows || [];
  const transforms = tfData.transforms || [];
  const datasets = jobsData.targets?.datasets || v2.datasets || [];
  const notebooks = jobsData.targets?.notebooks || [];
  const restricted = demoRestrictionReason("job_run");
  const ownerName = v2.bootstrap?.activePersona?.name || "Workspace Owner";

  let activeTab = "list"; // list | runs
  let createOpen = true;
  let createMenuOpen = false;
  let showNewJobForm = false;
  let searchQ = "";
  let kindFilter = "all"; // all | jobs | pipelines
  let scopeFilter = "accessible"; // owned | accessible | favorites
  let runAsFilter = "";

  function buildUnifiedItems() {
    const favs = loadFavs();
    const runsByJob = new Map();
    for (const r of runs) {
      const list = runsByJob.get(r.jobId) || [];
      list.push(r);
      runsByJob.set(r.jobId, list);
    }

    return [
      ...jobs.map((j) => ({
        kind: "JOB",
        typeLabel: "Job",
        id: j.id,
        name: j.name || j.id,
        owner: j.owner || ownerName,
        trigger: j.cron || (j.intervalSec ? `Every ${j.intervalSec}s` : "Manual"),
        tags: j.tags || [],
        recentRuns: (runsByJob.get(j.id) || []).slice(0, 5),
        fav: favs.has(`JOB:${j.id}`),
        raw: j
      })),
      ...workflows.map((w) => ({
        kind: "PIPELINE",
        typeLabel: "ETL pipeline",
        id: w.id,
        name: w.name || w.id,
        owner: w.owner || ownerName,
        trigger: w.trigger || (w.active ? "Active" : "Manual"),
        tags: w.tags || [],
        recentRuns: [],
        fav: favs.has(`PIPELINE:${w.id}`),
        raw: w
      })),
      ...transforms.map((t) => ({
        kind: "TRANSFORM",
        typeLabel: "SQL pipeline",
        id: t.id,
        name: t.name || t.targetDatasetId || t.id,
        owner: t.owner || ownerName,
        trigger: "Materialize",
        tags: [],
        recentRuns: [],
        fav: favs.has(`TRANSFORM:${t.id}`),
        raw: t
      }))
    ];
  }

  function renderRunSparks(recentRuns) {
    const slots = [];
    for (let i = 0; i < 5; i++) {
      const r = recentRuns[i];
      if (!r) {
        slots.push(`<span class="jp-spark jp-spark-empty" title="No run">—</span>`);
      } else {
        const ok = r.status === "SUCCESS" || r.status === "SUCCEEDED" || r.status === "COMPLETED";
        const err = r.status === "ERROR" || r.status === "FAILED";
        slots.push(
          `<span class="jp-spark ${ok ? "jp-spark-ok" : err ? "jp-spark-err" : "jp-spark-run"}" title="${esc(`${r.status} · ${r.startedAt ? new Date(r.startedAt).toLocaleString() : ""}`)}"></span>`
        );
      }
    }
    return `<div class="jp-sparks">${slots.join("")}</div>`;
  }

  function paint() {
    const allItems = buildUnifiedItems();
    const q = searchQ.trim().toLowerCase();
    const filtered = allItems.filter((it) => {
      if (q && !it.name.toLowerCase().includes(q) && !String(it.id).toLowerCase().includes(q)) return false;
      if (kindFilter === "jobs" && it.kind !== "JOB") return false;
      if (kindFilter === "pipelines" && it.kind === "JOB") return false;
      if (scopeFilter === "favorites" && !it.fav) return false;
      if (runAsFilter && it.owner !== runAsFilter) return false;
      return true;
    });

    const owners = [...new Set(allItems.map((it) => it.owner).filter(Boolean))];

    canvas.innerHTML = `<div class="dl-page">
      <!-- Top Header -->
      <div class="dl-header" style="margin-bottom:8px">
        <h1 class="dl-title">Jobs &amp; Pipelines</h1>
        <div class="dl-header-actions">
          <div class="dl-split-wrap">
            <button type="button" class="dl-btn-primary" id="jp-create-btn">Create ▾</button>
            ${
              createMenuOpen
                ? `<div class="dl-dropdown" role="menu">
                    <button type="button" id="jp-m-job">Job</button>
                    <button type="button" id="jp-m-etl">ETL pipeline (Flow Studio)</button>
                    <button type="button" id="jp-m-ing">Ingestion pipeline</button>
                    <button type="button" id="jp-m-sql">SQL transform</button>
                  </div>`
                : ""
            }
          </div>
        </div>
      </div>

      <!-- Underline Tabs: Jobs & pipelines | Runs -->
      <div class="hm-section-head" style="margin-bottom:14px">
        <div class="hm-tabs">
          <button type="button" class="hm-tab ${activeTab === "list" ? "active" : ""}" data-jp-tab="list">Jobs &amp; pipelines</button>
          <button type="button" class="hm-tab ${activeTab === "runs" ? "active" : ""}" data-jp-tab="runs">Runs (${runs.length})</button>
        </div>
      </div>

      ${
        activeTab === "runs"
          ? `<div class="dl-table-wrap">
              <table class="dl-table">
                <thead>
                  <tr>
                    <th style="width:22%">Start time</th>
                    <th style="width:28%">Job / Pipeline</th>
                    <th style="width:14%">Status</th>
                    <th style="width:16%">Target</th>
                    <th style="width:20%">Details</th>
                  </tr>
                </thead>
                <tbody>
                  ${
                    runs.length
                      ? runs
                          .slice(0, 40)
                          .map((r) => {
                            const j = jobs.find((x) => x.id === r.jobId);
                            const ok = r.status === "SUCCESS" || r.status === "SUCCEEDED" || r.status === "COMPLETED";
                            return `<tr>
                              <td class="dl-muted">${r.startedAt ? esc(new Date(r.startedAt).toLocaleString()) : "—"}</td>
                              <td><strong>${esc(j?.name || r.jobName || r.jobId)}</strong></td>
                              <td><span class="v2-pill ${ok ? "v2-pill-green" : "v2-pill-red"}">${esc(r.status || "DONE")}</span></td>
                              <td class="dl-muted"><code>${esc(r.targetType || j?.targetType || "—")}</code></td>
                              <td class="dl-muted">${esc(r.message || r.summary || "Completed")}</td>
                            </tr>`;
                          })
                          .join("")
                      : `<tr><td colspan="5" style="text-align:center;padding:40px;color:#64748b">No runs recorded yet. Click ▶ on any job or pipeline to trigger a run.</td></tr>`
                  }
                </tbody>
              </table>
            </div>`
          : `<!-- Collapsible Create New 3-Card Row -->
            <div style="margin-bottom:14px">
              <button type="button" class="jp-collapse-btn" id="jp-toggle-create">
                <span class="cat-chev ${createOpen ? "open" : ""}">▸</span>
                <span>Create new</span>
              </button>
              ${
                createOpen
                  ? `<div class="jp-create-grid">
                      <button type="button" class="jp-create-card" id="jp-card-ingest">
                        <span class="dl-dash-ico" style="width:32px;height:32px">${ICONS.ingest}</span>
                        <div>
                          <div class="jp-card-title">Ingestion pipeline</div>
                          <div class="jp-card-desc">Ingest data from apps, databases and files</div>
                        </div>
                      </button>
                      <button type="button" class="jp-create-card" id="jp-card-etl">
                        <span class="dl-dash-ico" style="width:32px;height:32px">${ICONS.etl}</span>
                        <div>
                          <div class="jp-card-title">ETL pipeline</div>
                          <div class="jp-card-desc">Build ETL pipelines using SQL and Python</div>
                        </div>
                      </button>
                      <button type="button" class="jp-create-card" id="jp-card-job">
                        <span class="dl-dash-ico" style="width:32px;height:32px">${ICONS.job}</span>
                        <div>
                          <div class="jp-card-title">Job</div>
                          <div class="jp-card-desc">Orchestrate notebooks, pipelines, queries and more</div>
                        </div>
                      </button>
                    </div>`
                  : ""
              }
            </div>

            ${
              showNewJobForm
                ? `<section class="v2-card" style="margin-bottom:14px">
                    <div class="v2-between" style="margin-bottom:10px">
                      <strong class="v2-h2">Create Job</strong>
                      <button type="button" class="v2-btn v2-btn-ghost v2-btn-sm" id="jp-close-job-form">✕</button>
                    </div>
                    <form id="jp-job-form" class="v2-form-grid">
                      <label class="v2-field">Job name<input name="name" required placeholder="e.g. Daily Revenue Refresh" /></label>
                      <label class="v2-field">Target type
                        <select name="targetType">
                          <option value="DATASET">Dataset Sync</option>
                          <option value="NOTEBOOK">Notebook</option>
                          <option value="TRANSFORM">SQL Transform</option>
                        </select>
                      </label>
                      <label class="v2-field">Target asset
                        <select name="targetId">
                          ${datasets.map((d) => `<option value="${esc(d.id)}">Dataset: ${esc(d.name)}</option>`).join("")}
                          ${notebooks.map((n) => `<option value="${esc(n.id)}">Notebook: ${esc(n.title || n.name || n.id)}</option>`).join("")}
                          ${transforms.map((t) => `<option value="${esc(t.id)}">Transform: ${esc(t.name || t.id)}</option>`).join("")}
                        </select>
                      </label>
                      <label class="v2-field">Schedule (cron or blank for manual)<input name="cron" placeholder="0 6 * * *" /></label>
                      <div><button type="submit" class="dl-btn-primary" ${restricted ? "disabled" : ""}>Save Job</button></div>
                    </form>
                  </section>`
                : ""
            }

            <!-- Search + Segmented Filters Bar -->
            <div class="jp-filter-bar">
              <div class="dl-search-wrap" style="width:270px;height:32px;margin-bottom:0;border-radius:6px">
                <svg class="dl-search-ico" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7.5"/><line x1="20" y1="20" x2="16.4" y2="16.4"/></svg>
                <input type="search" class="dl-search-input" id="jp-search" value="${esc(searchQ)}" placeholder="Filter by name or ID substring" autocomplete="off" />
              </div>

              <div class="jp-seg-group" role="group" aria-label="Filter by type">
                <button type="button" class="jp-seg ${kindFilter === "all" ? "active" : ""}" data-jp-kind="all">All</button>
                <button type="button" class="jp-seg ${kindFilter === "jobs" ? "active" : ""}" data-jp-kind="jobs">Jobs</button>
                <button type="button" class="jp-seg ${kindFilter === "pipelines" ? "active" : ""}" data-jp-kind="pipelines">Pipelines</button>
              </div>

              <div class="jp-seg-group" role="group" aria-label="Filter by ownership">
                <button type="button" class="jp-seg ${scopeFilter === "owned" ? "active" : ""}" data-jp-scope="owned">Owned by me</button>
                <button type="button" class="jp-seg ${scopeFilter === "accessible" ? "active" : ""}" data-jp-scope="accessible">Accessible by me</button>
                <button type="button" class="jp-seg ${scopeFilter === "favorites" ? "active" : ""}" data-jp-scope="favorites">Favorites</button>
              </div>

              <label class="dl-pill dl-pill-select" style="border-radius:6px;height:32px">
                <select id="jp-runas" aria-label="Filter by Run as">
                  <option value="">Run as</option>
                  ${owners.map((o) => `<option value="${esc(o)}" ${runAsFilter === o ? "selected" : ""}>${esc(o)}</option>`).join("")}
                </select>
              </label>
            </div>

            <!-- Unified Jobs & Pipelines Table -->
            <div class="dl-table-wrap">
              <table class="dl-table">
                <thead>
                  <tr>
                    <th style="width:28%">Name</th>
                    <th style="width:15%">Type</th>
                    <th style="width:11%">Tags</th>
                    <th style="width:18%">Run as</th>
                    <th style="width:10%">Trigger</th>
                    <th style="width:10%">Runs</th>
                    <th style="width:8%"></th>
                  </tr>
                </thead>
                <tbody>
                  ${
                    filtered.length
                      ? filtered
                          .map(
                            (it) => `<tr class="dl-row" data-jp-open-kind="${esc(it.kind)}" data-jp-open-id="${esc(it.id)}">
                              <td><span class="cat-item-link">${esc(it.name)}</span></td>
                              <td>
                                <span style="display:inline-flex;align-items:center;gap:6px;color:#334155">
                                  <span style="color:#64748b;display:inline-flex">${it.kind === "JOB" ? ICONS.job : ICONS.etl}</span>
                                  <span>${esc(it.typeLabel)}</span>
                                </span>
                              </td>
                              <td class="dl-muted">${it.tags.length ? it.tags.map((t) => `<span class="dl-tag">${esc(t)}</span>`).join("") : ""}</td>
                              <td>
                                <div class="dl-owner-cell">
                                  ${ICONS.user}
                                  <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:160px">${esc(it.owner)}</span>
                                </div>
                              </td>
                              <td class="dl-muted">${esc(it.trigger)}</td>
                              <td>${renderRunSparks(it.recentRuns)}</td>
                              <td>
                                <div style="display:flex;align-items:center;justify-content:flex-end;gap:2px">
                                  <button type="button" class="dl-act-btn" data-jp-run-kind="${esc(it.kind)}" data-jp-run-id="${esc(it.id)}" title="Run now" ${restricted ? "disabled" : ""}>▶</button>
                                  <button type="button" class="dl-act-btn" data-jp-edit-kind="${esc(it.kind)}" data-jp-edit-id="${esc(it.id)}" title="Edit">✎</button>
                                  <button type="button" class="dl-act-btn ${it.fav ? "starred" : ""}" data-jp-fav="${esc(it.kind)}:${esc(it.id)}" title="Favorite">${it.fav ? "★" : "☆"}</button>
                                </div>
                              </td>
                            </tr>`
                          )
                          .join("")
                      : `<tr><td colspan="7" style="text-align:center;padding:40px;color:#64748b">No jobs or pipelines match your filters. Use <strong>Create new</strong> above to get started.</td></tr>`
                  }
                </tbody>
              </table>
            </div>`
      }
    </div>`;

    bind();
  }

  function bind() {
    canvas.querySelectorAll("[data-jp-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeTab = btn.dataset.jpTab;
        paint();
      });
    });

    canvas.querySelector("#jp-create-btn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      createMenuOpen = !createMenuOpen;
      paint();
    });
    canvas.querySelector("#jp-toggle-create")?.addEventListener("click", () => {
      createOpen = !createOpen;
      paint();
    });

    const openNewJob = () => {
      createMenuOpen = false;
      activeTab = "list";
      showNewJobForm = true;
      paint();
    };
    const openNewEtl = () => {
      createMenuOpen = false;
      v2.newWorkflow = true;
      onOpenWorkflows();
    };
    const openIngest = () => {
      createMenuOpen = false;
      void navigate("sources");
    };
    const openSqlTf = () => {
      createMenuOpen = false;
      onOpenTransforms();
    };

    canvas.querySelector("#jp-m-job")?.addEventListener("click", openNewJob);
    canvas.querySelector("#jp-card-job")?.addEventListener("click", openNewJob);
    canvas.querySelector("#jp-m-etl")?.addEventListener("click", openNewEtl);
    canvas.querySelector("#jp-card-etl")?.addEventListener("click", openNewEtl);
    canvas.querySelector("#jp-m-ing")?.addEventListener("click", openIngest);
    canvas.querySelector("#jp-card-ingest")?.addEventListener("click", openIngest);
    canvas.querySelector("#jp-m-sql")?.addEventListener("click", openSqlTf);
    canvas.querySelector("#jp-close-job-form")?.addEventListener("click", () => {
      showNewJobForm = false;
      paint();
    });

    canvas.querySelector("#jp-job-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target));
      try {
        await api("/api/forge/jobs", { method: "POST", body: JSON.stringify(fd) });
        toast(`Created job "${fd.name}".`);
        showNewJobForm = false;
        await mountJobsAndPipelines(canvas, navigate, callbacks);
      } catch (err) {
        toast(err.message, true);
      }
    });

    const searchEl = canvas.querySelector("#jp-search");
    searchEl?.addEventListener("input", () => {
      searchQ = searchEl.value;
      const pos = searchEl.selectionStart;
      paint();
      const next = canvas.querySelector("#jp-search");
      if (next) {
        next.focus();
        next.setSelectionRange(pos, pos);
      }
    });

    canvas.querySelectorAll("[data-jp-kind]").forEach((btn) => {
      btn.addEventListener("click", () => {
        kindFilter = btn.dataset.jpKind;
        paint();
      });
    });
    canvas.querySelectorAll("[data-jp-scope]").forEach((btn) => {
      btn.addEventListener("click", () => {
        scopeFilter = btn.dataset.jpScope;
        paint();
      });
    });
    canvas.querySelector("#jp-runas")?.addEventListener("change", (e) => {
      runAsFilter = e.target.value;
      paint();
    });

    canvas.querySelectorAll("[data-jp-fav]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const favs = loadFavs();
        const k = btn.dataset.jpFav;
        if (favs.has(k)) favs.delete(k);
        else favs.add(k);
        saveFavs(favs);
        paint();
      });
    });

    const openItem = (kind, id) => {
      if (kind === "PIPELINE") {
        v2.selectedWorkflowId = id;
        v2.newWorkflow = false;
        onOpenWorkflows();
      } else if (kind === "TRANSFORM") {
        onOpenTransforms();
      } else {
        activeTab = "runs";
        paint();
      }
    };

    canvas.querySelectorAll("[data-jp-open-id]").forEach((row) => {
      row.addEventListener("click", (e) => {
        if (e.target.closest("[data-jp-run-id],[data-jp-edit-id],[data-jp-fav]")) return;
        openItem(row.dataset.jpOpenKind, row.dataset.jpOpenId);
      });
    });

    canvas.querySelectorAll("[data-jp-edit-id]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        openItem(btn.dataset.jpEditKind, btn.dataset.jpEditId);
      });
    });

    canvas.querySelectorAll("[data-jp-run-id]").forEach((btn) => {
      btn.addEventListener("click", async (e) => {
        e.stopPropagation();
        const kind = btn.dataset.jpRunKind;
        const id = btn.dataset.jpRunId;
        try {
          if (kind === "JOB") {
            await api(`/api/forge/jobs/${encodeURIComponent(id)}/run`, { method: "POST", body: "{}" });
            toast("Job run started.");
            await mountJobsAndPipelines(canvas, navigate, callbacks);
          } else if (kind === "PIPELINE") {
            v2.selectedWorkflowId = id;
            onOpenWorkflows();
          } else if (kind === "TRANSFORM") {
            await api(`/api/forge/transforms/${encodeURIComponent(id)}/run`, { method: "POST", body: "{}" });
            toast("SQL transform executed.");
          }
        } catch (err) {
          toast(err.message, true);
        }
      });
    });
  }

  paint();
}
