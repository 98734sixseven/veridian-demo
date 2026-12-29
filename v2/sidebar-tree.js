// Veridian Studio v2 — Hierarchical Workspace Folder Tree & Full-Page Workspace Browser
import { api, esc, toast, v2 } from "./core.js";

const EXPANDED_KEY = "veridian.v2.treeExpanded";

let expandedSet = new Set(["sys:root", "sys:shared", "sys:analytics", "sys:de", "grp:reports", "grp:datasets", "grp:notebooks"]);
try {
  const saved = JSON.parse(localStorage.getItem(EXPANDED_KEY) || "null");
  if (Array.isArray(saved) && saved.length > 0) expandedSet = new Set(saved);
} catch {
  // use defaults
}

function saveExpanded() {
  try {
    localStorage.setItem(EXPANDED_KEY, JSON.stringify([...expandedSet]));
  } catch {
    // ignore storage quota
  }
}

let treeCache = { folders: [], assetMeta: [], workflows: [], notebooks: [], loaded: false };

export async function refreshWorkspaceTreeData() {
  const [gov, wfRes, nbRes] = await Promise.all([
    api("/api/forge/bi-governance/overview").catch(() => ({ folders: [], assetMeta: [] })),
    api("/api/forge/flows").catch(() => ({ workflows: [] })),
    api("/api/forge/notebooks?summary=1").catch(() => ({ notebooks: [] }))
  ]);
  treeCache = {
    folders: gov.folders || [],
    assetMeta: gov.assetMeta || [],
    workflows: wfRes.workflows || [],
    notebooks: nbRes.notebooks || [],
    loaded: true
  };
  return treeCache;
}

const ICONS = {
  workspace: `<svg viewBox="0 0 24 24" width="13.5" height="13.5" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M3 9l9-6 9 6v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>`,
  folder: `<svg viewBox="0 0 24 24" width="13.5" height="13.5" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>`,
  folderOpen: `<svg viewBox="0 0 24 24" width="13.5" height="13.5" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v1H3z"/><path d="M3 10h18l-1.5 9a2 2 0 0 1-2 1.7H6.5a2 2 0 0 1-2-1.7z"/></svg>`,
  REPORT: `<svg viewBox="0 0 24 24" width="12.5" height="12.5" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3v18h18"/><path d="M7 16v-5M12 16V8M17 16v-9"/></svg>`,
  DATASET: `<svg viewBox="0 0 24 24" width="12.5" height="12.5" fill="none" stroke="currentColor" stroke-width="2"><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.66 3.58 3 8 3s8-1.34 8-3V5"/></svg>`,
  MEASURE: `<svg viewBox="0 0 24 24" width="12.5" height="12.5" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19h16M4 15l4-5 4 3 4-7 4 4"/></svg>`,
  WORKFLOW: `<svg viewBox="0 0 24 24" width="12.5" height="12.5" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="6" height="5" rx="1"/><rect x="15" y="15" width="6" height="5" rx="1"/><path d="M9 6.5h4a2 2 0 0 1 2 2V15"/></svg>`,
  NOTEBOOK: `<svg viewBox="0 0 24 24" width="12.5" height="12.5" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4z"/><path d="M8 4v16"/></svg>`
};

function buildAllAssets() {
  const folderByKey = new Map();
  for (const m of treeCache.assetMeta) {
    if (m.folderId) folderByKey.set(`${m.assetType}:${m.assetId}`, m.folderId);
  }
  const items = [];
  for (const r of v2.reports || []) {
    items.push({ type: "REPORT", id: r.id, name: r.name, folderId: folderByKey.get(`REPORT:${r.id}`) || null });
  }
  for (const d of v2.datasets || []) {
    items.push({ type: "DATASET", id: d.id, name: d.name, folderId: folderByKey.get(`DATASET:${d.id}`) || null });
  }
  for (const m of v2.measures || []) {
    items.push({ type: "MEASURE", id: m.id, name: m.name, folderId: folderByKey.get(`MEASURE:${m.id}`) || null });
  }
  for (const w of treeCache.workflows || []) {
    items.push({ type: "WORKFLOW", id: w.id, name: w.name, folderId: folderByKey.get(`WORKFLOW:${w.id}`) || null });
  }
  let hasDemoNb = false;
  for (const n of treeCache.notebooks || []) {
    if (n.id === "demo-jupyterlab-notebook") hasDemoNb = true;
    items.push({ type: "NOTEBOOK", id: n.id, name: n.title || n.name || n.id, folderId: folderByKey.get(`NOTEBOOK:${n.id}`) || null });
  }
  if (!hasDemoNb) {
    items.push({
      type: "NOTEBOOK",
      id: "demo-jupyterlab-notebook",
      name: "Veridian_Enterprise_Analytics.ipynb",
      folderId: folderByKey.get("NOTEBOOK:demo-jupyterlab-notebook") || null
    });
  }
  return items;
}

function isAssetActive(item) {
  if (item.type === "REPORT" && v2.route === "reports" && v2.activeReportId === item.id) return true;
  if (item.type === "DATASET" && v2.route === "data" && v2.subRoute.data === "catalog" && v2.selectedDatasetId === item.id) return true;
  if (item.type === "MEASURE" && v2.route === "explore" && v2.subRoute.explore === "measures" && v2.selectedMeasureId === item.id) return true;
  if (item.type === "WORKFLOW" && v2.route === "automate" && v2.subRoute.automate === "workflows" && v2.selectedWorkflowId === item.id) return true;
  if (item.type === "NOTEBOOK" && ((v2.route === "jupyter" && (v2.jupyterTab || "server") === "server") || (v2.route === "explore" && v2.subRoute.explore === "shared")) && v2.selectedNotebookId === item.id) return true;
  return false;
}

