import { api, esc, v2 } from "./core.js";

const labels = { document: "Document", image: "Image", video: "Video" };

function mediaUrl(value) {
  if (!value) return "";
  if (/^\/omnifinder-demo\/[a-z0-9-]+\.(jpg|mp4)$/.test(value)) return value;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}

export function evidenceCards(hits) {
  return `<div class="omni-results">${hits.map(hit => {
    const uri = mediaUrl(hit.uri);
    const start = hit.timestampSec ?? 0;
    const time = hit.modality === "video" ? `${start}s${hit.endSec ? " – " + hit.endSec + "s" : ""}` : "";
    const source = hit.modality === "video" && uri ? uri + "#t=" + start : uri;
    const preview = !uri ? "" : hit.modality === "video"
      ? `<video controls playsinline preload="metadata" src="${esc(source)}" data-start="${start}" data-end="${hit.endSec ?? ""}"></video>`
      : hit.modality === "image" ? `<img loading="lazy" src="${esc(uri)}" alt="${esc(hit.title)}" referrerpolicy="no-referrer">` : "";
    return `<article class="omni-card">
      ${preview}
      <div class="omni-body">
        <div class="v2-row"><span class="v2-pill">${labels[hit.modality] || "Source"}</span>
          <span class="v2-desc">${esc([hit.region, hit.date, time].filter(Boolean).join(" · "))}</span>
        </div>
        <h3>${esc(hit.title)}</h3>
        ${hit.snippet ? `<p>${esc(hit.snippet)}</p>` : ""}
        <div class="v2-row">
          ${source ? `<a href="${esc(source)}" target="_blank" rel="noopener noreferrer">Open source ↗</a>` : ""}
          ${hit.modality === "video" && uri ? '<button type="button" class="v2-btn v2-btn-sm" data-analyze>Analyze clip</button>' : ""}
        </div>
        ${hit.modality === "video" ? '<div class="omni-analysis" role="status"></div>' : ""}
      </div>
    </article>`;
  }).join("")}</div>`;
}

async function sampleFrames(video) {
  const player = document.createElement("video");
  player.muted = true;
  player.crossOrigin = "anonymous";
  const wait = event => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Could not read the clip.")), 8000);
    player.onerror = () => { clearTimeout(timer); reject(new Error("The video source does not allow frame access.")); };
    player["on" + event] = () => { clearTimeout(timer); resolve(); };
  });
  const ready = wait("loadeddata");
  player.src = video.src.split("#")[0];
  await ready;
  const start = Number(video.dataset.start);
  const end = Math.min(player.duration, Number(video.dataset.end) || start + 12);
  if (!(end > start)) throw new Error("This clip has no playable time range.");
  const canvas = document.createElement("canvas");
  canvas.width = 480;
  canvas.height = Math.round(canvas.width * player.videoHeight / player.videoWidth);
  const ctx = canvas.getContext("2d");
  const frames = [], timestamps = [];
  for (let i = 0; i < 8; i++) {
    const time = start + (end - start) * i / 8;
    if (player.currentTime !== time) {
      const seek = wait("seeked");
      player.currentTime = time;
      await seek;
    }
    ctx.drawImage(player, 0, 0, canvas.width, canvas.height);
    frames.push(canvas.toDataURL("image/jpeg", 0.72).split(",")[1]);
    timestamps.push(time);
  }
  return { frames, timestamps };
}

export function bindEvidence(host) {
  host.querySelectorAll("[data-analyze]").forEach(button => {
    button.onclick = async () => {
      const card = button.closest(".omni-card");
      const output = card.querySelector(".omni-analysis");
      button.disabled = true;
      output.textContent = "Reading frames and analyzing the clip…";
      try {
        const sample = await sampleFrames(card.querySelector("video"));
        const result = await api("/api/minerva/omnifinder/analyze", {
          method: "POST",
          body: JSON.stringify({ ...sample, prompt: "Describe only the visible changes across these frames. Distinguish camera movement from object movement. If this is a pan over a still image, say so. Do not infer events that are not visible." })
        });
        output.textContent = result.analysis;
      } catch (error) {
        output.textContent = error.message;
      } finally {
        button.disabled = false;
      }
    };
  });
}

