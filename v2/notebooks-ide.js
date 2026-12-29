// Veridian Studio v2 — Enterprise Jupyter Workbench & Multi-Language Notebook IDE
// Integrates CodeMirror 6 (notebook-editor-bundle.js) with automatic textarea fallback,
// persistent JupyterLab / JupyterHub iframe (#v2-jupyterlab via jupyter-server.js),
// stateful Python 3.13 + Pandas/NumPy/SciPy/Scikit-Learn/Matplotlib + DuckDB v2 cells,
// live Variable Explorer, Version Checkpoints, .ipynb v4 Import/Export, and Cron Scheduling.
import {
  api,
  demoRestrictionReason,
  esc,
  openDrawer,
  toast,
  v2,
  workspaceHeaders
} from "./core.js";
import { mountServerLab, prepareLab, usesServerLab } from "./jupyter-server.js?v=2";
import { renderWorkspaceTree } from "./sidebar-tree.js?v=4";

const LANG_META = {
  PYTHON: { magic: "%python", label: "Python 3.13", color: "#d97706" },
  DUCKDB: { magic: "%duckdb", label: "DuckDB SQL", color: "#2563eb" },
  SQL: { magic: "%sql", label: "SQLite SQL", color: "#0d9488" },
  MARKDOWN: { magic: "%md", label: "Markdown", color: "#64748b" }
};

const DATA_SCIENCE_RECIPES = {
  pandas_profile: {
    label: "Pandas Profiling & Summary Stats",
    language: "PYTHON",
    buildCode: (dsId) => `import pandas as pd

df = veridian.df(${JSON.stringify(dsId)}) if ${JSON.stringify(dsId)} else veridian.ontology_df()
print(f"Rows: {len(df):,} | Columns: {list(df.columns)}")
display(df.describe(include="all").fillna(""))
df.head(15)`
  },
  sklearn_forecast: {
    label: "Scikit-Learn OLS Forecast + Matplotlib Plot",
    language: "PYTHON",
    buildCode: (dsId) => `import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
from sklearn.linear_model import LinearRegression

df = veridian.df(${JSON.stringify(dsId)}) if ${JSON.stringify(dsId)} else veridian.ontology_df()
num_cols = df.select_dtypes(include="number").columns.tolist()
metric_col = num_cols[0] if num_cols else None

if metric_col and len(df[metric_col].dropna()) >= 3:
    y = df[metric_col].dropna().astype(float).values
else:
    metric_col = "revenue"
    y = np.array([128.0, 136.4, 142.1, 151.8, 159.0, 168.5, 176.2, 189.4])

x = np.arange(1, len(y) + 1).reshape(-1, 1)
model = LinearRegression().fit(x, y)
horizon = np.arange(1, len(y) + 5).reshape(-1, 1)
y_hat = model.predict(horizon)

fig, ax = plt.subplots(figsize=(9.0, 3.6))
ax.plot(x.ravel(), y, "o-", color="#0f766e", linewidth=2, label=f"Observed ({metric_col})")
ax.plot(horizon.ravel(), y_hat, "--", color="#d97706", linewidth=2, label=f"OLS Projection (R²={model.score(x, y):.3f})")
ax.set_title(f"Enterprise Trend Forecast — {metric_col}")
ax.grid(alpha=0.25)
ax.legend()
plt.tight_layout()`
  },
  scipy_anomalies: {
    label: "SciPy Z-Score Anomaly Detector",
    language: "PYTHON",
    buildCode: (dsId) => `import numpy as np
import pandas as pd
from scipy import stats

df = veridian.df(${JSON.stringify(dsId)}) if ${JSON.stringify(dsId)} else veridian.ontology_df()
num_cols = df.select_dtypes(include="number").columns.tolist()
if num_cols:
    col = num_cols[0]
    clean = df.dropna(subset=[col]).copy()
    if len(clean) >= 3 and clean[col].std() > 0:
        clean["z_score"] = np.round(np.abs(stats.zscore(clean[col].astype(float))), 3)
        clean["is_anomaly"] = clean["z_score"] >= 1.8
        print(f"Scanned {len(clean)} rows on '{col}' | Anomalies: {int(clean['is_anomaly'].sum())}")
        display(clean.sort_values("z_score", ascending=False).head(15))`
  },
  sklearn_kmeans: {
    label: "Scikit-Learn K-Means Segmentation + Scatter",
    language: "PYTHON",
    buildCode: (dsId) => `import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
from sklearn.cluster import KMeans
from sklearn.preprocessing import StandardScaler

df = veridian.df(${JSON.stringify(dsId)}) if ${JSON.stringify(dsId)} else veridian.ontology_df()
num_cols = df.select_dtypes(include="number").columns.tolist()
if len(num_cols) >= 2 and len(df.dropna(subset=num_cols[:2])) >= 4:
    c1, c2 = num_cols[0], num_cols[1]
    sub = df.dropna(subset=[c1, c2]).copy()
    X = sub[[c1, c2]].astype(float).values
else:
    c1, c2 = "order_volume", "gross_margin_pct"
    rng = np.random.default_rng(42)
    X = np.vstack([rng.normal([120, 41], [15, 3], (18, 2)), rng.normal([210, 34], [18, 4], (18, 2))])
    sub = pd.DataFrame(X, columns=[c1, c2])

k = min(3, len(sub))
labels = KMeans(n_clusters=k, n_init=10, random_state=42).fit_predict(StandardScaler().fit_transform(X))
fig, ax = plt.subplots(figsize=(8.0, 3.5))
for idx in range(k):
    m = labels == idx
    ax.scatter(X[m, 0], X[m, 1], s=55, label=f"Cluster {idx+1} (n={int(m.sum())})")
ax.set_title(f"K-Means Segmentation ({c1} vs {c2})")
ax.legend()
plt.tight_layout()`
  }
};

const outputTabByCell = new Map();
const dfFilterByKey = new Map();
const dfSortByKey = new Map();
const editingMdCells = new Set();
const widgetsByNotebook = new Map();
let activeInspectorPanel = "Variables"; // "Variables" | "History" | "Data" | "Schedule"
let pendingFocusCellId = null;
let cmFactoryCache = undefined;

async function getCodeMirrorFactory() {
  if (cmFactoryCache !== undefined) return cmFactoryCache;
  try {
    const mod = await import("./notebook-editor-bundle.js");
    cmFactoryCache = typeof mod.editor === "function" ? mod.editor : null;
  } catch {
    cmFactoryCache = null;
  }
  return cmFactoryCache;
}