export async function renderWorkspaceTree(navigate, forceReload = false, targetHost = null) {
  const host = targetHost || document.getElementById("v2-workspace-tree") || document.getElementById("v2-workspace-tab-tree");
  if (!host) return;
  if (forceReload || !treeCache.loaded) {
    await refreshWorkspaceTreeData();
  }

  const folders = treeCache.folders || [];
  const validFolderIds = new Set(folders.map((f) => f.id));
  const allAssets = buildAllAssets();

  const assetsByFolder = new Map();
  const rootAssets = [];
  for (const item of allAssets) {
    if (item.folderId && validFolderIds.has(item.folderId)) {
      const list = assetsByFolder.get(item.folderId) || [];
      list.push(item);
      assetsByFolder.set(item.folderId, list);
    } else {
      rootAssets.push(item);
    }
  }

  const childrenByParent = new Map();
  for (const f of folders) {
    const pid = f.parentId && validFolderIds.has(f.parentId) ? f.parentId : "__root__";
    const list = childrenByParent.get(pid) || [];
    list.push(f);
    childrenByParent.set(pid, list);
  }

  const renderAssetRow = (item, pathPrefix) => `
    <button
      type="button"
      class="v2-tree-leaf ${isAssetActive(item) ? "active" : ""}"
      draggable="true"
      data-tree-asset="${esc(item.type)}:${esc(item.id)}"
      data-asset-type="${esc(item.type)}"
      data-asset-id="${esc(item.id)}"
      title="${esc(`${pathPrefix}/${item.name}`)} — drag onto any custom folder to move"
    >
      <span class="v2-tree-icon v2-tree-icon-${esc(item.type.toLowerCase())}">${ICONS[item.type] || ICONS.REPORT}</span>
      <span class="v2-tree-label">${esc(item.name)}</span>
    </button>
  `;

  const renderCustomFolder = (folder, pathPrefix) => {
    const key = `fld:${folder.id}`;
    const open = expandedSet.has(key);
    const subFolders = childrenByParent.get(folder.id) || [];
    const items = assetsByFolder.get(folder.id) || [];
    const count = subFolders.length + items.length;
    const fullPath = `${pathPrefix}/${folder.name}`;
    return `
      <div class="v2-tree-folder" data-drop-folder="${esc(folder.id)}">
        <div class="v2-tree-row" data-toggle-node="${esc(key)}" title="${esc(fullPath)}">
          <span class="v2-tree-chev ${open ? "open" : ""}">▸</span>
          <span class="v2-tree-icon v2-tree-icon-folder">${open ? ICONS.folderOpen : ICONS.folder}</span>
          <span class="v2-tree-label">${esc(folder.name)}</span>
          <span class="v2-tree-count">${count}</span>
          <span class="v2-tree-actions">
            <button type="button" class="v2-tree-mini" data-new-subfolder="${esc(folder.id)}" title="New subfolder inside ${esc(folder.name)}">+</button>
            <button type="button" class="v2-tree-mini v2-tree-mini-del" data-del-folder="${esc(folder.id)}" data-del-name="${esc(folder.name)}" title="Delete folder">×</button>
          </span>
        </div>
        ${
          open
            ? `<div class="v2-tree-branch">
                ${subFolders.map((sf) => renderCustomFolder(sf, fullPath)).join("")}
                ${items.map((it) => renderAssetRow(it, fullPath)).join("")}
                ${count === 0 ? `<div class="v2-tree-empty">Drop items here or click +</div>` : ""}
              </div>`
            : ""
        }
      </div>
    `;
  };

  const renderSystemBranch = (key, title, pathPrefix, count, childrenHtml, iconHtml = null, dropTarget = null) => {
    const open = expandedSet.has(key);
    return `
      <div class="v2-tree-folder" ${dropTarget ? `data-drop-folder="${esc(dropTarget)}"` : ""}>
        <div class="v2-tree-row" data-toggle-node="${esc(key)}" title="${esc(pathPrefix)}">
          <span class="v2-tree-chev ${open ? "open" : ""}">▸</span>
          <span class="v2-tree-icon v2-tree-icon-folder">${iconHtml || (open ? ICONS.folderOpen : ICONS.folder)}</span>
          <span class="v2-tree-label">${esc(title)}</span>
          <span class="v2-tree-count">${count}</span>
        </div>
        ${open ? `<div class="v2-tree-branch">${childrenHtml}</div>` : ""}
      </div>
    `;
  };

  const rootFolders = childrenByParent.get("__root__") || [];
  const rootReports = rootAssets.filter((a) => a.type === "REPORT");
  const rootDatasets = rootAssets.filter((a) => a.type === "DATASET");
  const rootMeasures = rootAssets.filter((a) => a.type === "MEASURE");
  const rootWorkflows = rootAssets.filter((a) => a.type === "WORKFLOW");
  const rootNotebooks = rootAssets.filter((a) => a.type === "NOTEBOOK");

  const analyticsChildren =
    renderSystemBranch(
      "grp:reports",
      "Dashboards & Reports",
      "/Workspace/Shared/Analytics/Dashboards",
      rootReports.length,
      rootReports.length ? rootReports.map((it) => renderAssetRow(it, "/Workspace/Shared/Analytics/Dashboards")).join("") : `<div class="v2-tree-empty">No dashboards</div>`,
      null,
      "__root__"
    ) +
    renderSystemBranch(
      "grp:measures",
      "Business Measures",
      "/Workspace/Shared/Analytics/Measures",
      rootMeasures.length,
      rootMeasures.length ? rootMeasures.map((it) => renderAssetRow(it, "/Workspace/Shared/Analytics/Measures")).join("") : `<div class="v2-tree-empty">No measures</div>`,
      null,
      "__root__"
    );

  const dataEngChildren =
    renderSystemBranch(
      "grp:datasets",
      "Lakehouse Tables",
      "/Workspace/Shared/Data Engineering/Tables",
      rootDatasets.length,
      rootDatasets.length ? rootDatasets.map((it) => renderAssetRow(it, "/Workspace/Shared/Data Engineering/Tables")).join("") : `<div class="v2-tree-empty">No tables</div>`,
      null,
      "__root__"
    ) +
    renderSystemBranch(
      "grp:notebooks",
      "Notebooks",
      "/Workspace/Shared/Data Engineering/Notebooks",
      rootNotebooks.length,
      rootNotebooks.length ? rootNotebooks.map((it) => renderAssetRow(it, "/Workspace/Shared/Data Engineering/Notebooks")).join("") : `<div class="v2-tree-empty">No notebooks</div>`,
      null,
      "__root__"
    ) +
    renderSystemBranch(
      "grp:workflows",
      "Workflows & Pipelines",
      "/Workspace/Shared/Data Engineering/Workflows",
      rootWorkflows.length,
      rootWorkflows.length ? rootWorkflows.map((it) => renderAssetRow(it, "/Workspace/Shared/Data Engineering/Workflows")).join("") : `<div class="v2-tree-empty">No workflows</div>`,
      null,
      "__root__"
    );

  const sharedBranch = renderSystemBranch(
    "sys:shared",
    "Shared",
    "/Workspace/Shared",
    rootAssets.length,
    renderSystemBranch("sys:analytics", "Analytics", "/Workspace/Shared/Analytics", rootReports.length + rootMeasures.length, analyticsChildren) +
      renderSystemBranch("sys:de", "Data Engineering", "/Workspace/Shared/Data Engineering", rootDatasets.length + rootNotebooks.length + rootWorkflows.length, dataEngChildren)
  );

  const customBranch = renderSystemBranch(
    "sys:folders",
    "My Folders",
    "/Workspace/Users",
    rootFolders.length,
    rootFolders.length
      ? rootFolders.map((f) => renderCustomFolder(f, "/Workspace/Users")).join("")
      : `<div class="v2-tree-empty">Click + Folder to organize</div>`
  );

  const workspaceRoot = renderSystemBranch(
    "sys:root",
    "/Workspace",
    "/Workspace",
    allAssets.length,
    sharedBranch + customBranch,
    ICONS.workspace
  );

  host.innerHTML = `
    <div class="v2-tree-header">
      <span class="v2-nav-section" style="padding:0">Workspace Tree</span>
      <button type="button" class="v2-tree-add-btn" id="v2-tree-new-folder" title="Create a new folder under /Workspace/Users">+ Folder</button>
    </div>
    <div class="v2-tree-list">${workspaceRoot}</div>
  `;

  // Bind expand/collapse
  host.querySelectorAll("[data-toggle-node]").forEach((row) => {
    row.addEventListener("click", (e) => {
      if (e.target.closest(".v2-tree-actions")) return;
      const key = row.dataset.toggleNode;
      if (expandedSet.has(key)) expandedSet.delete(key);
      else expandedSet.add(key);
      saveExpanded();
      void renderWorkspaceTree(navigate, false);
    });
  });

  // Create root folder or subfolder
  const createFolderPrompt = async (parentId) => {
    const name = prompt(parentId ? "New subfolder name:" : "New folder name (under /Workspace/Users):");
    if (!name || !name.trim()) return;
    try {
      const created = await api("/api/forge/bi-governance/folders", {
        method: "POST",
        body: JSON.stringify({ name: name.trim(), parentId: parentId || null, description: "" })
      });
      expandedSet.add("sys:root");
      expandedSet.add("sys:folders");
      if (parentId) expandedSet.add(`fld:${parentId}`);
      if (created?.id) expandedSet.add(`fld:${created.id}`);
      saveExpanded();
      toast(`Created folder "${name.trim()}"`);
      await renderWorkspaceTree(navigate, true);
    } catch (err) {
      toast(err.message || "Could not create folder", true);
    }
  };

  host.querySelector("#v2-tree-new-folder")?.addEventListener("click", () => void createFolderPrompt(null));
  host.querySelectorAll("[data-new-subfolder]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      void createFolderPrompt(btn.dataset.newSubfolder);
    });
  });

  // Delete folder
  host.querySelectorAll("[data-del-folder]").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const id = btn.dataset.delFolder;
      const name = btn.dataset.delName || "folder";
      if (!confirm(`Delete folder "${name}"? Items inside will move back to /Workspace/Shared.`)) return;
      try {
        await api(`/api/forge/bi-governance/folders/${encodeURIComponent(id)}`, { method: "DELETE" });
        toast(`Deleted folder "${name}"`);
        await renderWorkspaceTree(navigate, true);
      } catch (err) {
        toast(err.message || "Could not delete folder", true);
      }
    });
  });

  // Navigate when clicking any asset in the tree
  host.querySelectorAll("[data-tree-asset]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const type = btn.dataset.assetType;
      const id = btn.dataset.assetId;
      if (type === "REPORT") {
        v2.activeReportId = id;
        v2.reportStudioMode = false;
        await navigate("reports");
      } else if (type === "DATASET") {
        v2.selectedDatasetId = id;
        v2.subRoute.data = "catalog";
        await navigate("data");
      } else if (type === "MEASURE") {
        v2.selectedMeasureId = id;
        v2.subRoute.explore = "measures";
        await navigate("explore");
      } else if (type === "WORKFLOW") {
        v2.selectedWorkflowId = id;
        v2.subRoute.automate = "workflows";
        await navigate("automate");
      } else if (type === "NOTEBOOK") {
        if (id === "demo-jupyterlab-notebook") {
          v2.selectedNotebookId = "";
          v2.jupyterTab = "lab";
        } else {
          v2.selectedNotebookId = id;
          v2.jupyterTab = "server";
        }
        await navigate("jupyter");
      }
      void renderWorkspaceTree(navigate, false);
    });

    btn.addEventListener("dragstart", (e) => {
      e.dataTransfer?.setData("application/x-veridian-asset", JSON.stringify({ type: btn.dataset.assetType, id: btn.dataset.assetId }));
      btn.classList.add("dragging");
    });
    btn.addEventListener("dragend", () => btn.classList.remove("dragging"));
  });

  // Drop target on folders (and root groups to unfile)
  host.querySelectorAll("[data-drop-folder]").forEach((zone) => {
    zone.addEventListener("dragover", (e) => {
      e.preventDefault();
      zone.classList.add("drag-over");
    });
    zone.addEventListener("dragleave", () => zone.classList.remove("drag-over"));
    zone.addEventListener("drop", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      zone.classList.remove("drag-over");
      const raw = e.dataTransfer?.getData("application/x-veridian-asset");
      if (!raw) return;
      try {
        const { type, id } = JSON.parse(raw);
        const targetFolder = zone.dataset.dropFolder === "__root__" ? null : zone.dataset.dropFolder;
        await api(`/api/forge/bi-governance/assets/${encodeURIComponent(type)}/${encodeURIComponent(id)}/meta`, {
          method: "PUT",
          body: JSON.stringify({ folderId: targetFolder })
        });
        if (targetFolder) {
          expandedSet.add("sys:root");
          expandedSet.add("sys:folders");
          expandedSet.add(`fld:${targetFolder}`);
          saveExpanded();
        }
        toast(targetFolder ? "Moved item into folder." : "Moved item back to /Workspace/Shared.");
        await renderWorkspaceTree(navigate, true);
      } catch (err) {
        toast(err.message || "Could not move item", true);
      }
    });
  });
}