/* ============================================================================
 * Universal Workspace Search Index (Tables, Columns, Connectors, Pipelines,
 * Workflows, Jobs, Transforms, Notebooks, Dashboards, Measures, Glossary, Entities)
 * ========================================================================== */
let cachedIndex = null;
let cachedAt = 0;

export async function loadUniversalSearchIndex(force = false) {
  if (!force && cachedIndex && Date.now() - cachedAt < 30_000) {
    return cachedIndex;
  }
  const [connRes, flowRes, jobRes, tfRes, nbRes, govRes, objRes, dbtRes] = await Promise.all([
    api("/api/forge/connectors").catch(() => ({ connectors: [] })),
    api("/api/forge/flows").catch(() => ({ workflows: [] })),
    api("/api/forge/jobs").catch(() => ({ jobs: [] })),
    api("/api/forge/code-transforms").catch(() => ({ transforms: [] })),
    api("/api/forge/notebooks").catch(() => ({ notebooks: [] })),
    api("/api/forge/bi-governance/overview").catch(() => ({ folders: [], glossary: [] })),
    api("/api/forge/objects").catch(() => ({ objects: [] })),
    api("/api/forge/interop/dbt/models").catch(() => ({ models: [] }))
  ]);

  cachedIndex = {
    connectors: connRes.connectors || [],
    workflows: flowRes.workflows || [],
    jobs: jobRes.jobs || [],
    transforms: tfRes.transforms || [],
    notebooks: nbRes.notebooks || [],
    folders: govRes.folders || [],
    glossary: govRes.glossary || [],
    objects: objRes.objects || [],
    dbtModels: dbtRes.models || []
  };
  cachedAt = Date.now();
  return cachedIndex;
}

