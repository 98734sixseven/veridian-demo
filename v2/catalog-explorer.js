// Veridian Studio v2 — Hierarchical Explorer-Style Data Catalog
import { api, BIZ_CLASS, esc, loadCoreWorkspace, toast, v2 } from "./core.js";

const CAT_FAV_KEY = "veridian.v2.catalogFavorites";
const CAT_REC_KEY = "veridian.v2.catalogRecents";

function loadSet(key) {
  try {
    return new Set(JSON.parse(localStorage.getItem(key) || "[]"));
  } catch {
    return new Set();
  }
}

function saveSet(key, set) {
  try {
    localStorage.setItem(key, JSON.stringify([...set]));
  } catch {}
}

function loadRecents() {
  try {
    return JSON.parse(localStorage.getItem(CAT_REC_KEY) || "{}");
  } catch {
    return {};
  }
}

function markViewed(id) {
  const m = loadRecents();
  m[id] = Date.now();
  try {
    localStorage.setItem(CAT_REC_KEY, JSON.stringify(m));
  } catch {}
}

function relTime(ts) {
  if (!ts) return "Recently updated";
  const ms = typeof ts === "number" ? ts : Date.parse(ts);
  if (!Number.isFinite(ms)) return "Recently updated";
  const sec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (sec < 60) return "Just now";
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} minute${min === 1 ? "" : "s"} ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} hour${hr === 1 ? "" : "s"} ago`;
  const day = Math.floor(hr / 24);
  return `${day} day${day === 1 ? "" : "s"} ago`;
}

const ICO = {
  catalog: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="5" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M10.5 7.2L7.5 15.8M13.5 7.2l3 8.6"/></svg>`,
  db: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9"><ellipse cx="12" cy="5" rx="7" ry="2.6"/><path d="M5 5v14c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6V5"/><path d="M5 12c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6"/></svg>`,
  schema: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>`,
  table: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="4" width="18" height="16" rx="2"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="9" y1="10" x2="9" y2="20"/></svg>`,
  measure: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M4 19h16M4 15l4-5 4 3 4-7 4 4"/></svg>`,
  volume: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`
};

export async function mountCatalogExplorer(canvas, navigate, onOpenSubRoute) {
  const [connRes, linRes, artRes] = await Promise.all([
    api("/api/forge/connectors").catch(() => ({ connectors: [] })),
    api("/api/forge/bi-catalog/lineage").catch(() => ({ nodes: [], edges: [] })),
    api("/api/minerva/multimodal/artifacts").catch(() => ({ artifacts: [] }))
  ]);

  const datasets = v2.datasets || [];
  const measures = v2.measures || [];
  const connectors = connRes.connectors || [];
  const lineage = linRes || { nodes: [], edges: [] };
  const volumeFiles = artRes.artifacts || [];

  // Group datasets into clean Explorer-style schemas under `workspace` and `connected`
  const workspaceTables = datasets.filter((d) => !d.connectorType || ["CSV_UPLOAD", "JSON_UPLOAD", "PARQUET", "MANUAL", "TABLE", "SQL_TRANSFORM"].includes(String(d.connectorType).toUpperCase()));
  const connectedTables = datasets.filter((d) => !workspaceTables.includes(d));

  const expanded = new Set(["org", "cat:workspace", "sch:default", "ext"]);
  let selectedNode = v2.selectedDatasetId ? `tbl:${v2.selectedDatasetId}` : "root";
  let tableTab = "columns"; // columns | sample | lineage | governance
  let rootPill = "suggested"; // suggested | favorites | recents
  let treeQuery = "";
  let listFilter = "";
  let createMenuOpen = false;
  let governMenuOpen = false;
  let previewCache = new Map();

  async function ensurePreview(datasetId) {
    if (previewCache.has(datasetId)) return previewCache.get(datasetId);
    const data = await api(`/api/forge/bi-catalog/datasets/${encodeURIComponent(datasetId)}/preview?limit=25`).catch(() => null);
    previewCache.set(datasetId, data);
    return data;
  }

  function allCatalogItems() {
    const rec = loadRecents();
    const favs = loadSet(CAT_FAV_KEY);
    return [
      ...datasets.map((d) => {
        const isConn = connectedTables.includes(d);
        const ns = isConn ? `connected.${(d.connectorType || "source").toLowerCase()}` : "workspace.default";
        const viewedTs = rec[d.id] || 0;
        return {
          key: `tbl:${d.id}`,
          id: d.id,
          name: d.name,
          namespace: ns,
          type: "Table",
          icon: ICO.table,
          reason: viewedTs
            ? `You viewed · ${relTime(viewedTs)}`
            : `${Number(d.rowCount || 0).toLocaleString()} rows · ${(d.schemaColumns || []).length} columns`,
          ts: Math.max(viewedTs, Date.parse(d.lastIngestedAt || d.updatedAt || 0) || 0),
          fav: favs.has(d.id),
          raw: d
        };
      }),
      ...measures.map((m) => ({
        key: `meas:${m.id}`,
        id: m.id,
        name: m.name,
        namespace: "workspace.measures",
        type: "Measure",
        icon: ICO.measure,
        reason: `Certified metric · v${m.version} (${m.operation || "METRIC"})`,
        ts: Date.parse(m.updatedAt || 0) || 0,
        fav: favs.has(m.id),
        raw: m
      })),
      ...volumeFiles.map((f) => ({
        key: `vol:${f.id}`,
        id: f.id,
        name: f.title || f.id,
        namespace: "workspace.volumes",
        type: "Volume File",
        icon: ICO.volume,
        reason: `${f.mimeType || "file"} · ${(Number(f.byteSize || 0) / 1024).toFixed(1)} KB`,
        ts: Date.parse(f.createdAt || 0) || 0,
        fav: favs.has(f.id),
        raw: f
      }))
    ];
  }

  function renderTreeBranch(nodeKey, label, icon, childrenHtml, depth = 0, count = null) {
    const isOpen = expanded.has(nodeKey);
    const isSel = selectedNode === nodeKey;
    return `
      <div class="cat-node">
        <div class="cat-row ${isSel ? "active" : ""}" data-cat-select="${esc(nodeKey)}" style="padding-left:${8 + depth * 16}px">
          <button type="button" class="cat-chev ${isOpen ? "open" : ""}" data-cat-toggle="${esc(nodeKey)}" aria-label="Toggle">▸</button>
          <span class="cat-ico">${icon}</span>
          <span class="cat-lbl">${esc(label)}</span>
          ${count !== null ? `<span class="cat-cnt">${count}</span>` : ""}
        </div>
        ${isOpen ? `<div class="cat-children">${childrenHtml}</div>` : ""}
      </div>
    `;
  }

  function renderLeaf(nodeKey, label, icon, depth = 0) {
    const isSel = selectedNode === nodeKey;
    return `<div class="cat-row cat-leaf ${isSel ? "active" : ""}" data-cat-select="${esc(nodeKey)}" style="padding-left:${26 + depth * 16}px">
      <span class="cat-ico">${icon}</span>
      <span class="cat-lbl">${esc(label)}</span>
    </div>`;
  }

  async function paint() {
    const tq = treeQuery.trim().toLowerCase();
    const matchT = (s) => !tq || String(s || "").toLowerCase().includes(tq);

    const wsTablesFiltered = workspaceTables.filter((d) => matchT(d.name));
    const connTablesFiltered = connectedTables.filter((d) => matchT(d.name));
    const measFiltered = measures.filter((m) => matchT(m.name));
    const volFiltered = volumeFiles.filter((v) => matchT(v.title));

    const defaultSchemaHtml = wsTablesFiltered.length
      ? wsTablesFiltered.map((d) => renderLeaf(`tbl:${d.id}`, d.name, ICO.table, 3)).join("")
      : `<div class="cat-empty-leaf">No tables</div>`;

    const measSchemaHtml = measFiltered.length
      ? measFiltered.map((m) => renderLeaf(`meas:${m.id}`, m.name, ICO.measure, 3)).join("")
      : `<div class="cat-empty-leaf">No measures</div>`;

    const volSchemaHtml = volFiltered.length
      ? volFiltered.map((f) => renderLeaf(`vol:${f.id}`, f.title || f.id, ICO.volume, 3)).join("")
      : `<div class="cat-empty-leaf">No files uploaded</div>`;

    const workspaceCatalogHtml =
      renderTreeBranch("sch:default", "default", ICO.schema, defaultSchemaHtml, 2, wsTablesFiltered.length) +
      renderTreeBranch("sch:measures", "measures", ICO.schema, measSchemaHtml, 2, measFiltered.length) +
      renderTreeBranch("sch:volumes", "volumes", ICO.schema, volSchemaHtml, 2, volFiltered.length);

    const connectedCatalogHtml = connTablesFiltered.length
      ? connTablesFiltered.map((d) => renderLeaf(`tbl:${d.id}`, d.name, ICO.table, 2)).join("")
      : `<div class="cat-empty-leaf">No connected tables</div>`;

    const treeHtml = `
      <div class="cat-group">
        <div class="cat-group-head" data-cat-toggle="org">
          <span class="cat-chev ${expanded.has("org") ? "open" : ""}">▸</span>
          <span>My organization</span>
        </div>
        ${
          expanded.has("org")
            ? renderTreeBranch("cat:workspace", "workspace", ICO.db, workspaceCatalogHtml, 1, datasets.length) +
              renderTreeBranch(
                "cat:system",
                "system",
                ICO.db,
                renderLeaf("sys:lineage", "lineage_graph", ICO.table, 2) +
                  renderLeaf("sys:connectors", `connectors (${connectors.length})`, ICO.table, 2),
                1
              )
            : ""
        }
      </div>

      <div class="cat-group">
        <div class="cat-group-head" data-cat-toggle="ext">
          <span class="cat-chev ${expanded.has("ext") ? "open" : ""}">▸</span>
          <span>External &amp; Connected</span>
        </div>
        ${
          expanded.has("ext")
            ? renderTreeBranch("cat:connected", "connected_sources", ICO.db, connectedCatalogHtml, 1, connTablesFiltered.length)
            : ""
        }
      </div>
    `;

    // Build Right Pane content based on selectedNode
    let rightHtml = "";
    const favs = loadSet(CAT_FAV_KEY);

    if (selectedNode.startsWith("tbl:")) {
      const dsId = selectedNode.slice(4);
      const ds = datasets.find((d) => d.id === dsId);
      if (ds) {
        const isFav = favs.has(ds.id);
        const cols = Array.isArray(ds.schemaColumns) ? ds.schemaColumns : [];
        const isConn = connectedTables.includes(ds);
        const ns = isConn ? `connected_sources` : `workspace.default`;
        const preview = tableTab === "sample" ? await ensurePreview(ds.id) : null;
        const relEdges = (lineage.edges || []).filter((e) => e.from?.includes(ds.id) || e.to?.includes(ds.id) || e.source?.includes(ds.id) || e.target?.includes(ds.id));

        rightHtml = `
          <div class="cat-right-head">
            <div>
              <div class="ws-breadcrumbs">
                <button type="button" class="db-link-btn" data-cat-select="root" style="font-size:12px">Catalog</button>
                <span class="ws-crumb-sep">/</span>
                <span>${esc(ns)}</span>
                <span class="ws-crumb-sep">/</span>
                <span>${esc(ds.name)}</span>
              </div>
              <div style="display:flex;align-items:center;gap:10px;margin-top:4px">
                <span class="dl-dash-ico" style="width:28px;height:28px">${ICO.table}</span>
                <h1 class="dl-title" style="font-size:20px">${esc(ds.name)}</h1>
                <button type="button" class="dl-act-btn ${isFav ? "starred" : ""}" id="cat-fav-cur" title="Favorite">${isFav ? "★" : "☆"}</button>
                <span class="dl-tag">${Number(ds.rowCount || 0).toLocaleString()} rows · ${cols.length} cols</span>
              </div>
            </div>
            <div class="dl-header-actions">
              <button type="button" class="dl-btn-secondary" id="cat-open-sql">Query in SQL Editor</button>
              <button type="button" class="dl-btn-primary" id="cat-open-dash">Create dashboard</button>
            </div>
          </div>

          <div class="hm-section-head" style="margin-top:8px">
            <div class="hm-tabs">
              ${[
                ["columns", `Columns (${cols.length})`],
                ["sample", "Sample Data"],
                ["lineage", "Lineage"],
                ["governance", "Permissions & Governance"]
              ]
                .map(([k, lbl]) => `<button type="button" class="hm-tab ${tableTab === k ? "active" : ""}" data-tbl-tab="${k}">${lbl}</button>`)
                .join("")}
            </div>
          </div>

          ${
            tableTab === "columns"
              ? `<div class="dl-table-wrap">
                  <table class="dl-table">
                    <thead><tr><th style="width:45%">Column Name</th><th style="width:25%">Type</th><th style="width:30%">Notes</th></tr></thead>
                    <tbody>${
                      cols.length
                        ? cols
                            .map((c) => {
                              const inferred = /date|time|at$/i.test(c) ? "TIMESTAMP / DATE" : /amount|price|revenue|cost|qty|count|score|total|rate|pct/i.test(c) ? "DOUBLE" : "STRING";
                              return `<tr>
                                <td><code>${esc(c)}</code></td>
                                <td class="dl-muted">${inferred}</td>
                                <td class="dl-muted">—</td>
                              </tr>`;
                            })
                            .join("")
                        : `<tr><td colspan="3" class="dl-muted" style="text-align:center;padding:24px">No schema columns available.</td></tr>`
                    }</tbody>
                  </table>
                </div>`
              : tableTab === "sample"
              ? `<div class="dl-table-wrap" style="overflow-x:auto">
                  ${
                    preview?.rows?.length
                      ? `<table class="dl-table">
                          <thead><tr>${(preview.columns || Object.keys(preview.rows[0] || {})).map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead>
                          <tbody>${preview.rows
                            .slice(0, 25)
                            .map(
                              (r) =>
                                `<tr>${(preview.columns || Object.keys(preview.rows[0] || {}))
                                  .map((c) => `<td class="dl-muted">${esc(r[c] ?? "")}</td>`)
                                  .join("")}</tr>`
                            )
                            .join("")}</tbody>
                        </table>`
                      : `<div style="padding:32px;text-align:center;color:#64748b">No sample rows available for this table.</div>`
                  }
                </div>`
              : tableTab === "lineage"
              ? `<div class="v2-card" style="padding:18px">
                  <h3 class="v2-h2">Data Lineage</h3>
                  <p class="v2-desc" style="margin-top:4px">Origin: <strong>${esc(ds.connectorType || "TABLE")}</strong> · ${relEdges.length} connected downstream/upstream edge(s).</p>
                  ${
                    relEdges.length
                      ? `<ul style="margin-top:10px;padding-left:18px;font-size:13px">${relEdges
                          .map((e) => `<li><code>${esc(e.from || e.source)}</code> → <code>${esc(e.to || e.target)}</code></li>`)
                          .join("")}</ul>`
                      : `<p class="v2-desc" style="margin-top:10px">Create measures or SQL transforms from this table to automatically populate lineage edges.</p>`
                  }
                </div>`
              : `<div class="v2-card" style="padding:18px;display:flex;flex-direction:column;gap:10px">
                  <h3 class="v2-h2">Governance &amp; Access Policy</h3>
                  <div class="v2-grid-2">
                    <div><div class="v2-eyebrow">Classification</div><div>${esc(BIZ_CLASS[ds.classification] || ds.classification || "Company Internal")}</div></div>
                    <div><div class="v2-eyebrow">Jurisdiction</div><div>${esc(ds.jurisdiction || "EU-ALL")}</div></div>
                  </div>
                  <div>
                    <button type="button" class="dl-btn-secondary" id="cat-open-policy">Manage Keys, Joins &amp; Row-Level Security →</button>
                  </div>
                </div>`
          }
        `;
      }
    }

    // Default Catalog Root / Schema Listing (matches the screenshot!)
    if (!rightHtml) {
      let items = allCatalogItems();
      let title = "Catalog";
      let isRoot = selectedNode === "root";

      if (selectedNode === "cat:workspace" || selectedNode === "sch:default") {
        title = selectedNode === "sch:default" ? "workspace.default" : "workspace";
        items = items.filter((it) => it.namespace.startsWith("workspace"));
        if (selectedNode === "sch:default") items = items.filter((it) => it.type === "Table");
      } else if (selectedNode === "sch:measures") {
        title = "workspace.measures";
        items = items.filter((it) => it.type === "Measure");
      } else if (selectedNode === "sch:volumes") {
        title = "workspace.volumes";
        items = items.filter((it) => it.type === "Volume File");
      } else if (selectedNode === "cat:connected") {
        title = "connected_sources";
        items = items.filter((it) => it.namespace.startsWith("connected."));
      }

      if (isRoot) {
        if (rootPill === "favorites") items = items.filter((it) => it.fav);
        else if (rootPill === "recents") items = [...items].sort((a, b) => (b.ts || 0) - (a.ts || 0));
      }

      const fq = listFilter.trim().toLowerCase();
      if (fq) {
        items = items.filter((it) => it.name.toLowerCase().includes(fq) || it.namespace.toLowerCase().includes(fq) || it.type.toLowerCase().includes(fq));
      }

      rightHtml = `
        <div class="cat-right-head">
          <div style="display:flex;align-items:center;gap:9px">
            <span style="color:#334155">${ICO.catalog}</span>
            <h1 class="dl-title" style="font-size:21px">${esc(title)}</h1>
          </div>
          <div class="dl-header-actions">
            <div class="dl-split-wrap">
              <button type="button" class="dl-btn-secondary" id="cat-govern-btn">Govern ▾</button>
              ${
                governMenuOpen
                  ? `<div class="dl-dropdown" role="menu">
                      <button type="button" id="cat-gov-policy">Keys, Joins &amp; Row-Level Security</button>
                      <button type="button" id="cat-gov-wb">Planning &amp; Overrides (Write-Back)</button>
                    </div>`
                  : ""
              }
            </div>
            <button type="button" class="dl-btn-secondary" id="cat-connect-btn">Connect</button>
            <div class="dl-split-wrap">
              <button type="button" class="dl-btn-primary" id="cat-create-btn">Create ▾</button>
              ${
                createMenuOpen
                  ? `<div class="dl-dropdown" role="menu">
                      <button type="button" id="cat-cr-tbl">Create or modify table (CSV)</button>
                      <button type="button" id="cat-cr-vol">Upload files to a volume</button>
                      <button type="button" id="cat-cr-src">Connect external source</button>
                      <button type="button" id="cat-cr-meas">Create certified measure</button>
                    </div>`
                  : ""
              }
            </div>
          </div>
        </div>

        <div class="cat-filter-bar">
          ${
            isRoot
              ? `<div style="display:flex;align-items:center;gap:8px">
                  <button type="button" class="dl-pill ${rootPill === "suggested" ? "active" : ""}" data-root-pill="suggested">Suggested</button>
                  <button type="button" class="dl-pill ${rootPill === "favorites" ? "active" : ""}" data-root-pill="favorites">☆ Favorites</button>
                  <button type="button" class="dl-pill ${rootPill === "recents" ? "active" : ""}" data-root-pill="recents">Recents</button>
                </div>`
              : `<button type="button" class="db-link-btn" data-cat-select="root" style="font-size:12.5px">← Back to Catalog</button>`
          }
          <div class="dl-search-wrap" style="width:240px;height:32px;margin-bottom:0;border-radius:6px">
            <svg class="dl-search-ico" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7.5"/><line x1="20" y1="20" x2="16.4" y2="16.4"/></svg>
            <input type="search" class="dl-search-input" id="cat-list-filter" value="${esc(listFilter)}" placeholder="Filter" autocomplete="off" />
          </div>
        </div>

        <div class="dl-table-wrap">
          <table class="dl-table">
            <thead>
              <tr>
                <th style="width:45%">Name</th>
                <th style="width:37%">${isRoot && rootPill === "suggested" ? "Reason for suggestion" : "Details"}</th>
                <th style="width:18%">Type</th>
              </tr>
            </thead>
            <tbody>
              ${
                items.length
                  ? items
                      .map(
                        (it) => `<tr class="dl-row" data-cat-open="${esc(it.key)}">
                          <td>
                            <div class="dl-name-cell">
                              <span class="dl-dash-ico" style="width:28px;height:28px">${it.icon}</span>
                              <div style="min-width:0">
                                <div class="cat-item-link">${esc(it.name)}</div>
                                <div class="cat-item-ns">${esc(it.namespace)}</div>
                              </div>
                            </div>
                          </td>
                          <td class="dl-muted">${esc(it.reason)}</td>
                          <td>
                            <div class="dl-tags-cell">
                              <span>${esc(it.type)}</span>
                              <button type="button" class="dl-act-btn ${it.fav ? "starred" : ""}" data-cat-fav="${esc(it.id)}" title="Favorite">${it.fav ? "★" : "☆"}</button>
                            </div>
                          </td>
                        </tr>`
                      )
                      .join("")
                  : `<tr><td colspan="3" style="text-align:center;padding:38px;color:#64748b">No items here yet. Click <strong>Create ▾</strong> or <strong>Connect</strong> to add tables and files.</td></tr>`
              }
            </tbody>
          </table>
        </div>
      `;
    }

    const savedSideW = Math.max(200, Math.min(540, Number(localStorage.getItem("veridian.v2.catalogSidebarWidth") || 276)));
    canvas.innerHTML = `<div class="cat-shell">
      <aside class="cat-sidebar" id="cat-sidebar-pane" style="width:${savedSideW}px" aria-label="Catalog explorer tree">
        <div class="cat-side-top">
          <strong style="font-size:14px;color:#0f172a">Catalog</strong>
          <div style="display:flex;align-items:center;gap:2px">
            <button type="button" class="db-icon-btn" id="cat-side-gov" title="Governance & Policy" style="padding:0 5px">⚙</button>
            <button type="button" class="db-icon-btn" id="cat-side-ref" title="Refresh catalog" style="padding:0 5px">↻</button>
            <button type="button" class="db-icon-btn" id="cat-side-add" title="Add data or table" style="padding:0 6px;font-size:16px">+</button>
          </div>
        </div>
        <div class="cat-side-root-btn ${selectedNode === "root" ? "active" : ""}" data-cat-select="root">
          ${ICO.catalog}
          <span>Catalog</span>
        </div>
        <div class="cat-side-search">
          <input type="search" id="cat-tree-search" value="${esc(treeQuery)}" placeholder="Type to search" autocomplete="off" />
        </div>
        <div class="cat-tree-scroll">${treeHtml}</div>
      </aside>
      <div class="cat-pane-splitter" id="cat-pane-splitter" title="Drag to resize Catalog sidebar"></div>

      <section class="cat-main">${rightHtml}</section>
    </div>`;

    bind();
  }

  function bind() {
    const sidePane = canvas.querySelector("#cat-sidebar-pane");
    const catSplit = canvas.querySelector("#cat-pane-splitter");
    if (sidePane && catSplit) {
      catSplit.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        const startX = e.clientX;
        const startW = sidePane.getBoundingClientRect().width;
        catSplit.classList.add("active");
        const onMove = (ev) => {
          const nextW = Math.max(200, Math.min(540, Math.round(startW + (ev.clientX - startX))));
          sidePane.style.width = `${nextW}px`;
        };
        const onUp = () => {
          catSplit.classList.remove("active");
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          localStorage.setItem("veridian.v2.catalogSidebarWidth", String(Math.round(sidePane.getBoundingClientRect().width)));
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
      });
    }

    canvas.querySelectorAll("[data-cat-toggle]").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        const k = el.dataset.catToggle;
        if (expanded.has(k)) expanded.delete(k);
        else expanded.add(k);
        void paint();
      });
    });

    canvas.querySelectorAll("[data-cat-select]").forEach((el) => {
      el.addEventListener("click", () => {
        const k = el.dataset.catSelect;
        if (k.startsWith("meas:")) {
          v2.selectedMeasureId = k.slice(5);
          v2.subRoute.explore = "measures";
          void navigate("explore");
          return;
        }
        if (k.startsWith("tbl:")) {
          markViewed(k.slice(4));
          v2.selectedDatasetId = k.slice(4);
        }
        selectedNode = k;
        tableTab = "columns";
        createMenuOpen = false;
        governMenuOpen = false;
        void paint();
      });
    });

    canvas.querySelectorAll("[data-cat-open]").forEach((row) => {
      row.addEventListener("click", (e) => {
        if (e.target.closest("[data-cat-fav]")) return;
        const k = row.dataset.catOpen;
        if (k.startsWith("meas:")) {
          v2.selectedMeasureId = k.slice(5);
          v2.subRoute.explore = "measures";
          void navigate("explore");
          return;
        }
        if (k.startsWith("tbl:")) {
          markViewed(k.slice(4));
          v2.selectedDatasetId = k.slice(4);
          selectedNode = k;
          tableTab = "columns";
          void paint();
        }
      });
    });

    canvas.querySelectorAll("[data-cat-fav]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const favs = loadSet(CAT_FAV_KEY);
        const id = btn.dataset.catFav;
        if (favs.has(id)) favs.delete(id);
        else favs.add(id);
        saveSet(CAT_FAV_KEY, favs);
        void paint();
      });
    });

    canvas.querySelector("#cat-fav-cur")?.addEventListener("click", () => {
      const id = selectedNode.slice(4);
      const favs = loadSet(CAT_FAV_KEY);
      if (favs.has(id)) favs.delete(id);
      else favs.add(id);
      saveSet(CAT_FAV_KEY, favs);
      void paint();
    });

    canvas.querySelectorAll("[data-root-pill]").forEach((btn) => {
      btn.addEventListener("click", () => {
        rootPill = btn.dataset.rootPill;
        void paint();
      });
    });

    canvas.querySelectorAll("[data-tbl-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        tableTab = btn.dataset.tblTab;
        void paint();
      });
    });

    const treeSearchEl = canvas.querySelector("#cat-tree-search");
    treeSearchEl?.addEventListener("input", () => {
      treeQuery = treeSearchEl.value;
      const pos = treeSearchEl.selectionStart;
      void paint().then(() => {
        const next = canvas.querySelector("#cat-tree-search");
        if (next) {
          next.focus();
          next.setSelectionRange(pos, pos);
        }
      });
    });

    const listFilterEl = canvas.querySelector("#cat-list-filter");
    listFilterEl?.addEventListener("input", () => {
      listFilter = listFilterEl.value;
      const pos = listFilterEl.selectionStart;
      void paint().then(() => {
        const next = canvas.querySelector("#cat-list-filter");
        if (next) {
          next.focus();
          next.setSelectionRange(pos, pos);
        }
      });
    });

    // Header actions
    canvas.querySelector("#cat-side-gov")?.addEventListener("click", () => onOpenSubRoute("policy"));
    canvas.querySelector("#cat-side-add")?.addEventListener("click", () => void navigate("sources"));
    canvas.querySelector("#cat-side-ref")?.addEventListener("click", async () => {
      await loadCoreWorkspace();
      previewCache.clear();
      toast("Catalog refreshed.");
      void mountCatalogExplorer(canvas, navigate, onOpenSubRoute);
    });
    canvas.querySelector("#cat-connect-btn")?.addEventListener("click", () => void navigate("sources"));
    canvas.querySelector("#cat-govern-btn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      governMenuOpen = !governMenuOpen;
      createMenuOpen = false;
      void paint();
    });
    canvas.querySelector("#cat-create-btn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      createMenuOpen = !createMenuOpen;
      governMenuOpen = false;
      void paint();
    });
    canvas.querySelector("#cat-gov-policy")?.addEventListener("click", () => onOpenSubRoute("policy"));
    canvas.querySelector("#cat-gov-wb")?.addEventListener("click", () => onOpenSubRoute("writeback"));
    canvas.querySelector("#cat-open-policy")?.addEventListener("click", () => onOpenSubRoute("policy"));
    canvas.querySelector("#cat-cr-tbl")?.addEventListener("click", () => void navigate("sources"));
    canvas.querySelector("#cat-cr-vol")?.addEventListener("click", () => void navigate("sources"));
    canvas.querySelector("#cat-cr-src")?.addEventListener("click", () => void navigate("sources"));
    canvas.querySelector("#cat-cr-meas")?.addEventListener("click", () => {
      v2.subRoute.explore = "measures";
      void navigate("explore");
    });
    canvas.querySelector("#cat-open-sql")?.addEventListener("click", () => {
      v2.subRoute.explore = "sql";
      void navigate("explore");
    });
    canvas.querySelector("#cat-open-dash")?.addEventListener("click", () => {
      v2.activeReportId = null;
      v2.createNewReportDraft = true;
      v2.reportStudioMode = true;
      void navigate("reports");
    });
  }

  await paint();
}