const WS_WIDTH_KEY = "veridian.v2.workspaceSidebarWidth";
const WS_FAV_KEY = "veridian.v2.favoriteDashboards";

function loadWsFavs() {
  try {
    return new Set(JSON.parse(localStorage.getItem(WS_FAV_KEY) || "[]"));
  } catch {
    return new Set();
  }
}

function fmtDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

const WS_ICONS = {
  home: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1z"/></svg>`,
  users: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
  folderBlue: `<svg viewBox="0 0 24 24" width="15" height="15" fill="#2272b4" stroke="#2272b4" stroke-width="1.2"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>`,
  folderGray: `<svg viewBox="0 0 24 24" width="15" height="15" fill="#94a3b8" stroke="#94a3b8" stroke-width="1.2"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>`,
  shared: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="4" y="3" width="16" height="18" rx="2"/><line x1="8" y1="8" x2="16" y2="8"/><line x1="8" y1="12" x2="16" y2="12"/><line x1="8" y1="16" x2="12" y2="16"/></svg>`,
  star: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
  trash: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>`,
  dashboard: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#475569" stroke-width="1.8"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="12" y1="3" x2="12" y2="21"/></svg>`,
  job: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#475569" stroke-width="1.8"><circle cx="6" cy="6" r="2"/><circle cx="18" cy="6" r="2"/><circle cx="12" cy="18" r="2"/><path d="M8 6h8M7 7.8l4 8.4M17 7.8l-4 8.4"/></svg>`,
  pipeline: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#475569" stroke-width="1.8"><circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.5 6H14a2 2 0 0 1 2 2v7.5"/></svg>`,
  notebook: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#475569" stroke-width="1.8"><path d="M4 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4z"/><path d="M8 4v16"/></svg>`,
  table: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#475569" stroke-width="1.8"><rect x="3" y="4" width="18" height="16" rx="2"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="9" y1="10" x2="9" y2="20"/></svg>`,
  measure: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#475569" stroke-width="1.8"><path d="M4 19h16M4 15l4-5 4 3 4-7 4 4"/></svg>`
};