export function buildUniversalEntries(idx, navigate) {
  const entries = [];

  // 1. Tables & Columns
  for (const d of v2.datasets || []) {
    const cols = Array.isArray(d.schemaColumns) ? d.schemaColumns : [];
    entries.push({
      category: "tables",
      kind: "Table",
      label: d.name,
      sub: `${d.id} · ${Number(d.rowCount || 0).toLocaleString()} rows · ${cols.length} cols · ${d.connectorType || "TABLE"}`,
      keywords: `${d.id} ${d.name} ${d.connectorType || ""} ${d.jurisdiction || ""} ${cols.join(" ")}`,
      run: () => {
        v2.selectedDatasetId = d.id;
        v2.subRoute.data = "catalog";
        navigate("data");
      }
    });
    for (const col of cols) {
      entries.push({
        category: "tables",
        kind: "Column",
        label: `${d.name}.${col}`,
        sub: `Column in table '${d.name}' (${d.id})`,
        keywords: `${col} ${d.name} ${d.id} column field schema`,
        run: () => {
          v2.selectedDatasetId = d.id;
          v2.subRoute.data = "catalog";
          navigate("data");
        }
      });
    }
  }

  // 2. Dashboards & Reports
  for (const r of v2.reports || []) {
    entries.push({
      category: "bi",
      kind: "Dashboard",
      label: r.name,
      sub: r.publishedRevision ? `Published r${r.publishedRevision}` : `Draft r${r.draftRevision || 1}`,
      keywords: `${r.id} ${r.name} ${r.description || ""} report dashboard`,
      run: () => {
        v2.activeReportId = r.id;
        v2.reportStudioMode = false;
        navigate("reports");
      }
    });
  }

  // 3. Business Measures
  for (const m of v2.measures || []) {
    entries.push({
      category: "bi",
      kind: "Measure",
      label: `${m.name} (v${m.version})`,
      sub: `${m.operation}(${m.field || "*"}) on ${m.datasetId}`,
      keywords: `${m.id} ${m.name} ${m.datasetId} ${m.operation} ${m.field || ""} ${m.formula || ""} measure kpi metric`,
      run: () => {
        v2.selectedMeasureId = m.id;
        v2.subRoute.explore = "measures";
        navigate("explore");
      }
    });
  }

  // 4. Connectors & Pipelines
  for (const c of idx?.connectors || []) {
    entries.push({
      category: "pipelines",
      kind: "Connector",
      label: c.name,
      sub: `${c.driver || "REMOTE"} → ${c.datasetId || c.targetDatasetId || "—"} (${c.status || "READY"})`,
      keywords: `${c.id} ${c.name} ${c.driver || ""} ${c.datasetId || ""} connector pipeline sync source`,
      run: () => {
        v2.subRoute.data = "add";
        navigate("data");
      }
    });
  }

  // 5. Visual Workflows (Flow Studio)
  for (const w of idx?.workflows || []) {
    entries.push({
      category: "pipelines",
      kind: "Workflow",
      label: w.name,
      sub: `${(w.nodes || []).length} steps · Status: ${w.lastRunStatus || "IDLE"}`,
      keywords: `${w.id} ${w.name} ${w.description || ""} flow studio workflow dag pipeline`,
      run: () => {
        v2.selectedWorkflowId = w.id;
        v2.subRoute.automate = "workflows";
        navigate("automate");
      }
    });
  }

  // 6. Scheduled Jobs
  for (const j of idx?.jobs || []) {
    entries.push({
      category: "pipelines",
      kind: "Job",
      label: j.name,
      sub: `Schedule: ${j.scheduleCron || "Manual"} · Last: ${j.lastStatus || "IDLE"}`,
      keywords: `${j.id} ${j.name} ${j.scheduleCron || ""} ${(j.tasks || []).map(t => t.name).join(" ")} job schedule cron reload`,
      run: () => {
        v2.subRoute.automate = "jobs";
        navigate("automate");
      }
    });
  }

  // 7. SQL Transforms
  for (const tr of idx?.transforms || []) {
    entries.push({
      category: "pipelines",
      kind: "SQL Transform",
      label: `${tr.name} (v${tr.version})`,
      sub: `Materializes → ${tr.outputDatasetId}`,
      keywords: `${tr.id} ${tr.name} ${tr.outputDatasetId} ${tr.code || ""} transform sql materialize lakehouse`,
      run: () => {
        v2.subRoute.automate = "transforms";
        navigate("automate");
      }
    });
  }

  // 8. Notebooks
  for (const nb of idx?.notebooks || []) {
    entries.push({
      category: "notebooks",
      kind: "Notebook",
      label: nb.title || nb.name || nb.id,
      sub: `${(nb.cells || []).length} cells · Updated by ${nb.updatedBy || "system"}`,
      keywords: `${nb.id} ${nb.title || ""} ${nb.description || ""} notebook duckdb python sql databricks`,
      run: () => {
        v2.selectedNotebookId = nb.id;
        v2.jupyterMode = "server";
        navigate("jupyter");
      }
    });
  }

  // 9. Business Glossary & dbt Models
  for (const g of idx?.glossary || []) {
    entries.push({
      category: "notebooks",
      kind: "Glossary",
      label: g.term,
      sub: g.definition || g.category || "Business term",
      keywords: `${g.term} ${g.definition || ""} ${g.category || ""} glossary definition`,
      run: () => {
        v2.subRoute.data = "policy";
        navigate("data");
      }
    });
  }

  for (const m of idx?.dbtModels || []) {
    entries.push({
      category: "pipelines",
      kind: "dbt Model",
      label: m.name,
      sub: `${m.resourceType} · ${m.schema || m.projectName || "dbt"} — ${m.description || ""}`,
      keywords: `${m.uniqueId} ${m.name} ${m.description || ""} ${(m.tags || []).join(" ")} dbt model`,
      run: () => {
        v2.subRoute.data = "catalog";
        navigate("data");
      }
    });
  }

  // 10. Ontology / Business Entities
  for (const o of (idx?.objects || []).slice(0, 150)) {
    entries.push({
      category: "entities",
      kind: "Entity",
      label: o.title,
      sub: `${o.objectTypeId} · ${o.jurisdiction} · ${o.classification}`,
      keywords: `${o.id} ${o.title} ${o.objectTypeId} ${o.jurisdiction} entity facility supplier`,
      run: () => {
        v2.subRoute.inbox = "ops";
        navigate("inbox");
      }
    });
  }

  return entries;
}