function renderMarkdownLite(md) {
  const lines = String(md || "").split(/\r?\n/);
  const out = [];
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (/^###\s+/.test(line)) out.push(`<h4 class="v2-nb-md-h3">${esc(line.replace(/^###\s+/, ""))}</h4>`);
    else if (/^##\s+/.test(line)) out.push(`<h3 class="v2-nb-md-h2">${esc(line.replace(/^##\s+/, ""))}</h3>`);
    else if (/^#\s+/.test(line)) out.push(`<h2 class="v2-nb-md-h1">${esc(line.replace(/^#\s+/, ""))}</h2>`);
    else if (/^[-*]\s+/.test(line)) out.push(`<div class="v2-nb-md-li">• ${formatInlineMd(line.replace(/^[-*]\s+/, ""))}</div>`);
    else if (!line.trim()) out.push(`<div style="height:6px"></div>`);
    else out.push(`<p class="v2-nb-md-p">${formatInlineMd(line)}</p>`);
  }
  return out.join("");
}

function formatInlineMd(text) {
  return esc(text)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>");
}

function parseTabularOutput(rawOutput) {
  if (!rawOutput) return null;
  try {
    const parsed = JSON.parse(rawOutput);
    if (parsed && Array.isArray(parsed.rows) && parsed.rows.length > 0 && typeof parsed.rows[0] === "object") {
      return {
        rows: parsed.rows,
        columns: Object.keys(parsed.rows[0]),
        totalRows: parsed.rowCount ?? parsed.rows.length,
        dtypes: {}
      };
    }
    if (Array.isArray(parsed) && parsed.length > 0 && typeof parsed[0] === "object") {
      return {
        rows: parsed,
        columns: Object.keys(parsed[0]),
        totalRows: parsed.length,
        dtypes: {}
      };
    }
  } catch {
    // plain text
  }
  return null;
}

function renderInlineBarChart(rows) {
  if (!rows || !rows.length) return `<div class="v2-desc">No chartable rows.</div>`;
  const cols = Object.keys(rows[0]);
  const numCol = cols.find((c) => rows.some((r) => typeof r[c] === "number" && Number.isFinite(r[c])));
  const labelCol = cols.find((c) => c !== numCol) || cols[0];
  if (!numCol) return `<div class="v2-desc">No numeric column found for chart visualization.</div>`;

  const top = rows.slice(0, 14).map((r) => ({
    label: String(r[labelCol] ?? "—"),
    val: Number(r[numCol] ?? 0)
  }));
  const maxVal = Math.max(...top.map((d) => Math.abs(d.val)), 1);

  return `
    <div class="v2-nb-chart">
      <div class="v2-nb-chart-head">
        <span><strong>${esc(numCol)}</strong> by <strong>${esc(labelCol)}</strong> (top ${top.length})</span>
      </div>
      ${top
        .map((d) => {
          const pct = Math.max(2, Math.round((Math.abs(d.val) / maxVal) * 100));
          return `
            <div class="v2-nb-bar-row">
              <span class="v2-nb-bar-lbl" title="${esc(d.label)}">${esc(d.label)}</span>
              <div class="v2-nb-bar-track"><div class="v2-nb-bar-fill" style="width:${pct}%"></div></div>
              <span class="v2-nb-bar-val">${esc(Number.isInteger(d.val) ? d.val.toLocaleString() : d.val.toFixed(2))}</span>
            </div>
          `;
        })
        .join("")}
    </div>
  `;
}

function renderDataFrameBlock(cellId, outIdx, dfOut, rawFallback) {
  const key = `${cellId}:${outIdx}`;
  const activeTab = outputTabByCell.get(key) || "table";
  const filterQ = (dfFilterByKey.get(key) || "").trim().toLowerCase();
  const sortCfg = dfSortByKey.get(key) || null;
  const allRows = Array.isArray(dfOut.rows) ? dfOut.rows : [];
  const cols = dfOut.columns?.length ? dfOut.columns : allRows[0] ? Object.keys(allRows[0]) : [];
  const dtypes = dfOut.dtypes || {};
  const totalRows = dfOut.totalRows ?? allRows.length;

  let filtered = filterQ
    ? allRows.filter((r) => cols.some((c) => String(r[c] ?? "").toLowerCase().includes(filterQ)))
    : [...allRows];

  if (sortCfg && cols.includes(sortCfg.col)) {
    const dir = sortCfg.asc ? 1 : -1;
    filtered.sort((a, b) => {
      const va = a[sortCfg.col];
      const vb = b[sortCfg.col];
      if (typeof va === "number" && typeof vb === "number") return (va - vb) * dir;
      return String(va ?? "").localeCompare(String(vb ?? "")) * dir;
    });
  }

  let bodyHtml = "";
  if (activeTab === "bar") {
    bodyHtml = renderInlineBarChart(filtered);
  } else if (activeTab === "raw") {
    bodyHtml = `<pre class="v2-nb-pre">${esc(rawFallback || JSON.stringify(allRows.slice(0, 50), null, 2))}</pre>`;
  } else {
    bodyHtml = `
      <div class="nb-grid">
        <table>
          <thead>
            <tr>
              ${cols
                .map((c) => {
                  const dt = dtypes[c] || "";
                  const arrow = sortCfg?.col === c ? (sortCfg.asc ? " ▲" : " ▼") : "";
                  return `<th>
                    <button type="button" data-df-sort="${esc(key)}" data-df-col="${esc(c)}">${esc(c)}${arrow}</button>
                    ${dt ? `<small>${esc(dt)}</small>` : ""}
                  </th>`;
                })
                .join("")}
            </tr>
          </thead>
          <tbody>
            ${
              filtered.length
                ? filtered
                    .slice(0, 100)
                    .map(
                      (r) => `<tr>${cols
                        .map((c) => {
                          const val = r[c];
                          const str = typeof val === "object" && val !== null ? JSON.stringify(val) : val ?? "";
                          return `<td>${esc(str)}</td>`;
                        })
                        .join("")}</tr>`
                    )
                    .join("")
                : `<tr><td colspan="${Math.max(1, cols.length)}" class="v2-desc">No rows match filter.</td></tr>`
            }
          </tbody>
        </table>
      </div>
    `;
  }

  return `
    <div class="v2-nb-df-block" data-df-key="${esc(key)}">
      <div class="v2-nb-out-bar">
        <div class="v2-nb-out-tabs">
          <button type="button" class="v2-nb-out-tab ${activeTab === "table" ? "active" : ""}" data-df-tab="table" data-df-key="${esc(key)}">Table (${totalRows.toLocaleString()} × ${cols.length})</button>
          <button type="button" class="v2-nb-out-tab ${activeTab === "bar" ? "active" : ""}" data-df-tab="bar" data-df-key="${esc(key)}">Chart</button>
          <button type="button" class="v2-nb-out-tab ${activeTab === "raw" ? "active" : ""}" data-df-tab="raw" data-df-key="${esc(key)}">JSON</button>
        </div>
        <div class="v2-row" style="gap:6px">
          <input type="search" class="v2-input" data-df-filter="${esc(key)}" value="${esc(dfFilterByKey.get(key) || "")}" placeholder="Filter rows…" style="max-width:135px" />
          <button type="button" class="v2-btn v2-btn-sm" data-df-csv="${esc(key)}">⬇ CSV</button>
        </div>
      </div>
      ${bodyHtml}
    </div>
  `;
}

function renderCellOutput(cell) {
  if (cell.language === "MARKDOWN") return "";
  const hasRich = Array.isArray(cell.richOutputs) && cell.richOutputs.length > 0;
  if (!hasRich && !cell.lastOutput && !cell.lastStatus) return "";

  const isErr = cell.lastStatus === "ERROR";
  const execBadge = cell.executionCount ? `Out [${cell.executionCount}]` : isErr ? "Err" : "Out";
  const metaBadge = `<span class="v2-nb-out-meta ${isErr ? "err" : "ok"}">${esc(execBadge)} · ${isErr ? "Error" : "OK"}${
    cell.lastDurationMs ? ` · ${cell.lastDurationMs} ms` : ""
  }</span>`;

  if (isErr) {
    return `
      <div class="v2-nb-output is-error">
        <div class="v2-nb-out-bar">${metaBadge}</div>
        <pre class="v2-nb-pre">${esc(cell.lastOutput || "Cell execution failed.")}</pre>
      </div>
    `;
  }

  if (hasRich) {
    const blocks = cell.richOutputs
      .map((ro, idx) => {
        if (ro.kind === "image_png" && ro.imageBase64) {
          return `
            <div class="v2-nb-plot-card">
              <div class="v2-between" style="margin-bottom:6px">
                <span class="v2-desc" style="font-weight:600">${esc(ro.label || `Matplotlib Figure ${idx + 1}`)}</span>
                <a class="v2-btn v2-btn-sm" download="${esc(cell.id)}-figure-${idx + 1}.png" href="data:image/png;base64,${ro.imageBase64}">⬇ PNG</a>
              </div>
              <img class="v2-nb-plot-img" src="data:image/png;base64,${ro.imageBase64}" alt="Matplotlib figure" />
            </div>
          `;
        }
        if (ro.kind === "dataframe") {
          return renderDataFrameBlock(cell.id, idx, ro, cell.lastOutput);
        }
        if (ro.kind === "text" && ro.text) {
          return `<pre class="v2-nb-pre">${esc(ro.text)}</pre>`;
        }
        return "";
      })
      .join("");

    return `
      <div class="v2-nb-output">
        <div class="v2-nb-out-bar"><span class="v2-desc" style="font-size:11px">Kernel Output</span>${metaBadge}</div>
        <div style="display:flex;flex-direction:column;gap:8px">${blocks}</div>
      </div>
    `;
  }

  const tabular = parseTabularOutput(cell.lastOutput);
  if (tabular) {
    return `
      <div class="v2-nb-output">
        <div class="v2-nb-out-bar"><span class="v2-desc" style="font-size:11px">Result</span>${metaBadge}</div>
        ${renderDataFrameBlock(cell.id, 0, tabular, cell.lastOutput)}
      </div>
    `;
  }

  return `
    <div class="v2-nb-output">
      <div class="v2-nb-out-bar"><span></span>${metaBadge}</div>
      <pre class="v2-nb-pre">${esc(cell.lastOutput || "(no output)")}</pre>
    </div>
  `;
}

function downloadRowsAsCsv(cols, rows, filename) {
  const escCsv = (v) => {
    const s = typeof v === "object" && v !== null ? JSON.stringify(v) : String(v ?? "");
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [cols.map(escCsv).join(",")];
  for (const r of rows) lines.push(cols.map((c) => escCsv(r[c])).join(","));
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

async function downloadServerIpynb(nbId, fallbackNb) {
  const res = await fetch(`/api/forge/notebooks/${encodeURIComponent(nbId)}/export-ipynb`, {
    headers: workspaceHeaders()
  });
  if (!res.ok) throw new Error(`Export failed (HTTP ${res.status})`);
  const blob = await res.blob();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${(fallbackNb.title || nbId).toLowerCase().replace(/[^a-z0-9]+/g, "-")}.ipynb`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

/**
 * Top-level Studio v2 Jupyter Workbench route (#jupyter)
 * Combines Persistent Full JupyterLab (#v2-jupyterlab via prepareLab/mountServerLab)
 * with Enterprise Server Kernel Notebooks (Python 3.13 + DuckDB + Checkpoints + Cron).
 */
export async function renderJupyterWorkbench(canvas, navigate) {
  const tab = v2.jupyterTab || "server"; // "server" | "lab" | "classic"
  const isDemoFiles = Boolean(v2.demoData || v2.bootstrap?.demoData);
  const jupyterBase = isDemoFiles ? "./jupyter" : "./jupyter";
  const labPath = isDemoFiles
    ? "./jupyter/lab/index.html?path=Veridian_Enterprise_Analytics.ipynb"
    : "./jupyter/lab/index.html";
  const classicPath = isDemoFiles
    ? "/jupyter/notebooks/index.html?path=Veridian_Enterprise_Analytics.ipynb"
    : "/jupyter-workspace/tree/index.html";

  canvas.innerHTML = `
    <div class="v2-container">
      <div class="v2-between" style="align-items:center;flex-wrap:wrap;gap:10px">
        <div class="v2-subnav">
          <button type="button" class="v2-subtab ${tab === "server" ? "active" : ""}" data-jp-top="server">⚡ Enterprise Server Kernel (Python 3.13 + DuckDB)</button>
          <button type="button" class="v2-subtab ${tab === "lab" ? "active" : ""}" data-jp-top="lab">🪐 Full JupyterLab IDE</button>
          <button type="button" class="v2-subtab ${tab === "classic" ? "active" : ""}" data-jp-top="classic">📓 Classic Notebook &amp; Console</button>
        </div>
        ${
          tab === "lab"
            ? `<div class="nb-tools">
                <button type="button" class="v2-btn v2-btn-sm" id="lab-fullscreen">Full screen</button>
                <a class="v2-btn v2-btn-sm" target="_blank" rel="noopener" href="${esc(labPath)}">Open JupyterLab ↗</a>
              </div>`
            : `<div class="v2-row" style="gap:6px">
                <a class="v2-btn v2-btn-sm" href="/api/forge/interop/python-client.py" download="veridian_client.py">🐍 Download veridian_client.py</a>
                <a class="v2-btn v2-btn-sm" target="_blank" rel="noopener" href="${esc(labPath)}">Open JupyterLab ↗</a>
              </div>`
        }
      </div>
      <div id="v2-explore-body"></div>
    </div>
  `;

  const body = canvas.querySelector("#v2-explore-body");

  canvas.querySelectorAll("[data-jp-top]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (body?.flushNotebook && !(await body.flushNotebook())) return;
      body?.disposeNotebook?.();
      v2.jupyterTab = btn.dataset.jpTop;
      void renderJupyterWorkbench(canvas, navigate);
    });
  });

  if (tab === "lab") {
    const managed = usesServerLab();
    const frame = prepareLab(canvas);
    if (!managed && frame.getAttribute("src") !== labPath) frame.src = labPath;
    body.classList.add("lab-route");
    const full = canvas.querySelector("#lab-fullscreen");
    if (full) {
      full.hidden = !document.fullscreenEnabled;
      full.onclick = () => frame.requestFullscreen().catch((err) => toast(err.message, true));
    }
    if (managed && body.isConnected) {
      mountServerLab(canvas, frame, Boolean(v2.bootstrap?.demoLabEnabled));
    }
  } else if (tab === "classic") {
    let subUrl = classicPath;
    const paintClassic = () => {
      body.innerHTML = `
        <section class="v2-card v2-card-compact v2-between" style="margin-bottom:10px;flex-wrap:wrap;gap:8px">
          <div class="v2-row" style="gap:6px">
            <button type="button" class="v2-btn v2-btn-sm ${subUrl === classicPath ? "v2-btn-primary" : ""}" data-cl-url="${esc(classicPath)}">Classic Notebook</button>
            <button type="button" class="v2-btn v2-btn-sm ${subUrl.includes("/consoles/") ? "v2-btn-primary" : ""}" data-cl-url="${esc(jupyterBase + "/consoles/index.html")}">IPython Console</button>
            <button type="button" class="v2-btn v2-btn-sm ${subUrl.includes("/repl/") ? "v2-btn-primary" : ""}" data-cl-url="${esc(jupyterBase + "/repl/index.html?kernel=python&toolbar=1")}">Interactive REPL</button>
            <button type="button" class="v2-btn v2-btn-sm ${subUrl.includes("/tree/") && subUrl !== classicPath ? "v2-btn-primary" : ""}" data-cl-url="${esc(jupyterBase + "/tree/index.html")}">File Tree</button>
          </div>
          <a class="v2-btn v2-btn-sm" href="${esc(subUrl)}" target="_blank" rel="noopener">Open in New Tab ↗</a>
        </section>
        <div class="v2-jp-frame-wrap">
          <iframe class="v2-jp-iframe" src="${esc(subUrl)}" title="Classic Jupyter Environment"></iframe>
        </div>
      `;
      body.querySelectorAll("[data-cl-url]").forEach((b) => {
        b.addEventListener("click", () => {
          subUrl = b.dataset.clUrl;
          paintClassic();
        });
      });
    };
    paintClassic();
  } else {
    await mountDatabricksNotebooks(body, navigate);
  }
}

export async function mountDatabricksNotebooks(host, navigate) {
  host.disposeNotebook?.();

  const [nbRes, cmEditor] = await Promise.all([
    api("/api/forge/notebooks").catch(() => ({ notebooks: [] })),
    getCodeMirrorFactory()
  ]);
  const notebooks = nbRes.notebooks || [];
  const restricted = demoRestrictionReason("admin_mutation");

  if (!v2.selectedNotebookId || !notebooks.some((n) => n.id === v2.selectedNotebookId)) {
    v2.selectedNotebookId = notebooks[0]?.id || null;
  }
  const activeNb = notebooks.find((n) => n.id === v2.selectedNotebookId) || null;
  if (activeNb && !widgetsByNotebook.has(activeNb.id)) {
    widgetsByNotebook.set(activeNb.id, { region: "DACH", limit: "25" });
  }
  const widgets = activeNb ? widgetsByNotebook.get(activeNb.id) : {};

  const [kernelStatus, cpRes] = activeNb
    ? await Promise.all([
        api(`/api/forge/notebooks/${encodeURIComponent(activeNb.id)}/kernel/variables`).catch(() => ({
          executionCount: 0,
          variables: [],
          stateful: false
        })),
        api(`/api/forge/notebooks/${encodeURIComponent(activeNb.id)}/checkpoints`).catch(() => ({
          checkpoints: []
        }))
      ])
    : [{ executionCount: 0, variables: [], stateful: false }, { checkpoints: [] }];

  const kernelVars = kernelStatus.variables || [];
  const checkpoints = cpRes.checkpoints || [];
  const datasets = v2.datasets || [];

  // Track live code edits across CodeMirror 6 instances and fallback textareas
  const codeByCell = new Map((activeNb?.cells || []).map((c) => [c.id, c.code || ""]));
  const cmInstances = new Map();
  let isDirty = false;
  let expectedUpdatedAt = activeNb?.updatedAt;

  const disposeNotebook = () => {
    for (const view of cmInstances.values()) {
      try {
        view.destroy?.();
      } catch {}
    }
    cmInstances.clear();
  };
  host.disposeNotebook = disposeNotebook;

  const collectCells = () => {
    if (!activeNb) return [];
    return (activeNb.cells || []).map((c) => {
      const ta = host.querySelector(`textarea.v2-nb-editor[data-cell="${c.id}"]`);
      const sel = host.querySelector(`.v2-nb-lang[data-cell="${c.id}"]`);
      const latestCode = ta ? ta.value : codeByCell.has(c.id) ? codeByCell.get(c.id) : c.code;
      return {
        ...c,
        language: sel ? sel.value : c.language,
        code: latestCode
      };
    });
  };

  const persistNotebook = async (nextCells, nextTitle) => {
    if (!activeNb || restricted) return activeNb;
    const titleVal = (nextTitle ?? host.querySelector("#v2-nb-title-input")?.value ?? activeNb.title).trim() || activeNb.title;
    const saved = await api("/api/forge/notebooks", {
      method: "POST",
      body: JSON.stringify({
        id: activeNb.id,
        title: titleVal,
        description: activeNb.description || "",
        expectedUpdatedAt,
        cells: nextCells ?? collectCells()
      })
    });
    expectedUpdatedAt = saved.notebook.updatedAt;
    activeNb.updatedAt = saved.notebook.updatedAt;
    activeNb.title = saved.notebook.title;
    activeNb.cells = saved.notebook.cells;
    isDirty = false;
    return saved.notebook;
  };

  host.flushNotebook = async () => {
    if (!activeNb || !isDirty || restricted) return true;
    try {
      await persistNotebook(collectCells());
      return true;
    } catch (err) {
      toast(err.message || "Could not save notebook changes.", true);
      return false;
    }
  };

  const renderInsertDivider = (afterIndex) => `
    <div class="v2-nb-divider">
      <div class="v2-nb-divider-line"></div>
      <div class="v2-nb-divider-btns">
        <button type="button" data-insert-after="${afterIndex}" data-insert-lang="PYTHON">+ %python</button>
        <button type="button" data-insert-after="${afterIndex}" data-insert-lang="DUCKDB">+ %duckdb</button>
        <button type="button" data-insert-after="${afterIndex}" data-insert-lang="SQL">+ %sql</button>
        <button type="button" data-insert-after="${afterIndex}" data-insert-lang="MARKDOWN">+ %md</button>
      </div>
      <div class="v2-nb-divider-line"></div>
    </div>
  `;

  const inspectorBodyHtml = (() => {
    if (!activeNb) return `<p class="v2-desc">Select or create a notebook to inspect kernel variables and checkpoints.</p>`;
    if (activeInspectorPanel === "History") {
      return `
        <div class="v2-between" style="margin:8px 0">
          <strong>Checkpoints (${checkpoints.length})</strong>
          <button type="button" class="v2-btn v2-btn-primary v2-btn-sm" id="v2-nb-checkpoint" ${restricted ? "disabled" : ""}>+ Save Checkpoint</button>
        </div>
        ${
          checkpoints.length
            ? checkpoints
                .map(
                  (cp) => `<details data-inspect>
                    <summary>v${cp.version} · ${esc(cp.label)}</summary>
                    <p>${(cp.cells || []).length} cells · ${esc(cp.createdBy)} · ${esc(new Date(cp.createdAt).toLocaleString())}</p>
                    <button type="button" class="v2-btn v2-btn-sm" id="v2-nb-restore-${cp.version}" data-restore-cp="${cp.version}" ${restricted ? "disabled" : ""}>Restore v${cp.version}</button>
                  </details>`
                )
                .join("")
            : `<p class="v2-desc">No checkpoints yet. Click <strong>+ Save Checkpoint</strong> to snapshot cells &amp; outputs.</p>`
        }
      `;
    }
    if (activeInspectorPanel === "Data") {
      return `
        <p><strong>Governed Dataset → Pandas / DuckDB</strong></p>
        <select id="v2-nb-ds-picker" class="v2-input" style="width:100%;max-width:none;margin-bottom:6px">
          ${
            datasets.length
              ? datasets.map((d) => `<option value="${esc(d.id)}">${esc(d.name)} (${d.rowCount} rows)</option>`).join("")
              : `<option value="">Ontology Objects (ABAC)</option>`
          }
        </select>
        <div>
          <button type="button" class="v2-btn v2-btn-sm" id="v2-nb-inject-df" ${restricted ? "disabled" : ""}>+ veridian.df()</button>
          <button type="button" class="v2-btn v2-btn-sm" id="v2-nb-inject-duck" ${restricted ? "disabled" : ""}>+ %duckdb SQL</button>
        </div>
        <details open style="margin-top:8px">
          <summary>Data Science &amp; ML Recipes</summary>
          <div style="display:flex;flex-direction:column;gap:4px;margin-top:6px">
            ${Object.entries(DATA_SCIENCE_RECIPES)
              .map(
                ([k, r]) =>
                  `<button type="button" class="v2-btn v2-btn-sm" style="text-align:left;justify-content:flex-start" data-inject-recipe="${esc(k)}" ${restricted ? "disabled" : ""}>+ ${esc(r.label)}</button>`
              )
              .join("")}
          </div>
        </details>
      `;
    }
    if (activeInspectorPanel === "Schedule") {
      return `
        <p><strong>Schedule Notebook as Cron Job</strong></p>
        <form id="v2-nb-cron-form" style="display:flex;flex-direction:column;gap:8px;margin-top:6px">
          <label class="v2-field">Job Name
            <input type="text" id="v2-nb-job-name" class="v2-input" style="max-width:none;width:100%" required value="Notebook: ${esc(activeNb.title)}" />
          </label>
          <label class="v2-field">UTC Cron (5-field)
            <input type="text" id="v2-nb-job-cron" class="v2-input" style="max-width:none;width:100%" required value="0 6 * * 1-5" />
          </label>
          <button type="submit" class="v2-btn v2-btn-primary v2-btn-sm" ${restricted ? "disabled" : ""}>⏰ Create Cron Job</button>
        </form>
      `;
    }
    // Default: Variables panel
    return `
      <div class="v2-between" style="margin:8px 0">
        <strong>Kernel Memory (${kernelVars.length})</strong>
        <span class="v2-pill v2-pill-green">In [${kernelStatus.executionCount || 0}]</span>
      </div>
      ${
        kernelVars.length
          ? kernelVars
              .map(
                (v) => `<div class="nb-var">
                  <div class="v2-between">
                    <strong style="color:#0f766e"><code>${esc(v.name)}</code></strong>
                    <span class="v2-pill">${esc(v.type)}${v.shape ? ` · ${esc(v.shape)}` : ""}</span>
                  </div>
                  <pre style="margin:4px 0 0;white-space:pre-wrap">${esc(v.preview || "")}</pre>
                </div>`
              )
              .join("")
          : `<p class="v2-desc">Run a <code>%python</code> cell to inspect live DataFrames, arrays, and models here.</p>`
      }
    `;
  })();

  host.innerHTML = `
    <div class="v2-nb-shell">
      ${restricted ? `<div class="v2-banner">${esc(restricted)}</div>` : ""}

      <!-- Top Enterprise Notebook Command Bar -->
      <section class="v2-card v2-card-compact v2-nb-toolbar">
        <div class="v2-nb-toolbar-left">
          <select id="v2-nb-select" class="v2-input" style="max-width:240px;font-weight:600">
            ${
              notebooks.length
                ? notebooks
                    .map((n) => `<option value="${esc(n.id)}" ${n.id === activeNb?.id ? "selected" : ""}>${esc(n.title)}</option>`)
                    .join("")
                : `<option value="">No notebooks yet</option>`
            }
          </select>
          <button type="button" class="v2-btn v2-btn-sm" id="v2-nb-new" ${restricted ? "disabled" : ""}>+ New Notebook</button>
          <label class="v2-btn v2-btn-sm" style="cursor:pointer;margin:0" title="Import standard Jupyter .ipynb file">
            📥 Import .ipynb
            <input type="file" id="v2-nb-file" accept=".ipynb,application/json" hidden ${restricted ? "disabled" : ""} />
          </label>
          ${activeNb ? `<button type="button" class="v2-btn v2-btn-sm v2-btn-primary" id="v2-nb-run-all" ${restricted ? "disabled" : ""}>▶ Run All</button>` : ""}
          ${activeNb ? `<button type="button" class="v2-btn v2-btn-sm" id="v2-nb-restart-kernel" ${restricted ? "disabled" : ""} title="Clear Python memory & reset counter">↻ Restart Kernel</button>` : ""}
          ${activeNb ? `<button type="button" class="v2-btn v2-btn-sm" id="v2-nb-interrupt" ${restricted ? "disabled" : ""} title="Interrupt running cell">⏹ Interrupt</button>` : ""}
          ${activeNb ? `<button type="button" class="v2-btn v2-btn-sm" id="v2-nb-save" ${restricted ? "disabled" : ""}>Save</button>` : ""}
          ${activeNb ? `<button type="button" class="v2-btn v2-btn-sm" id="v2-nb-clear" ${restricted ? "disabled" : ""}>Clear Outputs</button>` : ""}
          ${activeNb ? `<button type="button" class="v2-btn v2-btn-sm" id="v2-nb-export-ipynb">📤 Export .ipynb</button>` : ""}
          ${activeNb ? `<button type="button" class="v2-btn v2-btn-sm" id="v2-nb-delete" style="color:#b91c1c" ${restricted ? "disabled" : ""}>Delete</button>` : ""}
        </div>
        <div class="v2-nb-toolbar-right">
          <span class="v2-pill v2-pill-green" title="Stateful Python 3.13 + Pandas/Scikit-Learn/Matplotlib + DuckDB v2">● Python 3.13 + DuckDB · In [${kernelStatus.executionCount || 0}]</span>
        </div>
      </section>

      ${
        !activeNb
          ? `<section class="v2-card nb-empty">
               <h3 class="v2-h2">Create or Import an Enterprise Jupyter Notebook</h3>
               <p class="v2-desc">Mix stateful <code>%python</code> (Pandas, NumPy, SciPy, Scikit-Learn, Matplotlib), <code>%duckdb</code>, <code>%sql</code>, and <code>%md</code> cells.</p>
               <button type="button" class="v2-btn v2-btn-primary" id="v2-nb-empty-new" ${restricted ? "disabled" : ""}>+ Create Notebook</button>
             </section>`
          : `
            <section class="v2-card v2-card-compact v2-nb-meta-bar">
              <div class="v2-nb-title-row">
                <input type="text" id="v2-nb-title-input" class="v2-nb-title-input" value="${esc(activeNb.title)}" aria-label="Notebook title" />
                <span class="v2-desc" style="white-space:nowrap">${(activeNb.cells || []).length} cells · Updated ${esc(new Date(activeNb.updatedAt).toLocaleString())}</span>
              </div>
              <div class="v2-nb-widgets-row">
                <span class="v2-nb-widgets-lbl" title="Use \${name} in SQL/DuckDB or dbutils.widgets.get('name') in Python">Widgets:</span>
                ${Object.entries(widgets)
                  .map(
                    ([k, v]) => `
                      <label class="v2-nb-widget-chip">
                        <span>${esc(k)}</span>
                        <input type="text" data-widget-key="${esc(k)}" value="${esc(v)}" />
                        <button type="button" data-widget-del="${esc(k)}" title="Remove widget">×</button>
                      </label>
                    `
                  )
                  .join("")}
                <button type="button" class="v2-nb-widget-add" id="v2-nb-add-widget">+ Widget</button>
              </div>
            </section>

            <div class="nb-layout">
              <div class="v2-nb-cells">
                ${renderInsertDivider(-1)}
                ${(activeNb.cells || [])
                  .map((cell, idx) => {
                    const meta = LANG_META[cell.language] || LANG_META.PYTHON;
                    const isMdPreview = cell.language === "MARKDOWN" && !editingMdCells.has(cell.id);
                    const promptLabel =
                      cell.language === "MARKDOWN"
                        ? `MD ${idx + 1}`
                        : `In [${cell.executionCount != null ? cell.executionCount : " "}]`;
                    return `
                      <article class="v2-nb-cell" data-cell-card="${esc(cell.id)}" style="--cell-accent:${meta.color}">
                        <div class="v2-nb-cell-head">
                          <div class="v2-nb-cell-left">
                            <span class="v2-nb-cmd-num">${esc(promptLabel)}</span>
                            <select class="v2-nb-lang" data-cell="${esc(cell.id)}">
                              <option value="PYTHON" ${cell.language === "PYTHON" ? "selected" : ""}>%python</option>
                              <option value="DUCKDB" ${cell.language === "DUCKDB" ? "selected" : ""}>%duckdb</option>
                              <option value="SQL" ${cell.language === "SQL" ? "selected" : ""}>%sql</option>
                              <option value="MARKDOWN" ${cell.language === "MARKDOWN" ? "selected" : ""}>%md</option>
                            </select>
                          </div>
                          <div class="v2-nb-cell-actions">
                            <button type="button" class="v2-nb-run-btn" data-run-cell="${esc(cell.id)}" title="Run cell (Ctrl+Enter) · Shift+Enter runs & advances" ${restricted ? "disabled" : ""}>▶ Run</button>
                            <button type="button" class="v2-nb-icon-btn" data-move-cell="${esc(cell.id)}" data-dir="-1" title="Move up" ${idx === 0 ? "disabled" : ""}>↑</button>
                            <button type="button" class="v2-nb-icon-btn" data-move-cell="${esc(cell.id)}" data-dir="1" title="Move down" ${idx === activeNb.cells.length - 1 ? "disabled" : ""}>↓</button>
                            <button type="button" class="v2-nb-icon-btn" data-clone-cell="${esc(cell.id)}" title="Duplicate cell">⧉</button>
                            <button type="button" class="v2-nb-icon-btn v2-nb-del-btn" data-del-cell="${esc(cell.id)}" title="Delete cell">×</button>
                          </div>
                        </div>
                        ${
                          isMdPreview
                            ? `<div class="v2-nb-md-view" data-edit-md="${esc(cell.id)}" title="Click to edit Markdown">${renderMarkdownLite(cell.code)}</div>`
                            : cmEditor
                            ? `<div class="v2-nb-cm-host" data-cm-cell="${esc(cell.id)}"></div>`
                            : `<textarea class="v2-nb-editor" data-cell="${esc(cell.id)}" rows="${Math.min(18, Math.max(3, (cell.code || "").split(/\r?\n/).length + 1))}" spellcheck="false" placeholder="Write ${esc(meta.label)} code…">${esc(cell.code)}</textarea>`
                        }
                        ${renderCellOutput(cell)}
                      </article>
                      ${renderInsertDivider(idx)}
                    `;
                  })
                  .join("")}
              </div>

              <!-- Sticky Right Kernel Inspector (Variables · History · Data & ML · Cron) -->
              <aside class="v2-card v2-card-compact nb-inspector" aria-label="Notebook kernel inspector">
                <div class="v2-nb-out-tabs" style="flex-wrap:wrap">
                  <button type="button" class="v2-nb-out-tab ${activeInspectorPanel === "Variables" ? "active" : ""}" data-panel="Variables">Variables (${kernelVars.length})</button>
                  <button type="button" class="v2-nb-out-tab ${activeInspectorPanel === "History" ? "active" : ""}" data-panel="History">History (${checkpoints.length})</button>
                  <button type="button" class="v2-nb-out-tab ${activeInspectorPanel === "Data" ? "active" : ""}" data-panel="Data">Data &amp; ML</button>
                  <button type="button" class="v2-nb-out-tab ${activeInspectorPanel === "Schedule" ? "active" : ""}" data-panel="Schedule">Cron</button>
                </div>
                <div>${inspectorBodyHtml}</div>
              </aside>
            </div>
          `
      }
    </div>
  `;

  // Build SQL autocomplete schema for CodeMirror 6
  const sqlSchema = { ontology_objects: ["id", "object_type_id", "title", "jurisdiction", "classification", "risk_score", "status"] };
  for (const d of datasets) {
    const tbl = (d.id || "").replace(/[^a-zA-Z0-9_]/g, "_");
    if (tbl) sqlSchema[tbl] = Array.isArray(d.schemaColumns) ? d.schemaColumns : [];
  }

  // Switch notebook
  host.querySelector("#v2-nb-select")?.addEventListener("change", async (e) => {
    if (!(await host.flushNotebook())) return;
    v2.selectedNotebookId = e.target.value;
    void mountDatabricksNotebooks(host, navigate);
  });

  // Create new notebook (1 Markdown preview + 2 Code cells => 2 CodeMirror editors initially)
  const createNewNotebook = async () => {
    if (!(await host.flushNotebook())) return;
    const title = prompt("New notebook title:", "Enterprise Python & DuckDB Analysis");
    if (!title || !title.trim()) return;
    try {
      const firstDs = v2.datasets?.[0]?.id;
      const duckSql = firstDs
        ? `SELECT * FROM ${firstDs.replace(/[^a-zA-Z0-9_]/g, "_")} LIMIT \${limit}`
        : `SELECT 'DuckDB v2 Ready' AS engine_status, '\${region}' AS active_region, 1 AS ok`;
      const created = await api("/api/forge/notebooks", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          description: "Enterprise stateful Python 3.13 + DuckDB v2 notebook",
          cells: [
            {
              id: `c-${Date.now()}-1`,
              language: "MARKDOWN",
              code: `# ${title.trim()}\nInteractive **Python 3.13 + DuckDB v2** notebook. Use \`Shift+Enter\` to run & advance, or \`Ctrl+Enter\` to run in place.`
            },
            {
              id: `c-${Date.now()}-2`,
              language: "DUCKDB",
              code: duckSql
            },
            {
              id: `c-${Date.now()}-3`,
              language: "PYTHON",
              code: `import pandas as pd\ndf = veridian.ontology_df()\nprint(f"Visible ontology records: {len(df)}")\ndf.head(10)`
            }
          ]
        })
      });
      v2.selectedNotebookId = created.notebook.id;
      toast(`Created notebook "${title.trim()}".`);
      await renderWorkspaceTree(navigate, true);
      await mountDatabricksNotebooks(host, navigate);
    } catch (err) {
      toast(err.message || "Could not create notebook", true);
    }
  };

  host.querySelector("#v2-nb-new")?.addEventListener("click", () => void createNewNotebook());
  host.querySelector("#v2-nb-empty-new")?.addEventListener("click", () => void createNewNotebook());

  if (v2.createNewNotebookDraft) {
    v2.createNewNotebookDraft = false;
    if (!restricted) {
      void createNewNotebook();
      return;
    }
  }

  // Import .ipynb via #v2-nb-file
  const fileInput = host.querySelector("#v2-nb-file");
  fileInput?.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    try {
      await host.flushNotebook();
      const text = await file.text();
      const baseTitle = file.name.replace(/\.ipynb$/i, "").replace(/[_-]+/g, " ");
      const res = await api("/api/forge/notebooks/import-ipynb", {
        method: "POST",
        body: JSON.stringify({ ipynb: text, title: baseTitle })
      });
      v2.selectedNotebookId = res.notebook.id;
      toast(`Imported "${res.notebook.title}" (${res.notebook.cells.length} cells).`);
      await renderWorkspaceTree(navigate, true);
      await mountDatabricksNotebooks(host, navigate);
    } catch (err) {
      toast(err.message || "Failed to import .ipynb", true);
    } finally {
      fileInput.value = "";
    }
  });

  if (!activeNb) return;

  // Run single cell supporting "stay" (Ctrl+Enter), "next" (Shift+Enter), and "insert" (Alt+Enter)
  const runSingleCell = async (cellId, modeAction = "stay") => {
    const card = host.querySelector(`[data-cell-card="${cellId}"]`);
    const runBtn = host.querySelector(`[data-run-cell="${cellId}"]`);
    card?.classList.add("nb-running");
    if (runBtn) runBtn.disabled = true;

    try {
      const currentCells = collectCells();
      await persistNotebook(currentCells);

      const execRes = await api(
        `/api/forge/notebooks/${encodeURIComponent(activeNb.id)}/cells/${encodeURIComponent(cellId)}/run`,
        {
          method: "POST",
          body: JSON.stringify({ widgets, expectedUpdatedAt })
        }
      );
      expectedUpdatedAt = execRes.notebook.updatedAt;
      activeNb.updatedAt = execRes.notebook.updatedAt;
      activeNb.cells = execRes.notebook.cells;
      editingMdCells.delete(cellId);

      if (modeAction === "insert" || modeAction === "next") {
        const latestCells = [...execRes.notebook.cells];
        const idx = latestCells.findIndex((c) => c.id === cellId);
        const nextEditable = latestCells.slice(idx + 1).find((c) => c.language !== "MARKDOWN" || editingMdCells.has(c.id));
        if (modeAction === "insert" || !nextEditable) {
          const newId = `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
          const curLang = latestCells[idx]?.language || "PYTHON";
          latestCells.splice(idx + 1, 0, {
            id: newId,
            language: curLang === "MARKDOWN" ? "PYTHON" : curLang,
            code: ""
          });
          await persistNotebook(latestCells);
          pendingFocusCellId = newId;
        } else {
          pendingFocusCellId = nextEditable.id;
        }
      } else {
        pendingFocusCellId = cellId;
      }

      await mountDatabricksNotebooks(host, navigate);
    } catch (err) {
      toast(err.message, true);
      await mountDatabricksNotebooks(host, navigate);
    }
  };

  // Mount CodeMirror 6 editors if bundle loaded
  if (cmEditor) {
    for (const cell of activeNb.cells || []) {
      const cmHost = host.querySelector(`[data-cm-cell="${cell.id}"]`);
      if (!cmHost) continue;
      const view = cmEditor(cmHost, cell, {
        schema: sqlSchema,
        variables: kernelVars.map((v) => v.name),
        readOnly: Boolean(restricted),
        change: (nextCode) => {
          codeByCell.set(cell.id, nextCode);
          isDirty = true;
        },
        run: (action) => {
          void runSingleCell(cell.id, action);
        },
        save: () => {
          void persistNotebook(collectCells()).then(() => toast("Notebook saved."));
        }
      });
      cmInstances.set(cell.id, view);
    }
  } else {
    // Fallback textarea bindings
    host.querySelectorAll("textarea.v2-nb-editor").forEach((ta) => {
      ta.addEventListener("input", () => {
        codeByCell.set(ta.dataset.cell, ta.value);
        isDirty = true;
      });
      ta.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && e.shiftKey) {
          e.preventDefault();
          if (!restricted) void runSingleCell(ta.dataset.cell, "next");
        } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          if (!restricted) void runSingleCell(ta.dataset.cell, "stay");
        } else if (e.key === "Enter" && e.altKey) {
          e.preventDefault();
          if (!restricted) void runSingleCell(ta.dataset.cell, "insert");
        }
      });
    });
  }

  // Restore focus after Shift+Enter / Ctrl+Enter cell execution
  if (pendingFocusCellId) {
    const focusId = pendingFocusCellId;
    pendingFocusCellId = null;
    const cmView = cmInstances.get(focusId);
    if (cmView?.focus) {
      cmView.focus();
    } else {
      host.querySelector(`textarea.v2-nb-editor[data-cell="${focusId}"]`)?.focus();
    }
  }

  // Title & Language changes mark dirty
  host.querySelector("#v2-nb-title-input")?.addEventListener("input", () => {
    isDirty = true;
  });
  host.querySelectorAll(".v2-nb-lang").forEach((sel) => {
    sel.addEventListener("change", async () => {
      isDirty = true;
      await persistNotebook(collectCells());
      await mountDatabricksNotebooks(host, navigate);
    });
  });

  // Inspector panel tabs
  host.querySelectorAll("[data-panel]").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeInspectorPanel = btn.dataset.panel;
      void mountDatabricksNotebooks(host, navigate);
    });
  });

  // Save Checkpoint (#v2-nb-checkpoint) & Restore (#v2-nb-restore-N)
  host.querySelector("#v2-nb-checkpoint")?.addEventListener("click", async () => {
    try {
      await persistNotebook(collectCells());
      await api(`/api/forge/notebooks/${encodeURIComponent(activeNb.id)}/checkpoints`, {
        method: "POST",
        body: JSON.stringify({ expectedUpdatedAt })
      });
      toast("Saved notebook checkpoint.");
      await mountDatabricksNotebooks(host, navigate);
    } catch (err) {
      toast(err.message, true);
    }
  });

  host.querySelectorAll("[data-restore-cp]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        const ver = btn.dataset.restoreCp;
        await api(`/api/forge/notebooks/${encodeURIComponent(activeNb.id)}/checkpoints/${ver}/restore`, {
          method: "POST",
          body: JSON.stringify({ expectedUpdatedAt })
        });
        isDirty = false;
        toast(`Restored checkpoint v${ver}.`);
        await mountDatabricksNotebooks(host, navigate);
      } catch (err) {
        toast(err.message, true);
      }
    });
  });

  // Data & ML Recipe Injection in Inspector
  const appendCellAndSave = async (language, code) => {
    try {
      const cells = collectCells();
      const newId = `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
      cells.push({ id: newId, language, code });
      await persistNotebook(cells);
      pendingFocusCellId = newId;
      await mountDatabricksNotebooks(host, navigate);
    } catch (err) {
      toast(err.message, true);
    }
  };

  host.querySelector("#v2-nb-inject-df")?.addEventListener("click", () => {
    const dsId = host.querySelector("#v2-nb-ds-picker")?.value || "";
    const code = dsId
      ? `import pandas as pd\ndf = veridian.df(${JSON.stringify(dsId)})\nprint(f"Loaded '{dsId}' -> {df.shape}")\ndf.head(15)`
      : `import pandas as pd\ndf = veridian.ontology_df()\ndf.head(15)`;
    void appendCellAndSave("PYTHON", code);
  });

  host.querySelector("#v2-nb-inject-duck")?.addEventListener("click", () => {
    const dsId = host.querySelector("#v2-nb-ds-picker")?.value || "ontology_objects";
    const tbl = dsId.replace(/[^a-zA-Z0-9_]/g, "_");
    void appendCellAndSave("DUCKDB", `SELECT * FROM ${tbl} LIMIT \${limit}`);
  });

  host.querySelectorAll("[data-inject-recipe]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const r = DATA_SCIENCE_RECIPES[btn.dataset.injectRecipe];
      if (!r) return;
      const dsId = host.querySelector("#v2-nb-ds-picker")?.value || "";
      void appendCellAndSave(r.language, r.buildCode(dsId));
    });
  });

  // Cron schedule submission in Inspector
  host.querySelector("#v2-nb-cron-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await persistNotebook(collectCells());
      const name = host.querySelector("#v2-nb-job-name").value.trim();
      const scheduleCron = host.querySelector("#v2-nb-job-cron").value.trim();
      await api("/api/forge/jobs", {
        method: "POST",
        body: JSON.stringify({
          name,
          description: `Scheduled execution of notebook '${activeNb.title}'`,
          enabled: true,
          scheduleCron,
          tasks: [
            {
              id: "step-1",
              name: `Run ${activeNb.title}`,
              kind: "NOTEBOOK_RUN",
              dependsOn: [],
              notebookId: activeNb.id,
              widgets,
              retries: 1,
              onError: "FAIL_FAST"
            }
          ]
        })
      });
      toast(`Scheduled Cron job "${name}" (${scheduleCron}).`);
    } catch (err) {
      toast(err.message, true);
    }
  });

  // Widgets bindings
  host.querySelectorAll("[data-widget-key]").forEach((inp) => {
    inp.addEventListener("input", () => {
      widgets[inp.dataset.widgetKey] = inp.value;
    });
  });
  host.querySelectorAll("[data-widget-del]").forEach((btn) => {
    btn.addEventListener("click", () => {
      delete widgets[btn.dataset.widgetDel];
      void mountDatabricksNotebooks(host, navigate);
    });
  });
  host.querySelector("#v2-nb-add-widget")?.addEventListener("click", () => {
    const name = prompt("Widget parameter name (e.g. region, min_revenue):");
    if (!name || !/^[a-zA-Z0-9_.-]+$/.test(name.trim())) return;
    widgets[name.trim()] = "";
    void mountDatabricksNotebooks(host, navigate);
  });

  // Restart & Interrupt Kernel
  host.querySelector("#v2-nb-restart-kernel")?.addEventListener("click", async () => {
    try {
      await api(`/api/forge/notebooks/${encodeURIComponent(activeNb.id)}/kernel/restart`, {
        method: "POST",
        body: "{}"
      });
      toast("Kernel restarted and memory cleared.");
      await mountDatabricksNotebooks(host, navigate);
    } catch (err) {
      toast(err.message, true);
    }
  });

  host.querySelector("#v2-nb-interrupt")?.addEventListener("click", async () => {
    try {
      const res = await api(`/api/forge/notebooks/${encodeURIComponent(activeNb.id)}/kernel/interrupt`, {
        method: "POST",
        body: "{}"
      });
      toast(res.interrupted ? "Interrupted running kernel execution." : "Kernel is already idle.");
    } catch (err) {
      toast(err.message, true);
    }
  });

  // Save, Delete, Export, Clear, Run All
  host.querySelector("#v2-nb-save")?.addEventListener("click", async () => {
    try {
      await persistNotebook(collectCells());
      toast("Notebook saved.");
      await renderWorkspaceTree(navigate, true);
      await mountDatabricksNotebooks(host, navigate);
    } catch (err) {
      toast(err.message, true);
    }
  });

  host.querySelector("#v2-nb-delete")?.addEventListener("click", async () => {
    if (!confirm(`Delete notebook "${activeNb.title}"?`)) return;
    try {
      isDirty = false;
      await api(`/api/forge/notebooks/${encodeURIComponent(activeNb.id)}`, {
        method: "DELETE",
        body: JSON.stringify({ expectedUpdatedAt })
      });
      v2.selectedNotebookId = null;
      toast(`Deleted "${activeNb.title}".`);
      await renderWorkspaceTree(navigate, true);
      await mountDatabricksNotebooks(host, navigate);
    } catch (err) {
      toast(err.message, true);
    }
  });

  host.querySelector("#v2-nb-export-ipynb")?.addEventListener("click", async () => {
    try {
      await host.flushNotebook();
      await downloadServerIpynb(activeNb.id, activeNb);
      toast("Downloaded Jupyter .ipynb file.");
    } catch (err) {
      toast(err.message, true);
    }
  });

  host.querySelector("#v2-nb-clear")?.addEventListener("click", async () => {
    try {
      const cleared = collectCells().map((c) => ({
        ...c,
        lastOutput: undefined,
        lastDurationMs: undefined,
        lastStatus: undefined,
        executionCount: undefined,
        richOutputs: undefined
      }));
      await persistNotebook(cleared);
      toast("Cleared all cell outputs.");
      await mountDatabricksNotebooks(host, navigate);
    } catch (err) {
      toast(err.message, true);
    }
  });

  host.querySelector("#v2-nb-run-all")?.addEventListener("click", async () => {
    const btn = host.querySelector("#v2-nb-run-all");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Running…";
    }
    try {
      await persistNotebook(collectCells());
      const res = await api(`/api/forge/notebooks/${encodeURIComponent(activeNb.id)}/run-all`, {
        method: "POST",
        body: JSON.stringify({ widgets, expectedUpdatedAt })
      });
      expectedUpdatedAt = res.notebook.updatedAt;
      editingMdCells.clear();
      toast(`Run All finished: ${res.summary.succeeded}/${res.summary.total} succeeded (${res.summary.totalDurationMs} ms).`);
      await mountDatabricksNotebooks(host, navigate);
    } catch (err) {
      toast(err.message, true);
      await mountDatabricksNotebooks(host, navigate);
    }
  });

  host.querySelectorAll("[data-run-cell]").forEach((btn) => {
    btn.addEventListener("click", () => void runSingleCell(btn.dataset.runCell, "stay"));
  });

  host.querySelectorAll("[data-edit-md]").forEach((el) => {
    el.addEventListener("click", () => {
      editingMdCells.add(el.dataset.editMd);
      void mountDatabricksNotebooks(host, navigate);
    });
  });

  host.querySelectorAll("[data-insert-after]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const afterIdx = Number(btn.dataset.insertAfter);
      const lang = btn.dataset.insertLang || "PYTHON";
      const cells = collectCells();
      const newCell = {
        id: `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        language: lang,
        code:
          lang === "MARKDOWN"
            ? "## Analysis Notes\nAdd notes here…"
            : lang === "PYTHON"
            ? "df = veridian.ontology_df()\ndf.head()"
            : "SELECT * FROM ontology_objects LIMIT 25"
      };
      if (lang === "MARKDOWN") editingMdCells.add(newCell.id);
      cells.splice(afterIdx + 1, 0, newCell);
      try {
        await persistNotebook(cells);
        pendingFocusCellId = newCell.id;
        await mountDatabricksNotebooks(host, navigate);
      } catch (err) {
        toast(err.message, true);
      }
    });
  });

  host.querySelectorAll("[data-move-cell]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const cells = collectCells();
      const idx = cells.findIndex((c) => c.id === btn.dataset.moveCell);
      const target = idx + Number(btn.dataset.dir);
      if (idx < 0 || target < 0 || target >= cells.length) return;
      [cells[idx], cells[target]] = [cells[target], cells[idx]];
      try {
        await persistNotebook(cells);
        await mountDatabricksNotebooks(host, navigate);
      } catch (err) {
        toast(err.message, true);
      }
    });
  });

  host.querySelectorAll("[data-clone-cell]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const cells = collectCells();
      const idx = cells.findIndex((c) => c.id === btn.dataset.cloneCell);
      if (idx < 0) return;
      const copy = {
        ...cells[idx],
        id: `c-${Date.now().toString(36)}`,
        lastOutput: undefined,
        lastStatus: undefined,
        executionCount: undefined,
        richOutputs: undefined
      };
      cells.splice(idx + 1, 0, copy);
      try {
        await persistNotebook(cells);
        await mountDatabricksNotebooks(host, navigate);
      } catch (err) {
        toast(err.message, true);
      }
    });
  });

  host.querySelectorAll("[data-del-cell]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const cells = collectCells().filter((c) => c.id !== btn.dataset.delCell);
      try {
        await persistNotebook(cells);
        await mountDatabricksNotebooks(host, navigate);
      } catch (err) {
        toast(err.message, true);
      }
    });
  });

  // DataFrame interactive controls
  host.querySelectorAll("[data-df-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      outputTabByCell.set(btn.dataset.dfKey, btn.dataset.dfTab);
      void mountDatabricksNotebooks(host, navigate);
    });
  });

  host.querySelectorAll("[data-df-sort]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.dfSort;
      const col = btn.dataset.dfCol;
      const cur = dfSortByKey.get(key);
      dfSortByKey.set(key, { col, asc: cur?.col === col ? !cur.asc : true });
      void mountDatabricksNotebooks(host, navigate);
    });
  });

  host.querySelectorAll("[data-df-filter]").forEach((inp) => {
    inp.addEventListener("change", () => {
      dfFilterByKey.set(inp.dataset.dfFilter, inp.value);
      void mountDatabricksNotebooks(host, navigate);
    });
  });

  host.querySelectorAll("[data-df-csv]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const [cellId, idxStr] = btn.dataset.dfCsv.split(":");
      const cell = (activeNb.cells || []).find((c) => c.id === cellId);
      if (!cell) return;
      const ro = cell.richOutputs?.[Number(idxStr)] || parseTabularOutput(cell.lastOutput);
      if (!ro || !Array.isArray(ro.rows)) return;
      const cols = ro.columns?.length ? ro.columns : Object.keys(ro.rows[0] || {});
      downloadRowsAsCsv(cols, ro.rows, `${activeNb.id}-${cellId}.csv`);
      toast("Downloaded DataFrame CSV.");
    });
  });
}