export async function renderWorkspaceView(canvas, navigate, forceReload = false) {
  const [_, jobsRes] = await Promise.all([
    forceReload || !treeCache.loaded ? refreshWorkspaceTreeData() : Promise.resolve(treeCache),
    api("/api/forge/jobs").catch(() => ({ jobs: [] }))
  ]);

  const jobs = jobsRes.jobs || [];
  const ownerName = v2.bootstrap?.activePersona?.name || "Workspace Owner";
  const wsExpanded = new Set(["ws:root", "ws:users", "ws:user-home", "ws:shared", "grp:notebooks", "grp:reports"]);

  let selectedNode = v2.workspaceSelectedNode || "ws:home";
  let searchQ = "";
  let typeFilter = "";
  let ownerFilter = "";
  let modifiedFilter = ""; // "" | "7d" | "30d"
  let createMenuOpen = false;

  function buildFullItems() {
    const folderByKey = new Map();
    for (const m of treeCache.assetMeta || []) {
      if (m.folderId) folderByKey.set(`${m.assetType}:${m.assetId}`, m.folderId);
    }
    const items = [];
    for (const r of v2.reports || []) {
      items.push({
        type: "REPORT",
        typeLabel: "Dashboard",
        icon: WS_ICONS.dashboard,
        id: r.id,
        name: r.name,
        owner: r.owner || ownerName,
        createdAt: r.savedAt,
        updatedAt: r.savedAt,
        folderId: folderByKey.get(`REPORT:${r.id}`) || null,
        isDraft: r.publishedRevision == null
      });
    }
    let hasDemoNb = false;
    for (const n of treeCache.notebooks || []) {
      if (n.id === "demo-jupyterlab-notebook") hasDemoNb = true;
      items.push({
        type: "NOTEBOOK",
        typeLabel: "Notebook",
        icon: WS_ICONS.notebook,
        id: n.id,
        name: n.title || n.name || n.id,
        owner: ownerName,
        createdAt: n.updatedAt,
        updatedAt: n.updatedAt,
        folderId: folderByKey.get(`NOTEBOOK:${n.id}`) || null
      });
    }
    if (!hasDemoNb) {
      items.push({
        type: "NOTEBOOK",
        typeLabel: "Notebook",
        icon: WS_ICONS.notebook,
        id: "demo-jupyterlab-notebook",
        name: "Veridian_Enterprise_Analytics.ipynb",
        owner: ownerName,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        folderId: folderByKey.get("NOTEBOOK:demo-jupyterlab-notebook") || null
      });
    }
    for (const j of jobs) {
      items.push({
        type: "JOB",
        typeLabel: "Job",
        icon: WS_ICONS.job,
        id: j.id,
        name: j.name || j.id,
        owner: j.owner || ownerName,
        createdAt: j.createdAt || j.updatedAt,
        updatedAt: j.updatedAt || j.createdAt,
        folderId: null
      });
    }
    for (const w of treeCache.workflows || []) {
      items.push({
        type: "WORKFLOW",
        typeLabel: "Pipeline",
        icon: WS_ICONS.pipeline,
        id: w.id,
        name: w.name,
        owner: w.owner || ownerName,
        createdAt: w.createdAt || w.updatedAt,
        updatedAt: w.updatedAt || w.createdAt,
        folderId: folderByKey.get(`WORKFLOW:${w.id}`) || null
      });
    }
    for (const d of v2.datasets || []) {
      items.push({
        type: "DATASET",
        typeLabel: "Table",
        icon: WS_ICONS.table,
        id: d.id,
        name: d.name,
        owner: ownerName,
        createdAt: d.lastIngestedAt,
        updatedAt: d.lastIngestedAt,
        folderId: folderByKey.get(`DATASET:${d.id}`) || null
      });
    }
    for (const m of v2.measures || []) {
      items.push({
        type: "MEASURE",
        typeLabel: "Measure",
        icon: WS_ICONS.measure,
        id: m.id,
        name: m.name,
        owner: ownerName,
        createdAt: m.updatedAt,
        updatedAt: m.updatedAt,
        folderId: folderByKey.get(`MEASURE:${m.id}`) || null
      });
    }
    return items;
  }

  async function openAsset(type, id) {
    if (type === "REPORT") {
      v2.activeReportId = id;
      v2.reportStudioMode = false;
      v2.createNewReportDraft = false;
      await navigate("reports");
    } else if (type === "DATASET") {
      v2.selectedDatasetId = id;
      v2.subRoute.data = "catalog";
      await navigate("data");
    } else if (type === "MEASURE") {
      v2.selectedMeasureId = id;
      v2.subRoute.explore = "measures";
      await navigate("explore");
    } else if (type === "WORKFLOW") {
      v2.selectedWorkflowId = id;
      v2.subRoute.automate = "workflows";
      await navigate("automate");
    } else if (type === "JOB") {
      v2.subRoute.automate = "jobs";
      await navigate("automate");
    } else if (type === "NOTEBOOK") {
      if (id === "demo-jupyterlab-notebook") {
        v2.selectedNotebookId = "";
        v2.jupyterTab = "lab";
      } else {
        v2.selectedNotebookId = id;
        v2.jupyterTab = "server";
      }
      await navigate("jupyter");
    }
  }

  function paint() {
    v2.workspaceSelectedNode = selectedNode;
    const folders = treeCache.folders || [];
    const validFolderIds = new Set(folders.map((f) => f.id));
    const folderById = new Map(folders.map((f) => [f.id, f]));
    const childrenByParent = new Map();
    for (const f of folders) {
      const pid = f.parentId && validFolderIds.has(f.parentId) ? f.parentId : "__root__";
      const list = childrenByParent.get(pid) || [];
      list.push(f);
      childrenByParent.set(pid, list);
    }

    const allItems = buildFullItems();
    const favs = loadWsFavs();

    // Left hierarchical tree renderer (folders + nested subfolders + leaf assets!)
    const renderLeafItem = (it, depth) => `
      <div class="cat-row cat-leaf" draggable="true" data-ws-open-type="${esc(it.type)}" data-ws-open-id="${esc(it.id)}" style="padding-left:${22 + depth * 14}px" title="${esc(it.name)} (${esc(it.typeLabel)})">
        <span class="cat-ico">${it.icon}</span>
        <span class="cat-lbl">${esc(it.name)}</span>
      </div>
    `;

    const renderNode = (key, label, icon, childrenHtml = "", depth = 0, dropFolder = null, folderObj = null, count = null) => {
      const hasChildren = Boolean(childrenHtml);
      const isOpen = wsExpanded.has(key);
      const isSel = selectedNode === key;
      return `
        <div class="cat-node" ${dropFolder ? `data-ws-drop="${esc(dropFolder)}"` : ""}>
          <div class="cat-row ${isSel ? "active" : ""}" data-ws-select="${esc(key)}" style="padding-left:${6 + depth * 14}px">
            ${
              hasChildren
                ? `<button type="button" class="cat-chev ${isOpen ? "open" : ""}" data-ws-toggle="${esc(key)}" aria-label="Toggle">▸</button>`
                : `<span style="width:14px;flex-shrink:0"></span>`
            }
            <span class="cat-ico">${icon}</span>
            <span class="cat-lbl">${esc(label)}</span>
            ${count !== null ? `<span class="cat-cnt">${count}</span>` : ""}
            ${
              folderObj
                ? `<span class="ws-tree-ops">
                    <button type="button" class="v2-tree-mini" data-ws-sub="${esc(folderObj.id)}" title="New subfolder">+</button>
                    <button type="button" class="v2-tree-mini v2-tree-mini-del" data-ws-del="${esc(folderObj.id)}" data-ws-delname="${esc(folderObj.name)}" title="Delete folder">×</button>
                  </span>`
                : ""
            }
          </div>
          ${hasChildren && isOpen ? `<div class="cat-children">${childrenHtml}</div>` : ""}
        </div>
      `;
    };

    const renderCustomTree = (list, depth) =>
      list
        .map((f) => {
          const subs = childrenByParent.get(f.id) || [];
          const folderAssets = allItems.filter((it) => it.folderId === f.id);
          const inner = renderCustomTree(subs, depth + 1) + folderAssets.map((it) => renderLeafItem(it, depth + 1)).join("");
          return renderNode(`fld:${f.id}`, f.name, WS_ICONS.folderBlue, inner, depth, f.id, f, subs.length + folderAssets.length);
        })
        .join("");

    const rootFolders = childrenByParent.get("__root__") || [];
    const draftItems = allItems.filter((it) => it.isDraft);
    const reportsList = allItems.filter((it) => it.type === "REPORT");
    const notebooksList = allItems.filter((it) => it.type === "NOTEBOOK");
    const datasetsList = allItems.filter((it) => it.type === "DATASET");
    const measuresList = allItems.filter((it) => it.type === "MEASURE");
    const workflowsList = allItems.filter((it) => it.type === "WORKFLOW" || it.type === "JOB");

    const draftsTree = renderNode(
      "ws:drafts",
      "Drafts",
      WS_ICONS.folderGray,
      draftItems.map((it) => renderLeafItem(it, 4)).join(""),
      3,
      null,
      null,
      draftItems.length
    );
    const userHomeChildren =
      draftsTree +
      renderCustomTree(rootFolders, 3) +
      allItems
        .filter((it) => !it.folderId && (it.type === "REPORT" || it.type === "NOTEBOOK" || it.type === "JOB" || it.type === "WORKFLOW"))
        .map((it) => renderLeafItem(it, 3))
        .join("");

    const sharedChildren =
      renderNode("grp:reports", "Dashboards", WS_ICONS.folderBlue, reportsList.map((it) => renderLeafItem(it, 3)).join(""), 2, "__root__", null, reportsList.length) +
      renderNode("grp:notebooks", "Notebooks", WS_ICONS.folderBlue, notebooksList.map((it) => renderLeafItem(it, 3)).join(""), 2, "__root__", null, notebooksList.length) +
      renderNode("grp:datasets", "Tables", WS_ICONS.folderBlue, datasetsList.map((it) => renderLeafItem(it, 3)).join(""), 2, "__root__", null, datasetsList.length) +
      renderNode("grp:measures", "Measures", WS_ICONS.folderBlue, measuresList.map((it) => renderLeafItem(it, 3)).join(""), 2, "__root__", null, measuresList.length) +
      renderNode("grp:workflows", "Jobs & Pipelines", WS_ICONS.folderBlue, workflowsList.map((it) => renderLeafItem(it, 3)).join(""), 2, "__root__", null, workflowsList.length);

    const usersChildren = renderNode("ws:user-home", ownerName, WS_ICONS.home, userHomeChildren, 2, "__root__");

    const workspaceTreeHtml =
      renderNode("ws:home", "Home", WS_ICONS.home, "", 0, "__root__") +
      renderNode("ws:shared-me", "Shared with me", WS_ICONS.users, "", 0) +
      renderNode(
        "ws:root",
        "Workspace",
        WS_ICONS.folderBlue,
        renderNode("ws:users", "Users", WS_ICONS.users, usersChildren, 1) +
          renderNode("ws:shared", "Shared", WS_ICONS.shared, sharedChildren, 1, "__root__"),
        0
      ) +
      renderNode("ws:favorites", "Favorites", WS_ICONS.star, "", 0) +
      renderNode("ws:trash", "Trash", WS_ICONS.trash, "", 0);

    // Determine right-pane breadcrumbs, title, visible folders & visible items
    let crumbs = [{ label: "Workspace", key: "ws:root" }];
    let heading = ownerName;
    let tableFolders = [];
    let tableItems = [];

    if (selectedNode === "ws:home" || selectedNode === "ws:users" || selectedNode === "ws:user-home") {
      crumbs = [{ label: "Workspace", key: "ws:root" }, { label: "Users", key: "ws:users" }];
      heading = ownerName;
      tableFolders = [
        { key: "ws:drafts", name: "Drafts", icon: WS_ICONS.folderGray, owner: ownerName, createdAt: "", updatedAt: "" },
        ...rootFolders.map((f) => ({ key: `fld:${f.id}`, name: f.name, icon: WS_ICONS.folderBlue, owner: ownerName, createdAt: f.createdAt, updatedAt: f.updatedAt || f.createdAt }))
      ];
      tableItems = allItems.filter((it) => !it.folderId && (it.type === "REPORT" || it.type === "NOTEBOOK" || it.type === "JOB" || it.type === "WORKFLOW"));
    } else if (selectedNode === "ws:drafts") {
      crumbs = [{ label: "Workspace", key: "ws:root" }, { label: "Users", key: "ws:users" }, { label: ownerName, key: "ws:home" }];
      heading = "Drafts";
      tableItems = allItems.filter((it) => it.isDraft);
    } else if (selectedNode === "ws:root") {
      crumbs = [];
      heading = "Workspace";
      tableFolders = [
        { key: "ws:users", name: "Users", icon: WS_ICONS.users, owner: "System", createdAt: "", updatedAt: "" },
        { key: "ws:shared", name: "Shared", icon: WS_ICONS.shared, owner: "System", createdAt: "", updatedAt: "" }
      ];
    } else if (selectedNode === "ws:shared" || selectedNode === "ws:shared-me") {
      crumbs = [{ label: "Workspace", key: "ws:root" }];
      heading = selectedNode === "ws:shared-me" ? "Shared with me" : "Shared";
      tableFolders = [
        { key: "grp:reports", name: "Dashboards", icon: WS_ICONS.folderBlue, owner: ownerName, createdAt: "", updatedAt: "" },
        { key: "grp:notebooks", name: "Notebooks", icon: WS_ICONS.folderBlue, owner: ownerName, createdAt: "", updatedAt: "" },
        { key: "grp:datasets", name: "Tables", icon: WS_ICONS.folderBlue, owner: ownerName, createdAt: "", updatedAt: "" },
        { key: "grp:measures", name: "Measures", icon: WS_ICONS.folderBlue, owner: ownerName, createdAt: "", updatedAt: "" },
        { key: "grp:workflows", name: "Jobs & Pipelines", icon: WS_ICONS.folderBlue, owner: ownerName, createdAt: "", updatedAt: "" }
      ];
      tableItems = allItems.filter((it) => !it.folderId);
    } else if (selectedNode === "grp:reports") {
      crumbs = [{ label: "Workspace", key: "ws:root" }, { label: "Shared", key: "ws:shared" }];
      heading = "Dashboards";
      tableItems = allItems.filter((it) => it.type === "REPORT");
    } else if (selectedNode === "grp:notebooks") {
      crumbs = [{ label: "Workspace", key: "ws:root" }, { label: "Shared", key: "ws:shared" }];
      heading = "Notebooks";
      tableItems = allItems.filter((it) => it.type === "NOTEBOOK");
    } else if (selectedNode === "grp:datasets") {
      crumbs = [{ label: "Workspace", key: "ws:root" }, { label: "Shared", key: "ws:shared" }];
      heading = "Tables";
      tableItems = allItems.filter((it) => it.type === "DATASET");
    } else if (selectedNode === "grp:measures") {
      crumbs = [{ label: "Workspace", key: "ws:root" }, { label: "Shared", key: "ws:shared" }];
      heading = "Measures";
      tableItems = allItems.filter((it) => it.type === "MEASURE");
    } else if (selectedNode === "grp:workflows") {
      crumbs = [{ label: "Workspace", key: "ws:root" }, { label: "Shared", key: "ws:shared" }];
      heading = "Jobs & Pipelines";
      tableItems = allItems.filter((it) => it.type === "WORKFLOW" || it.type === "JOB");
    } else if (selectedNode === "ws:favorites") {
      crumbs = [{ label: "Workspace", key: "ws:root" }];
      heading = "Favorites";
      tableItems = allItems.filter((it) => favs.has(it.id));
    } else if (selectedNode === "ws:trash") {
      crumbs = [{ label: "Workspace", key: "ws:root" }];
      heading = "Trash";
      tableItems = [];
    } else if (selectedNode.startsWith("fld:")) {
      const fid = selectedNode.slice(4);
      const cur = folderById.get(fid);
      crumbs = [{ label: "Workspace", key: "ws:root" }, { label: "Users", key: "ws:users" }, { label: ownerName, key: "ws:home" }];
      heading = cur?.name || "Folder";
      const subs = childrenByParent.get(fid) || [];
      tableFolders = subs.map((sf) => ({ key: `fld:${sf.id}`, name: sf.name, icon: WS_ICONS.folderBlue, owner: ownerName, createdAt: sf.createdAt, updatedAt: sf.updatedAt }));
      tableItems = allItems.filter((it) => it.folderId === fid);
    }

    const q = searchQ.trim().toLowerCase();
    const nowMs = Date.now();
    const cutoff = modifiedFilter === "7d" ? nowMs - 7 * 86400000 : modifiedFilter === "30d" ? nowMs - 30 * 86400000 : 0;

    const filteredFolders = tableFolders.filter((f) => {
      if (typeFilter && typeFilter !== "Folder") return false;
      if (q && !f.name.toLowerCase().includes(q)) return false;
      return true;
    });

    const filteredItems = tableItems.filter((it) => {
      if (typeFilter && it.typeLabel !== typeFilter) return false;
      if (ownerFilter && it.owner !== ownerFilter) return false;
      if (cutoff && (!it.updatedAt || Date.parse(it.updatedAt) < cutoff)) return false;
      if (q && !it.name.toLowerCase().includes(q) && !it.typeLabel.toLowerCase().includes(q)) return false;
      return true;
    });

    const owners = [...new Set(allItems.map((it) => it.owner).filter(Boolean))];
    const savedSideW = Math.max(210, Math.min(520, Number(localStorage.getItem(WS_WIDTH_KEY) || 268)));

    canvas.innerHTML = `<div class="cat-shell ws-explorer-shell">
      <!-- Left Hierarchical Tree Pane -->
      <aside class="cat-sidebar" id="ws-sidebar-pane" style="width:${savedSideW}px" aria-label="Workspace tree">
        <div class="cat-side-top" style="padding:14px 12px 10px">
          <strong style="font-size:14.5px;color:#0f172a">Workspace</strong>
        </div>
        <div class="cat-tree-scroll">${workspaceTreeHtml}</div>
      </aside>
      <div class="cat-pane-splitter" id="ws-pane-splitter" title="Drag to adjust width"></div>

      <!-- Right Explorer Content Pane -->
      <section class="cat-main">
        <div class="cat-right-head" style="margin-bottom:12px">
          <div>
            ${
              crumbs.length
                ? `<div class="ws-breadcrumbs" style="margin-bottom:4px">
                    ${crumbs.map((c) => `<button type="button" class="db-link-btn" data-ws-select="${esc(c.key)}" style="font-size:12.5px">${esc(c.label)}</button>`).join(`<span class="ws-crumb-sep">›</span>`)}
                    <span class="ws-crumb-sep">›</span>
                  </div>`
                : ""
            }
            <h1 class="dl-title" style="font-size:21px">${esc(heading)}</h1>
          </div>
          <div class="dl-header-actions">
            <button type="button" class="dl-btn-secondary" id="ws-share-btn">Share</button>
            <div class="dl-split-wrap">
              <button type="button" class="dl-btn-primary" id="ws-create-btn">Create ▾</button>
              ${
                createMenuOpen
                  ? `<div class="dl-dropdown" role="menu">
                      <button type="button" id="ws-cr-nb">Notebook</button>
                      <button type="button" id="ws-cr-dash">Dashboard</button>
                      <button type="button" id="ws-cr-folder">Folder</button>
                      <button type="button" id="ws-cr-pipe">ETL pipeline</button>
                      <button type="button" id="ws-cr-sql">SQL query</button>
                    </div>`
                  : ""
              }
            </div>
          </div>
        </div>

        <!-- Search & Filter Bar -->
        <div class="jp-filter-bar" style="margin-bottom:12px">
          <div class="dl-search-wrap" style="width:280px;height:32px;margin-bottom:0;border-radius:6px">
            <svg class="dl-search-ico" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7.5"/><line x1="20" y1="20" x2="16.4" y2="16.4"/></svg>
            <input type="search" class="dl-search-input" id="ws-search" value="${esc(searchQ)}" placeholder="Search" autocomplete="off" />
          </div>
          <label class="dl-pill dl-pill-select" style="border-radius:6px;height:32px">
            <select id="ws-type-sel" aria-label="Filter by type">
              <option value="">Type</option>
              ${["Folder", "Dashboard", "Notebook", "Job", "Pipeline", "Table", "Measure"].map((t) => `<option value="${t}" ${typeFilter === t ? "selected" : ""}>${t}</option>`).join("")}
            </select>
          </label>
          <label class="dl-pill dl-pill-select" style="border-radius:6px;height:32px">
            <select id="ws-owner-sel" aria-label="Filter by owner">
              <option value="">Owner</option>
              ${owners.map((o) => `<option value="${esc(o)}" ${ownerFilter === o ? "selected" : ""}>${esc(o)}</option>`).join("")}
            </select>
          </label>
          <label class="dl-pill dl-pill-select" style="border-radius:6px;height:32px">
            <select id="ws-mod-sel" aria-label="Filter by last modified">
              <option value="">Last modified</option>
              <option value="7d" ${modifiedFilter === "7d" ? "selected" : ""}>Last 7 days</option>
              <option value="30d" ${modifiedFilter === "30d" ? "selected" : ""}>Last 30 days</option>
            </select>
          </label>
        </div>

        <!-- File & Folder Table -->
        <div class="dl-table-wrap">
          <table class="dl-table">
            <thead>
              <tr>
                <th style="width:40%">Name</th>
                <th style="width:12%">Type</th>
                <th style="width:16%">Owner</th>
                <th style="width:16%">Created at</th>
                <th style="width:16%">Last updated at</th>
              </tr>
            </thead>
            <tbody>
              ${filteredFolders
                .map(
                  (f) => `<tr class="dl-row" data-ws-select="${esc(f.key)}">
                    <td>
                      <div class="dl-name-cell">
                        <span style="display:inline-flex;flex-shrink:0">${f.icon}</span>
                        <span class="cat-item-link">${esc(f.name)}</span>
                      </div>
                    </td>
                    <td class="dl-muted">Folder</td>
                    <td class="dl-muted">${esc(f.owner)}</td>
                    <td class="dl-muted">${esc(fmtDate(f.createdAt))}</td>
                    <td class="dl-muted">${esc(fmtDate(f.updatedAt))}</td>
                  </tr>`
                )
                .join("")}
              ${filteredItems
                .map(
                  (it) => `<tr class="dl-row" draggable="true" data-ws-open-type="${esc(it.type)}" data-ws-open-id="${esc(it.id)}">
                    <td>
                      <div class="dl-name-cell">
                        <span style="display:inline-flex;flex-shrink:0">${it.icon}</span>
                        <span class="cat-item-link">${esc(it.name)}</span>
                      </div>
                    </td>
                    <td class="dl-muted">${esc(it.typeLabel)}</td>
                    <td class="dl-muted">${esc(it.owner)}</td>
                    <td class="dl-muted">${esc(fmtDate(it.createdAt))}</td>
                    <td class="dl-muted">${esc(fmtDate(it.updatedAt))}</td>
                  </tr>`
                )
                .join("")}
              ${
                filteredFolders.length === 0 && filteredItems.length === 0
                  ? `<tr><td colspan="5" style="text-align:center;padding:42px;color:#64748b">No items in this folder yet. Click <strong>Create ▾</strong> to add a notebook, dashboard, or folder.</td></tr>`
                  : ""
              }
            </tbody>
          </table>
        </div>
      </section>
    </div>`;

    bind();
  }

  function bind() {
    // Resizable vertical splitter
    const sidePane = canvas.querySelector("#ws-sidebar-pane");
    const splitEl = canvas.querySelector("#ws-pane-splitter");
    if (sidePane && splitEl) {
      splitEl.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        const startX = e.clientX;
        const startW = sidePane.getBoundingClientRect().width;
        splitEl.classList.add("active");
        const onMove = (ev) => {
          const nextW = Math.max(210, Math.min(520, Math.round(startW + (ev.clientX - startX))));
          sidePane.style.width = `${nextW}px`;
        };
        const onUp = () => {
          splitEl.classList.remove("active");
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          localStorage.setItem(WS_WIDTH_KEY, String(Math.round(sidePane.getBoundingClientRect().width)));
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
      });
    }

    canvas.querySelectorAll("[data-ws-toggle]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const k = btn.dataset.wsToggle;
        if (wsExpanded.has(k)) wsExpanded.delete(k);
        else wsExpanded.add(k);
        paint();
      });
    });

    canvas.querySelectorAll("[data-ws-select]").forEach((el) => {
      el.addEventListener("click", (e) => {
        if (e.target.closest(".ws-tree-ops,[data-ws-toggle]")) return;
        selectedNode = el.dataset.wsSelect;
        wsExpanded.add(selectedNode);
        createMenuOpen = false;
        paint();
      });
    });

    const createFolder = async (parentId) => {
      const name = prompt(parentId ? "New subfolder name:" : "New folder name:");
      if (!name || !name.trim()) return;
      try {
        const created = await api("/api/forge/bi-governance/folders", {
          method: "POST",
          body: JSON.stringify({ name: name.trim(), parentId: parentId || null, description: "" })
        });
        toast(`Created folder "${name.trim()}"`);
        await refreshWorkspaceTreeData();
        wsExpanded.add("ws:home");
        if (parentId) wsExpanded.add(`fld:${parentId}`);
        if (created?.id) selectedNode = `fld:${created.id}`;
        paint();
      } catch (err) {
        toast(err.message || "Could not create folder", true);
      }
    };

    canvas.querySelectorAll("[data-ws-sub]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        void createFolder(btn.dataset.wsSub);
      });
    });

    canvas.querySelectorAll("[data-ws-del]").forEach((btn) => {
      btn.addEventListener("click", async (e) => {
        e.stopPropagation();
        const id = btn.dataset.wsDel;
        const name = btn.dataset.wsDelname || "folder";
        if (!confirm(`Delete folder "${name}"?`)) return;
        try {
          await api(`/api/forge/bi-governance/folders/${encodeURIComponent(id)}`, { method: "DELETE" });
          toast(`Deleted folder "${name}"`);
          if (selectedNode === `fld:${id}`) selectedNode = "ws:home";
          await refreshWorkspaceTreeData();
          paint();
        } catch (err) {
          toast(err.message || "Could not delete folder", true);
        }
      });
    });

    canvas.querySelector("#ws-share-btn")?.addEventListener("click", () => {
      navigator.clipboard?.writeText(location.href).then(
        () => toast("Workspace link copied."),
        () => toast("Workspace link ready to share.")
      );
    });

    canvas.querySelector("#ws-create-btn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      createMenuOpen = !createMenuOpen;
      paint();
    });
    canvas.querySelector("#ws-cr-nb")?.addEventListener("click", () => {
      v2.jupyterTab = "lab";
      void navigate("jupyter");
    });
    canvas.querySelector("#ws-cr-dash")?.addEventListener("click", () => {
      v2.activeReportId = null;
      v2.createNewReportDraft = true;
      v2.reportStudioMode = true;
      void navigate("reports");
    });
    canvas.querySelector("#ws-cr-folder")?.addEventListener("click", () => {
      createMenuOpen = false;
      const pid = selectedNode.startsWith("fld:") ? selectedNode.slice(4) : null;
      void createFolder(pid);
    });
    canvas.querySelector("#ws-cr-pipe")?.addEventListener("click", () => {
      v2.newWorkflow = true;
      v2.subRoute.automate = "workflows";
      void navigate("automate");
    });
    canvas.querySelector("#ws-cr-sql")?.addEventListener("click", () => {
      v2.subRoute.explore = "sql";
      void navigate("explore");
    });

    const sEl = canvas.querySelector("#ws-search");
    sEl?.addEventListener("input", () => {
      searchQ = sEl.value;
      const pos = sEl.selectionStart;
      paint();
      const next = canvas.querySelector("#ws-search");
      if (next) {
        next.focus();
        next.setSelectionRange(pos, pos);
      }
    });
    canvas.querySelector("#ws-type-sel")?.addEventListener("change", (e) => { typeFilter = e.target.value; paint(); });
    canvas.querySelector("#ws-owner-sel")?.addEventListener("change", (e) => { ownerFilter = e.target.value; paint(); });
    canvas.querySelector("#ws-mod-sel")?.addEventListener("change", (e) => { modifiedFilter = e.target.value; paint(); });

    canvas.querySelectorAll("[data-ws-open-id]").forEach((row) => {
      row.addEventListener("click", () => void openAsset(row.dataset.wsOpenType, row.dataset.wsOpenId));
      row.addEventListener("dragstart", (e) => {
        e.dataTransfer?.setData("application/x-veridian-asset", JSON.stringify({ type: row.dataset.wsOpenType, id: row.dataset.wsOpenId }));
      });
    });

    canvas.querySelectorAll("[data-ws-drop]").forEach((zone) => {
      zone.addEventListener("dragover", (e) => {
        e.preventDefault();
        zone.classList.add("drag-over");
      });
      zone.addEventListener("dragleave", () => zone.classList.remove("drag-over"));
      zone.addEventListener("drop", async (e) => {
        e.preventDefault();
        e.stopPropagation();
        zone.classList.remove("drag-over");
        const raw = e.dataTransfer?.getData("application/x-veridian-asset");
        if (!raw) return;
        try {
          const { type, id } = JSON.parse(raw);
          const targetFolder = zone.dataset.wsDrop === "__root__" ? null : zone.dataset.wsDrop;
          await api(`/api/forge/bi-governance/assets/${encodeURIComponent(type)}/${encodeURIComponent(id)}/meta`, {
            method: "PUT",
            body: JSON.stringify({ folderId: targetFolder })
          });
          toast(targetFolder ? "Moved item into folder." : "Moved item to root.");
          await refreshWorkspaceTreeData();
          paint();
        } catch (err) {
          toast(err.message || "Could not move item", true);
        }
      });
    });
  }

  paint();
}