export async function renderOmniSearch(canvas, navigate) {
  const context = v2.omniSearch ?? {};
  const demo = v2.bootstrap?.sharedDemo;
  let activeCategory = context.category || "all";

  canvas.innerHTML = `<div class="v2-container">
    <section class="v2-card omni-search">
      <div class="v2-eyebrow">Universal Search</div>
      <h2 class="v2-h2">Search everything in Veridian</h2>
      <p class="v2-desc" style="margin-bottom:10px">Find tables, columns, dashboards, measures, connectors, pipelines, workflows, scheduled jobs, notebooks, glossary terms, entities, and documents in one place.</p>
      <form class="v2-row" id="omni-form">
        <input type="search" name="query" aria-label="Universal search" maxlength="500" placeholder="Search tables, columns, pipelines, jobs, dashboards, notebooks, or documents…" value="${esc(context.query || "")}">
        <select name="category" aria-label="Scope" style="width:auto;min-width:170px">
          <option value="all">Everything</option>
          <option value="tables">Tables &amp; Columns</option>
          <option value="pipelines">Connectors, Pipelines &amp; Jobs</option>
          <option value="bi">Dashboards &amp; Measures</option>
          <option value="notebooks">Notebooks &amp; Glossary</option>
          <option value="entities">Business Entities</option>
          <option value="media">Documents &amp; Media (OmniFinder)</option>
        </select>
        <button class="v2-btn v2-btn-primary" type="submit">Search</button>
      </form>
      <div class="v2-row" style="margin-top:8px;gap:6px;flex-wrap:wrap">
        <span class="v2-desc" style="font-size:11.5px">Quick try:</span>
        ${["orders", "revenue", "DACH", "workflow", "notebook", ...(demo ? ["returns", "warehouse"] : [])]
          .map(q => `<button class="v2-chip" type="button" data-example="${esc(q)}">${esc(q)}</button>`)
          .join("")}
      </div>
    </section>
    <div role="status" class="v2-desc" id="omni-status" style="margin:8px 2px"></div>
    <div id="omni-workspace-results"></div>
    <div id="omni-media-results" style="margin-top:14px"></div>
  </div>`;

  const form = canvas.querySelector("#omni-form");
  const status = canvas.querySelector("#omni-status");
  const wsResults = canvas.querySelector("#omni-workspace-results");
  const mediaResults = canvas.querySelector("#omni-media-results");
  const queryInput = form.elements.query;
  const catSelect = form.elements.category;
  catSelect.value = activeCategory;

  const idx = await loadUniversalSearchIndex();
  const allEntries = buildUniversalEntries(idx, navigate || (() => {}));

  let sequence = 0;

  const runSearch = async () => {
    const current = ++sequence;
    const rawQ = queryInput.value.trim();
    const q = rawQ.toLowerCase();
    activeCategory = catSelect.value || "all";
    v2.omniSearch = { ...context, query: rawQ, category: activeCategory };

    const includeWorkspace = activeCategory !== "media";
    const includeMedia = activeCategory === "all" || activeCategory === "media";

    let wsHits = [];
    if (includeWorkspace) {
      wsHits = allEntries
        .filter(item => {
          if (activeCategory !== "all" && item.category !== activeCategory) return false;
          if (!q) return item.kind !== "Column"; // browse top assets when query is empty
          return (
            item.label.toLowerCase().includes(q) ||
            item.kind.toLowerCase().includes(q) ||
            item.sub.toLowerCase().includes(q) ||
            item.keywords.toLowerCase().includes(q)
          );
        })
        .sort((a, b) => {
          if (!q) return 0;
          const al = a.label.toLowerCase();
          const bl = b.label.toLowerCase();
          const rank = (s) => (s === q ? 0 : s.startsWith(q) ? 1 : s.includes(q) ? 2 : 3);
          return rank(al) - rank(bl);
        })
        .slice(0, 40);

      wsResults.innerHTML = wsHits.length
        ? `<section class="v2-card">
            <div class="v2-between" style="margin-bottom:8px">
              <div class="v2-eyebrow" style="margin:0">Workspace Assets (${wsHits.length}${wsHits.length === 40 ? "+" : ""})</div>
            </div>
            <div style="display:flex;flex-direction:column;gap:4px">
              ${wsHits
                .map(
                  (item, i) => `<button type="button" class="v2-cmd-item" data-ws-hit="${i}" style="width:100%;justify-content:space-between;text-align:left">
                    <div style="min-width:0">
                      <div style="font-weight:600;color:var(--ink)">${esc(item.label)}</div>
                      <div class="v2-desc" style="font-size:11.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(item.sub)}</div>
                    </div>
                    <span class="v2-pill" style="flex-shrink:0">${esc(item.kind)}</span>
                  </button>`
                )
                .join("")}
            </div>
          </section>`
        : rawQ
        ? `<div class="v2-card v2-card-subtle"><p class="v2-desc">No matching workspace tables, columns, pipelines, jobs, or dashboards for "${esc(rawQ)}".</p></div>`
        : "";

      wsResults.querySelectorAll("[data-ws-hit]").forEach(btn => {
        btn.addEventListener("click", () => wsHits[Number(btn.dataset.wsHit)]?.run());
      });
    } else {
      wsResults.innerHTML = "";
    }

    if (includeMedia && rawQ) {
      status.textContent = `Found ${wsHits.length} workspace match(es) · Searching documents & media…`;
      try {
        const { hits } = await api("/api/minerva/omnifinder/search", {
          method: "POST",
          body: JSON.stringify({ query: rawQ })
        });
        if (current !== sequence || !form.isConnected) return;
        status.textContent = `${wsHits.length} workspace match(es) · ${hits.length} document/media match(es)`;
        mediaResults.innerHTML = hits.length
          ? `<div class="v2-eyebrow" style="margin-bottom:6px">Documents &amp; Media (${hits.length})</div>${evidenceCards(hits)}`
          : "";
        if (hits.length) bindEvidence(mediaResults);
      } catch {
        if (current === sequence) {
          status.textContent = `${wsHits.length} workspace match(es)`;
          mediaResults.innerHTML = "";
        }
      }
    } else {
      mediaResults.innerHTML = "";
      status.textContent = rawQ
        ? `${wsHits.length} workspace match(es)`
        : `Showing ${wsHits.length} workspace assets (type to search tables, columns, pipelines, jobs, notebooks, and documents)`;
    }
  };

  form.onsubmit = event => {
    event.preventDefault();
    void runSearch();
  };
  queryInput.addEventListener("input", () => void runSearch());
  catSelect.addEventListener("change", () => void runSearch());

  canvas.querySelectorAll("[data-example]").forEach(button => {
    button.onclick = () => {
      queryInput.value = button.dataset.example;
      catSelect.value = "all";
      void runSearch();
    };
  });

  void runSearch();
  queryInput.focus();
}
