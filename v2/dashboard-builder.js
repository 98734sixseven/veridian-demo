// Veridian Studio v2 — No-Code Dashboard & Page Builder
import { mountTileChart } from "../report-charts.js";
import {
  api,
  esc,
  evaluateTargetStatus,
  formatMetricValue,
  getMetricPolarity,
  renderPolarityGaugeSvg,
  setMetricPolarity,
  toast,
  v2
} from "./core.js";
import { getFavoriteDashboardIds, toggleFavoriteDashboard } from "./dashboards-library.js?v=1";

const ROW_H = 52;
const GAP = 12;
const COLS = 12;

export const NON_DATA_WIDGETS = new Set(["MARKDOWN", "IMAGE", "FILTER", "BUTTON", "HERO", "DIVIDER", "EMBED"]);

const CHART_OPTIONS = [
  ["KPI", "KPI"],
  ["GAUGE", "Gauge"],
  ["BAR", "Bar"],
  ["COLUMN", "Column"],
  ["LINE", "Line"],
  ["AREA", "Area"],
  ["PIE", "Pie"],
  ["DONUT", "Donut"],
  ["STACKED_BAR", "Stacked"],
  ["GROUPED_BAR", "Grouped"],
  ["COMBO", "Combo"],
  ["WATERFALL", "Waterfall"],
  ["SCATTER", "Scatter"],
  ["TABLE", "Table"],
  ["PIVOT", "Pivot"]
];

const GRAINS = ["CATEGORY", "DAY", "WEEK", "MONTH", "QUARTER", "YEAR"];
const WINDOWS = [
  ["NONE", "None"],
  ["RUNNING_TOTAL", "Running total"],
  ["PCT_OF_TOTAL", "% of total"],
  ["POP_PCT", "Period over period %"],
  ["RANK", "Rank"]
];

export const THEME_PRESETS = {
  clean: {
    name: "Clean Light",
    preset: "clean",
    canvasBg: "#f6f7f9",
    cardBg: "#ffffff",
    accentColor: "#2272b4",
    borderRadius: 6,
    gridLines: true
  },
  veridian: {
    name: "Veridian Emerald",
    preset: "veridian",
    canvasBg: "#f4f7f6",
    cardBg: "#ffffff",
    accentColor: "#047857",
    borderRadius: 10,
    gridLines: true
  },
  slate: {
    name: "Executive Slate",
    preset: "slate",
    canvasBg: "#eef2f6",
    cardBg: "#ffffff",
    accentColor: "#1e293b",
    borderRadius: 8,
    gridLines: true
  },
  editorial: {
    name: "Warm Editorial",
    preset: "editorial",
    canvasBg: "#faf8f5",
    cardBg: "#ffffff",
    accentColor: "#b45309",
    borderRadius: 12,
    gridLines: false
  },
  midnight: {
    name: "Midnight Dark",
    preset: "midnight",
    canvasBg: "#0f172a",
    cardBg: "#1e293b",
    accentColor: "#38bdf8",
    borderRadius: 10,
    gridLines: true
  }
};

const WORKSPACE_IMAGES = [
  {
    label: "Veridian Analytics Banner",
    url:
      "data:image/svg+xml;utf8," +
      encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 320"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#047857"/><stop offset="100%" stop-color="#0f172a"/></linearGradient></defs><rect width="800" height="320" fill="url(#g)"/><circle cx="670" cy="80" r="140" fill="rgba(255,255,255,0.06)"/><circle cx="720" cy="260" r="110" fill="rgba(16,185,129,0.16)"/><text x="52" y="135" fill="#a7f3d0" font-family="Inter,sans-serif" font-size="16" font-weight="600" letter-spacing="2">VERIDIAN ENTERPRISE BI</text><text x="52" y="185" fill="#ffffff" font-family="Inter,sans-serif" font-size="38" font-weight="700">Executive Operations Hub</text><text x="52" y="222" fill="#cbd5e1" font-family="Inter,sans-serif" font-size="16">Real-time KPIs, forecasts, and governed semantic metrics</text></svg>`
      )
  },
  {
    label: "Supply Chain Network",
    url:
      "data:image/svg+xml;utf8," +
      encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 320"><defs><linearGradient id="g2" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1d4ed8"/><stop offset="100%" stop-color="#0891b2"/></linearGradient></defs><rect width="800" height="320" fill="url(#g2)"/><path d="M80 230 Q 240 90 420 175 T 730 110" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="4" stroke-dasharray="8 8"/><circle cx="80" cy="230" r="10" fill="#fff"/><circle cx="420" cy="175" r="12" fill="#38bdf8" stroke="#fff" stroke-width="3"/><circle cx="730" cy="110" r="10" fill="#fff"/><text x="52" y="88" fill="#e0f2fe" font-family="Inter,sans-serif" font-size="28" font-weight="700">Global Logistics &amp; Flow</text></svg>`
      )
  },
  {
    label: "Minimal Brand Mark",
    url:
      "data:image/svg+xml;utf8," +
      encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 240"><rect width="400" height="240" fill="#f8fafc"/><rect x="155" y="45" width="90" height="90" rx="20" fill="#ecfdf5" stroke="#a7f3d0" stroke-width="2"/><path d="M178 72 L200 112 L222 72" fill="none" stroke="#047857" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><text x="200" y="176" text-anchor="middle" fill="#0f172a" font-family="Inter,sans-serif" font-size="22" font-weight="700">Veridian Studio</text><text x="200" y="198" text-anchor="middle" fill="#64748b" font-family="Inter,sans-serif" font-size="12">EU Sovereign Analytics</text></svg>`
      )
  }
];

function nowStamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function renderMdSimple(md) {
  return esc(md || "")
    .replace(/^### (.+)$/gm, "<h4 style='margin:4px 0'>$1</h4>")
    .replace(/^## (.+)$/gm, "<h3 style='margin:6px 0'>$1</h3>")
    .replace(/^# (.+)$/gm, "<h2 style='margin:6px 0'>$1</h2>")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/^- (.+)$/gm, "• $1")
    .replace(/\n/g, "<br>");
}

export function ensureTileLayouts(tiles, defaultPage = "Untitled page") {
  const pageCursors = new Map();
  return (tiles || []).map((t) => {
    const page = t.page || defaultPage;
    const w = Math.max(2, Math.min(COLS, t.layout?.w ?? t.colSpan ?? (t.width === "FULL" ? 12 : 6)));
    const defaultH =
      t.chart === "DIVIDER"
        ? 1
        : t.chart === "BUTTON" || t.chart === "FILTER"
        ? 2
        : t.chart === "MARKDOWN"
        ? 3
        : t.chart === "KPI"
        ? 3
        : t.chart === "HERO"
        ? 4
        : 6;
    if (t.layout && Number.isInteger(t.layout.x) && Number.isInteger(t.layout.y)) {
      const x = Math.max(0, Math.min(COLS - w, t.layout.x));
      const y = Math.max(0, t.layout.y);
      const h = Math.max(1, Math.min(30, t.layout.h || defaultH));
      const cur = pageCursors.get(page) || { x: 0, y: 0, rowMaxH: 0 };
      if (y + h > cur.y) {
        pageCursors.set(page, { x: 0, y: y + h, rowMaxH: 0 });
      }
      return { ...t, page, colSpan: w, layout: { ...t.layout, x, y, w, h } };
    }
    const cur = pageCursors.get(page) || { x: 0, y: 0, rowMaxH: 0 };
    if (cur.x + w > COLS) {
      cur.y += cur.rowMaxH || defaultH;
      cur.x = 0;
      cur.rowMaxH = 0;
    }
    const layout = { x: cur.x, y: cur.y, w, h: defaultH };
    cur.x += w;
    cur.rowMaxH = Math.max(cur.rowMaxH, defaultH);
    pageCursors.set(page, cur);
    return { ...t, page, colSpan: w, layout };
  });
}

export function applyWidgetStyle(el, style = {}) {
  if (!el || !style) return;
  if (style.bg) el.style.background = style.bg;
  if (style.textColor) el.style.color = style.textColor;
  if (style.borderColor) el.style.borderColor = style.borderColor;
  if (style.borderRadius != null) el.style.borderRadius = `${style.borderRadius}px`;
  if (style.shadow === "none") el.style.boxShadow = "none";
  else if (style.shadow === "md") el.style.boxShadow = "0 10px 24px rgba(15,23,42,0.10)";
}

/**
 * Renders static / no-code widget content (used in BOTH Published Reader Mode and Builder).
 */
export function renderStaticWidgetContent(host, tile, opts = {}) {
  const { interactive = false, onNavigatePage, onNavigateRoute, onApplyFilter, activeFilter = "" } = opts;
  const st = tile.style || {};
  const align = st.align || "left";
  const textSizeClass = `db-text-${st.fontSize || "md"}`;

  if (tile.chart === "MARKDOWN") {
    host.innerHTML = `<div class="${textSizeClass}" style="text-align:${align};line-height:1.6;width:100%">${renderMdSimple(tile.markdown || tile.title || "")}</div>`;
    return;
  }

  if (tile.chart === "IMAGE") {
    if (tile.imageUrl) {
      const fit = st.fit || "contain";
      const imgTag = `<img src="${esc(tile.imageUrl)}" alt="${esc(tile.title || "Image")}" class="db-image-render" style="object-fit:${fit};border-radius:${st.borderRadius ?? 4}px" />`;
      host.innerHTML = tile.linkUrl && interactive
        ? `<a href="${esc(tile.linkUrl)}" target="_blank" rel="noopener" style="display:block;width:100%;height:100%">${imgTag}</a>`
        : imgTag;
    } else {
      host.innerHTML = `<div class="db-empty-viz">No image configured</div>`;
    }
    return;
  }

  if (tile.chart === "HERO") {
    const bg = st.bg || "linear-gradient(135deg, #0f172a 0%, #1e3a5f 60%, #047857 100%)";
    const color = st.textColor || "#ffffff";
    host.innerHTML = `<div class="db-hero-box" style="background:${esc(bg)};color:${esc(color)};text-align:${align};align-items:${align === "center" ? "center" : align === "right" ? "flex-end" : "flex-start"}">
      <div style="font-size:24px;font-weight:800;letter-spacing:-0.02em;line-height:1.2">${esc(tile.title || "Welcome to Your Dashboard")}</div>
      ${tile.description ? `<div style="font-size:14px;opacity:0.86;max-width:640px">${esc(tile.description)}</div>` : ""}
      ${
        tile.buttonLabel
          ? `<button type="button" class="db-cta-btn" data-hero-cta="1" style="margin-top:6px;background:${esc(st.accentColor || "#ffffff")};color:${st.accentColor ? "#ffffff" : "#0f172a"}">${esc(tile.buttonLabel)}</button>`
          : ""
      }
    </div>`;
    if (interactive) {
      host.querySelector("[data-hero-cta]")?.addEventListener("click", () => {
        if (tile.buttonAction === "PAGE" && tile.buttonTarget) onNavigatePage?.(tile.buttonTarget);
        else if (tile.buttonAction === "ROUTE" && tile.buttonTarget) onNavigateRoute?.(tile.buttonTarget);
        else if (tile.buttonAction === "URL" && tile.buttonTarget) window.open(tile.buttonTarget, "_blank", "noopener");
      });
    }
    return;
  }

  if (tile.chart === "BUTTON") {
    const accent = st.accentColor || "var(--db-accent, #2272b4)";
    const variant = st.variant || "primary";
    const btnStyle =
      variant === "outline"
        ? `background:transparent;color:${accent};border-color:${accent}`
        : variant === "secondary"
        ? `background:#f1f5f9;color:#0f172a;border-color:#cbd5e1`
        : variant === "ghost"
        ? `background:transparent;color:${accent};border-color:transparent`
        : `background:${accent};color:#ffffff;border-color:${accent}`;
    host.innerHTML = `<div class="db-cta-wrap" style="justify-content:${align === "center" ? "center" : align === "right" ? "flex-end" : "flex-start"}">
      <button type="button" class="db-cta-btn" data-cta-btn="1" style="${btnStyle}">${esc(tile.buttonLabel || tile.title || "Action")}</button>
    </div>`;
    if (interactive) {
      host.querySelector("[data-cta-btn]")?.addEventListener("click", () => {
        if (tile.buttonAction === "PAGE" && tile.buttonTarget) onNavigatePage?.(tile.buttonTarget);
        else if (tile.buttonAction === "ROUTE" && tile.buttonTarget) onNavigateRoute?.(tile.buttonTarget);
        else if (tile.buttonAction === "FILTER") onApplyFilter?.(tile.buttonTarget || null);
        else if (tile.buttonAction === "URL" && tile.buttonTarget) window.open(tile.buttonTarget, "_blank", "noopener");
      });
    }
    return;
  }

  if (tile.chart === "FILTER") {
    const label = tile.filterConfig?.label || tile.title || "Filter";
    host.innerHTML = `<div style="display:flex;flex-direction:column;gap:5px;justify-content:center;height:100%">
      <label style="font-size:11.5px;font-weight:600;color:var(--ink-secondary)">${esc(label)}</label>
      <div style="display:flex;gap:6px">
        <input type="text" class="db-filter-input" value="${esc(activeFilter || tile.filterConfig?.defaultValue || "")}" placeholder="Filter value…" style="flex:1;height:32px;padding:0 10px;border:1px solid #cbd5e1;border-radius:6px;font-size:12.5px" />
        <button type="button" class="db-icon-btn bordered" data-apply-filter="1">Apply</button>
      </div>
    </div>`;
    if (interactive) {
      const input = host.querySelector(".db-filter-input");
      const go = () => onApplyFilter?.(input?.value.trim() || null);
      host.querySelector("[data-apply-filter]")?.addEventListener("click", go);
      input?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") go();
      });
    }
    return;
  }

  if (tile.chart === "DIVIDER") {
    host.innerHTML = `<div style="display:flex;align-items:center;gap:10px;height:100%;width:100%">
      <hr style="flex:1;border:none;border-top:1.5px solid ${esc(st.borderColor || "#cbd5e1")}" />
      ${tile.title && tile.title !== "Divider" ? `<span style="font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.06em;color:#64748b">${esc(tile.title)}</span><hr style="flex:1;border:none;border-top:1.5px solid ${esc(st.borderColor || "#cbd5e1")}" />` : ""}
    </div>`;
    return;
  }

  if (tile.chart === "EMBED") {
    if (tile.linkUrl && /^https?:\/\//i.test(tile.linkUrl)) {
      host.innerHTML = `<iframe src="${esc(tile.linkUrl)}" title="${esc(tile.title || "Embed")}" sandbox="allow-scripts allow-same-origin" style="width:100%;height:100%;border:0;border-radius:4px"></iframe>`;
    } else {
      host.innerHTML = `<div class="db-empty-viz">Configure an https:// URL in the right inspector to embed content.</div>`;
    }
  }
}

export function mountDashboardBuilder(container, ctx) {
  const {
    initialDraft,
    initialEvaluation,
    initialTemplate,
    measures,
    datasets,
    columnsForMeasure,
    onSaveDraft,
    onPublish,
    onExitBuilder,
    onShare,
    onOpenHistory,
    navigate
  } = ctx;

  // Working state
  const draft = structuredClone(initialDraft);
  if (!draft.name) draft.name = `New Dashboard ${nowStamp()}`;
  if (!draft.pages || !draft.pages.length) {
    const derived = [...new Set((draft.tiles || []).map((t) => t.page || "Untitled page"))];
    draft.pages = derived.length ? derived : ["Untitled page"];
  }
  if (!draft.theme) draft.theme = { ...THEME_PRESETS.clean };
  if (!draft.compute) draft.compute = { engine: "AUTO", targetId: "", label: "" };
  draft.tiles = ensureTileLayouts(draft.tiles || [], draft.pages[0]);

  let activeTab = "page"; // "data" | "page"
  let activePage = draft.pages[0];
  let selectedIdx = null; // null shows "Select a widget to configure"
  let inspectorTab = "content"; // "content" | "style" | "layout"
  let settingsOpen = false;
  let activeTool = "select"; // "select"
  let openPopover = null; // null | "more" | "ai" | "pageMenu" | "headerMore"
  let starred = draft.id ? getFavoriteDashboardIds().has(draft.id) : false;
  let dirty = false;
  let evaluation = initialEvaluation || null;
  let activeFilter = null;
  let globalFiltersExpanded = Boolean(draft.filterLabel);
  let previewTimer = null;

  // Undo / Redo history
  const undoStack = [];
  const redoStack = [];
  const pushHistory = () => {
    undoStack.push(JSON.stringify({ name: draft.name, pages: draft.pages, theme: draft.theme, tiles: draft.tiles, filterLabel: draft.filterLabel }));
    if (undoStack.length > 50) undoStack.shift();
    redoStack.length = 0;
    dirty = true;
  };

  function restoreSnapshot(raw) {
    const snap = JSON.parse(raw);
    draft.name = snap.name;
    draft.pages = snap.pages;
    draft.theme = snap.theme;
    draft.tiles = snap.tiles;
    draft.filterLabel = snap.filterLabel;
    if (!draft.pages.includes(activePage)) activePage = draft.pages[0];
    if (selectedIdx !== null && selectedIdx >= draft.tiles.length) selectedIdx = null;
    dirty = true;
    schedulePreview();
    render();
  }

  function undo() {
    if (!undoStack.length) return;
    redoStack.push(JSON.stringify({ name: draft.name, pages: draft.pages, theme: draft.theme, tiles: draft.tiles, filterLabel: draft.filterLabel }));
    restoreSnapshot(undoStack.pop());
  }

  function redo() {
    if (!redoStack.length) return;
    undoStack.push(JSON.stringify({ name: draft.name, pages: draft.pages, theme: draft.theme, tiles: draft.tiles, filterLabel: draft.filterLabel }));
    restoreSnapshot(redoStack.pop());
  }

  function buildCleanSpec() {
    const hasFilterField = draft.tiles.some((t) => Boolean(t.filterField));
    const cleanFilterLabel = hasFilterField ? (draft.filterLabel || "").trim() || "Filter" : "";
    const tilesToSave = draft.tiles.length
      ? draft.tiles
      : [
          {
            title: "Welcome",
            chart: "MARKDOWN",
            width: "FULL",
            colSpan: 12,
            layout: { x: 0, y: 0, w: 12, h: 3 },
            page: activePage,
            view: { group: "", grain: "CATEGORY", secondaryGroup: "", windowCalc: "NONE" },
            filterField: "",
            detailFields: [],
            markdown: "Start building your dashboard using the toolbar below."
          }
        ];

    return {
      name: (draft.name || "Untitled Dashboard").trim(),
      description: (draft.description || "").trim(),
      filterLabel: cleanFilterLabel,
      pages: draft.pages,
      controls: draft.controls || [],
      compute: {
        engine: draft.compute?.engine || "AUTO",
        targetId: draft.compute?.targetId || "",
        label: draft.compute?.label || ""
      },
      theme: {
        preset: draft.theme?.preset || "clean",
        canvasBg: draft.theme?.canvasBg || "#f6f7f9",
        cardBg: draft.theme?.cardBg || "#ffffff",
        accentColor: draft.theme?.accentColor || "#2272b4",
        borderRadius: Number(draft.theme?.borderRadius ?? 6),
        gridLines: Boolean(draft.theme?.gridLines ?? true)
      },
      tiles: tilesToSave.map((t) => {
        const w = Math.max(1, Math.min(12, t.layout?.w ?? t.colSpan ?? 6));
        const h = Math.max(1, Math.min(30, t.layout?.h ?? 5));
        const x = Math.max(0, Math.min(12 - w, t.layout?.x ?? 0));
        const y = Math.max(0, t.layout?.y ?? 0);
        const cleanStyle = t.style
          ? Object.fromEntries(Object.entries(t.style).filter(([, v]) => v !== undefined && v !== ""))
          : undefined;
        return {
          ...(t.measureId ? { measureId: t.measureId, measureVersion: t.measureVersion || 1 } : {}),
          title: (t.title || "Widget").trim(),
          ...(t.description ? { description: t.description } : {}),
          chart: t.chart,
          width: w >= 10 ? "FULL" : "HALF",
          colSpan: w,
          layout: {
            x,
            y,
            w,
            h,
            ...(t.layout?.color && /^#[0-9a-f]{6}$/i.test(t.layout.color) ? { color: t.layout.color } : {})
          },
          page: t.page || activePage,
          view: {
            group: t.view?.group || "",
            grain: t.view?.grain || "CATEGORY",
            secondaryGroup: t.view?.secondaryGroup || "",
            windowCalc: t.view?.windowCalc || "NONE"
          },
          filterField: cleanFilterLabel ? t.filterField || "" : "",
          detailFields: t.detailFields || [],
          markdown: t.markdown || "",
          ...(t.imageUrl ? { imageUrl: t.imageUrl } : {}),
          ...(t.linkUrl ? { linkUrl: t.linkUrl } : {}),
          ...(t.buttonLabel ? { buttonLabel: t.buttonLabel } : {}),
          ...(t.buttonAction ? { buttonAction: t.buttonAction } : {}),
          ...(t.buttonTarget ? { buttonTarget: t.buttonTarget } : {}),
          ...(t.filterConfig ? { filterConfig: t.filterConfig } : {}),
          ...(cleanStyle && Object.keys(cleanStyle).length ? { style: cleanStyle } : {}),
          targetValue: t.targetValue ?? null,
          showForecast: Boolean(t.showForecast),
          showAnomalies: Boolean(t.showAnomalies)
        };
      })
    };
  }

  async function runLivePreview() {
    if (!draft.tiles.some((t) => t.measureId)) {
      evaluation = null;
      return;
    }
    try {
      const spec = buildCleanSpec();
      evaluation = await api("/api/forge/reports/preview", {
        method: "POST",
        body: JSON.stringify(spec)
      });
      if (container.isConnected) mountLiveCharts();
    } catch {
      // Preview silently skips incomplete chart configs until user finishes picking fields
    }
  }

  function schedulePreview(delay = 220) {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => void runLivePreview(), delay);
  }

  function nextFreeY(page) {
    let maxY = 0;
    for (const t of draft.tiles) {
      if ((t.page || draft.pages[0]) === page && t.layout) {
        maxY = Math.max(maxY, t.layout.y + t.layout.h);
      }
    }
    return maxY;
  }

  function addWidget(kind, overrides = {}) {
    pushHistory();
    activeTab = "page";
    settingsOpen = false;
    openPopover = null;
    const y = nextFreeY(activePage);
    let tile;

    if (kind === "VIZ") {
      tile = {
        title: "Widget title",
        description: "",
        chart: "BAR",
        width: "HALF",
        colSpan: 6,
        layout: { x: 0, y, w: 6, h: 6 },
        page: activePage,
        view: { group: "", grain: "CATEGORY", secondaryGroup: "", windowCalc: "NONE" },
        filterField: "",
        detailFields: [],
        markdown: "",
        targetValue: null,
        showForecast: false,
        showAnomalies: false,
        ...overrides
      };
    } else if (kind === "KPI") {
      const m = measures[0];
      tile = {
        ...(m ? { measureId: m.id, measureVersion: m.version } : {}),
        title: m ? m.name : "KPI Metric",
        description: "",
        chart: "KPI",
        width: "HALF",
        colSpan: 4,
        layout: { x: 0, y, w: 4, h: 3 },
        page: activePage,
        view: { group: "", grain: "CATEGORY", secondaryGroup: "", windowCalc: "NONE" },
        filterField: "",
        detailFields: [],
        markdown: "",
        targetValue: m?.targetValue ?? null,
        showForecast: false,
        showAnomalies: false,
        ...overrides
      };
    } else if (kind === "TEXT") {
      tile = {
        title: "Text block",
        chart: "MARKDOWN",
        width: "FULL",
        colSpan: 12,
        layout: { x: 0, y, w: 12, h: 2 },
        page: activePage,
        view: { group: "", grain: "CATEGORY", secondaryGroup: "", windowCalc: "NONE" },
        filterField: "",
        detailFields: [],
        markdown: "Click to edit text — supports **bold**, headings, and notes.",
        style: { fontSize: "md", align: "left" },
        ...overrides
      };
    } else if (kind === "IMAGE") {
      tile = {
        title: "Image",
        chart: "IMAGE",
        width: "HALF",
        colSpan: 6,
        layout: { x: 6, y: Math.max(0, y - 6) === y ? y : y, w: 6, h: 6 },
        page: activePage,
        view: { group: "", grain: "CATEGORY", secondaryGroup: "", windowCalc: "NONE" },
        filterField: "",
        detailFields: [],
        markdown: "",
        imageUrl: "",
        style: { fit: "contain" },
        ...overrides
      };
    } else if (kind === "FILTER") {
      tile = {
        title: "Interactive Filter",
        chart: "FILTER",
        width: "HALF",
        colSpan: 4,
        layout: { x: 0, y, w: 4, h: 2 },
        page: activePage,
        view: { group: "", grain: "CATEGORY", secondaryGroup: "", windowCalc: "NONE" },
        filterField: "",
        detailFields: [],
        markdown: "",
        filterConfig: { field: "", label: draft.filterLabel || "Filter", kind: "SELECT", defaultValue: "" },
        ...overrides
      };
    } else if (kind === "HERO") {
      tile = {
        title: "Executive Operations Overview",
        description: "Live performance metrics, regional breakdown, and AI-powered forecasting.",
        chart: "HERO",
        width: "FULL",
        colSpan: 12,
        layout: { x: 0, y, w: 12, h: 4 },
        page: activePage,
        view: { group: "", grain: "CATEGORY", secondaryGroup: "", windowCalc: "NONE" },
        filterField: "",
        detailFields: [],
        markdown: "",
        buttonLabel: "Explore Data",
        buttonAction: "ROUTE",
        buttonTarget: "explore",
        style: {
          bg: "linear-gradient(135deg, #0f172a 0%, #1e3a5f 55%, #047857 100%)",
          textColor: "#ffffff",
          align: "left",
          padding: "none"
        },
        ...overrides
      };
    } else if (kind === "BUTTON") {
      tile = {
        title: "Button",
        chart: "BUTTON",
        width: "HALF",
        colSpan: 3,
        layout: { x: 0, y, w: 3, h: 2 },
        page: activePage,
        view: { group: "", grain: "CATEGORY", secondaryGroup: "", windowCalc: "NONE" },
        filterField: "",
        detailFields: [],
        markdown: "",
        buttonLabel: "Open SQL Lab →",
        buttonAction: "ROUTE",
        buttonTarget: "explore",
        style: { variant: "primary", align: "center" },
        ...overrides
      };
    } else if (kind === "DIVIDER") {
      tile = {
        title: "Section",
        chart: "DIVIDER",
        width: "FULL",
        colSpan: 12,
        layout: { x: 0, y, w: 12, h: 1 },
        page: activePage,
        view: { group: "", grain: "CATEGORY", secondaryGroup: "", windowCalc: "NONE" },
        filterField: "",
        detailFields: [],
        markdown: "",
        style: { shadow: "none", bg: "transparent", borderColor: "transparent" },
        ...overrides
      };
    }

    if (tile) {
      draft.tiles.push(tile);
      selectedIdx = draft.tiles.length - 1;
      inspectorTab = "content";
      schedulePreview();
      render();
    }
  }

  function applyStarterTemplate(templateId) {
    pushHistory();
    openPopover = null;
    activeTab = "page";
    const m0 = measures[0];
    const m1 = measures[1] || m0;
    const m2 = measures[2] || m0;
    const pickGroup = (m) => {
      if (!m) return "";
      if (m.view?.group) return m.view.group;
      const cols = columnsForMeasure(m.id);
      return cols.find((c) => !/id|date|time|amount|price|qty|count/i.test(c)) || cols[0] || "";
    };

    const newTiles = [];
    if (templateId === "executive") {
      newTiles.push({
        title: "Executive Performance Hub",
        description: "Real-time KPIs, category performance, and executive notes.",
        chart: "HERO",
        width: "FULL",
        colSpan: 12,
        layout: { x: 0, y: 0, w: 12, h: 3 },
        page: activePage,
        view: { group: "", grain: "CATEGORY" },
        filterField: "",
        detailFields: [],
        markdown: "",
        style: { bg: "linear-gradient(135deg, #0f172a 0%, #1d4ed8 100%)", textColor: "#ffffff", padding: "none" }
      });
      [m0, m1, m2].forEach((m, i) => {
        newTiles.push({
          ...(m ? { measureId: m.id, measureVersion: m.version } : {}),
          title: m ? m.name : `KPI ${i + 1}`,
          chart: "KPI",
          width: "HALF",
          colSpan: 4,
          layout: { x: i * 4, y: 3, w: 4, h: 3 },
          page: activePage,
          view: { group: "", grain: "CATEGORY" },
          filterField: "",
          detailFields: [],
          markdown: "",
          targetValue: m?.targetValue ?? null
        });
      });
      const g0 = pickGroup(m0);
      newTiles.push({
        ...(m0 && g0 ? { measureId: m0.id, measureVersion: m0.version } : {}),
        title: m0 ? `${m0.name} Breakdown` : "Primary Chart",
        description: "Grouped breakdown by dimension",
        chart: "BAR",
        width: "HALF",
        colSpan: 7,
        layout: { x: 0, y: 6, w: 7, h: 6 },
        page: activePage,
        view: { group: g0, grain: "CATEGORY" },
        filterField: "",
        detailFields: [],
        markdown: ""
      });
      newTiles.push({
        title: "Executive Summary",
        chart: "MARKDOWN",
        width: "HALF",
        colSpan: 5,
        layout: { x: 7, y: 6, w: 5, h: 6 },
        page: activePage,
        view: { group: "", grain: "CATEGORY" },
        filterField: "",
        detailFields: [],
        markdown: "## Key Takeaways\n- Click directly on any text block to edit inline.\n- Drag widgets by their top handle and resize from any edge.\n- Use **Settings and themes** to customize colors and layout."
      });
    } else if (templateId === "landing") {
      newTiles.push({
        title: "Q4 Operations Portal",
        description: "A no-code interactive portal combining live BI charts, media, and action buttons.",
        chart: "HERO",
        width: "FULL",
        colSpan: 12,
        layout: { x: 0, y: 0, w: 12, h: 4 },
        page: activePage,
        view: { group: "", grain: "CATEGORY" },
        filterField: "",
        detailFields: [],
        markdown: "",
        buttonLabel: "Ask AI Agent",
        buttonAction: "ROUTE",
        buttonTarget: "agent",
        style: { bg: "linear-gradient(135deg, #047857 0%, #0f172a 100%)", textColor: "#ffffff", padding: "none" }
      });
      newTiles.push({
        title: "Visual Highlight",
        chart: "IMAGE",
        width: "HALF",
        colSpan: 6,
        layout: { x: 0, y: 4, w: 6, h: 6 },
        page: activePage,
        view: { group: "", grain: "CATEGORY" },
        filterField: "",
        detailFields: [],
        markdown: "",
        imageUrl: WORKSPACE_IMAGES[1].url,
        style: { fit: "cover", padding: "none" }
      });
      newTiles.push({
        ...(m0 ? { measureId: m0.id, measureVersion: m0.version } : {}),
        title: m0 ? m0.name : "Live Visualization",
        description: "Select a measure in the right inspector",
        chart: m0 && pickGroup(m0) ? "DONUT" : "KPI",
        width: "HALF",
        colSpan: 6,
        layout: { x: 6, y: 4, w: 6, h: 6 },
        page: activePage,
        view: { group: m0 && pickGroup(m0) ? pickGroup(m0) : "", grain: "CATEGORY" },
        filterField: "",
        detailFields: [],
        markdown: ""
      });
    } else if (templateId === "starter") {
      newTiles.push(
        {
          title: "Text block",
          chart: "MARKDOWN",
          width: "FULL",
          colSpan: 12,
          layout: { x: 0, y: 0, w: 12, h: 2 },
          page: activePage,
          view: { group: "", grain: "CATEGORY" },
          filterField: "",
          detailFields: [],
          markdown: "Dashboard notes and executive summary — click to edit inline."
        },
        {
          title: "Widget title",
          description: "",
          chart: "BAR",
          width: "HALF",
          colSpan: 6,
          layout: { x: 0, y: 2, w: 6, h: 7 },
          page: activePage,
          view: { group: "", grain: "CATEGORY" },
          filterField: "",
          detailFields: [],
          markdown: ""
        },
        {
          title: "Image",
          chart: "IMAGE",
          width: "HALF",
          colSpan: 6,
          layout: { x: 6, y: 2, w: 6, h: 7 },
          page: activePage,
          view: { group: "", grain: "CATEGORY" },
          filterField: "",
          detailFields: [],
          markdown: "",
          imageUrl: ""
        }
      );
    }

    // Replace current page tiles
    draft.tiles = draft.tiles.filter((t) => (t.page || draft.pages[0]) !== activePage).concat(newTiles);
    selectedIdx = draft.tiles.length - 1;
    schedulePreview(50);
    render();
    toast("Applied starter layout.");
  }

  function autoFixTileForMeasure(tile) {
    if (!tile.measureId) return;
    const m = measures.find((x) => x.id === tile.measureId);
    if (!m) return;
    tile.measureVersion = m.version;
    const cols = columnsForMeasure(m.id);
    if (tile.chart === "KPI" || tile.chart === "GAUGE") {
      tile.view = { ...(tile.view || {}), group: "", grain: "CATEGORY" };
    } else if (!NON_DATA_WIDGETS.has(tile.chart)) {
      if (!tile.view?.group || !cols.includes(tile.view.group)) {
        const preferred =
          m.view?.group && cols.includes(m.view.group)
            ? m.view.group
            : tile.chart === "LINE" || tile.chart === "AREA"
            ? cols.find((c) => /date|time|month|day|created|order/i.test(c)) || cols[0] || ""
            : cols.find((c) => !/^id$|_id$/i.test(c)) || cols[0] || "";
        tile.view = { ...(tile.view || { grain: "CATEGORY" }), group: preferred };
      }
      if ((tile.chart === "LINE" || tile.chart === "AREA") && (!tile.view.grain || tile.view.grain === "CATEGORY")) {
        tile.view.grain = "MONTH";
      }
    }
  }

  function mountLiveCharts() {
    const pageTiles = draft.tiles
      .map((tile, idx) => ({ tile, idx }))
      .filter(({ tile }) => (tile.page || draft.pages[0]) === activePage);

    for (const { tile, idx } of pageTiles) {
      const host = container.querySelector(`[data-db-chart="${idx}"]`);
      if (!host) continue;
      if (NON_DATA_WIDGETS.has(tile.chart)) continue;
      if (!tile.measureId) continue;

      const evalTile = evaluation?.tiles?.[idx];
      if (!evalTile) {
        host.innerHTML = `<div class="db-empty-viz">Loading visualization…</div>`;
        continue;
      }
      if (evalTile.error) {
        host.innerHTML = `<div class="v2-banner v2-banner-danger" style="font-size:12px">${esc(evalTile.error)}</div>`;
        continue;
      }
      const polarity = getMetricPolarity(evalTile);
      if (evalTile.chart === "GAUGE") {
        host.innerHTML = renderPolarityGaugeSvg(evalTile.data?.value, evalTile.targetValue, evalTile.currency, evalTile.unit, polarity);
      } else if (evalTile.chart === "KPI") {
        const status = evaluateTargetStatus(evalTile.data?.value, evalTile.targetValue, evalTile.currency, evalTile.unit, polarity);
        host.innerHTML = `<div style="display:flex;flex-direction:column;justify-content:center;gap:6px;height:100%">
          <div style="font-size:30px;font-weight:800;letter-spacing:-0.03em;line-height:1.1">${esc(formatMetricValue(evalTile.data?.value, evalTile.currency, evalTile.unit))}</div>
          ${status ? `<span class="v2-pill ${status.pillClass}" style="align-self:flex-start">${esc(status.headline)}</span>` : `<span class="v2-desc">${evalTile.data?.rows ?? 0} rows</span>`}
        </div>`;
      } else {
        host.innerHTML = "";
        mountTileChart(host, evalTile, null);
      }
    }
  }

  function renderWidgetHtml(tile, idx) {
    const isSel = idx === selectedIdx;
    const { x, y, w, h } = tile.layout || { x: 0, y: 0, w: 6, h: 6 };
    const leftPct = (x / COLS) * 100;
    const widthPct = (w / COLS) * 100;
    const topPx = y * (ROW_H + GAP);
    const heightPx = h * ROW_H + (h - 1) * GAP;
    const st = tile.style || {};
    const padClass = st.padding ? `pad-${st.padding}` : tile.chart === "HERO" ? "pad-none" : "";
    const extraStyle = [
      `left:calc(${leftPct}% + ${x > 0 ? GAP / 2 : 0}px)`,
      `width:calc(${widthPct}% - ${(x > 0 ? GAP / 2 : 0) + (x + w < COLS ? GAP / 2 : 0)}px)`,
      `top:${topPx}px`,
      `height:${heightPx}px`,
      st.bg ? `background:${st.bg}` : "",
      st.textColor ? `color:${st.textColor}` : "",
      st.borderColor ? `border-color:${st.borderColor}` : "",
      st.borderRadius != null ? `border-radius:${st.borderRadius}px` : "",
      st.shadow === "none" ? "box-shadow:none" : st.shadow === "md" ? "box-shadow:0 10px 24px rgba(15,23,42,0.10)" : ""
    ]
      .filter(Boolean)
      .join(";");

    let innerHtml = "";
    if (tile.chart === "MARKDOWN") {
      const sz = `db-text-${st.fontSize || "md"}`;
      const align = st.align || "left";
      innerHtml = `<textarea class="db-inline-text ${sz}" data-inline-md="${idx}" placeholder="Write text or markdown…" style="text-align:${align}">${esc(tile.markdown || "")}</textarea>`;
    } else if (tile.chart === "IMAGE") {
      if (tile.imageUrl) {
        innerHtml = `<div style="position:relative;flex:1;min-height:0;display:flex;align-items:center;justify-content:center">
          <img src="${esc(tile.imageUrl)}" alt="${esc(tile.title || "Image")}" class="db-image-render" style="object-fit:${st.fit || "contain"}" />
          <button type="button" class="db-icon-btn bordered" data-clear-img="${idx}" style="position:absolute;top:6px;right:6px;height:24px;font-size:11px;opacity:0.9">Replace</button>
        </div>`;
      } else {
        innerHtml = `<div class="db-image-dropzone" data-img-drop="${idx}">
          <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="#64748b" stroke-width="1.6"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M21 15l-5-5L5 20"/></svg>
          <div>
            Drop image here,
            <button type="button" class="db-link-btn" data-img-url="${idx}">use a URL</button>,
            <button type="button" class="db-link-btn" data-img-browse="${idx}">browse</button>, or
            <button type="button" class="db-link-btn" data-img-gallery="${idx}">select a workspace image</button>.
          </div>
          <input type="file" accept="image/*" class="hidden" data-img-file="${idx}" />
        </div>`;
      }
    } else if (tile.chart === "HERO" || tile.chart === "BUTTON" || tile.chart === "FILTER" || tile.chart === "DIVIDER" || tile.chart === "EMBED") {
      innerHtml = `<div style="flex:1;min-height:0;display:flex;flex-direction:column" data-static-host="${idx}"></div>`;
    } else {
      // Data Visualization Widget
      const hasMeasure = Boolean(tile.measureId);
      innerHtml = `
        <input type="text" class="db-inline-title" data-inline-title="${idx}" value="${esc(tile.title === "Widget title" ? "" : tile.title || "")}" placeholder="Widget title (type @ to mention a field or filter)" />
        <input type="text" class="db-inline-desc" data-inline-desc="${idx}" value="${esc(tile.description || "")}" placeholder="Description (type @ to mention a field or filter)" />
        <div style="flex:1;min-height:0;display:flex;flex-direction:column" data-db-chart="${idx}">
          ${
            hasMeasure
              ? `<div class="db-empty-viz">Loading visualization…</div>`
              : `<div class="db-empty-viz">
                  <span>Select fields to visualize.</span>
                  ${measures.length ? `<button type="button" class="db-link-btn" data-quick-bind="${idx}" style="font-size:12px">+ Pick a measure in the right panel</button>` : ""}
                </div>`
          }
        </div>
      `;
    }

    return `<div class="db-widget ${isSel ? "selected" : ""}" data-widget-idx="${idx}" style="${extraStyle}" tabindex="0">
      <div class="db-widget-dragbar" data-drag-handle="${idx}" title="Drag to move">⋮⋮</div>
      <div class="db-widget-actions">
        <button type="button" data-act-dup="${idx}" title="Duplicate (Ctrl+D)">⧉</button>
        <button type="button" data-act-del="${idx}" class="danger" title="Delete (Del)">✕</button>
      </div>
      <div class="db-widget-inner ${padClass}">${innerHtml}</div>
      <div class="db-resize-e" data-resize="e" data-resize-idx="${idx}"></div>
      <div class="db-resize-s" data-resize="s" data-resize-idx="${idx}"></div>
      <div class="db-resize-se" data-resize="se" data-resize-idx="${idx}"></div>
    </div>`;
  }

  function renderInspectorHtml() {
    if (settingsOpen) {
      const th = draft.theme || THEME_PRESETS.clean;
      return `
        <div class="db-inspector-head">
          <strong style="font-size:13.5px">Settings &amp; Themes</strong>
          <button type="button" class="db-icon-btn" id="db-close-settings" title="Close">✕</button>
        </div>
        <div class="db-inspector-body">
          <div>
            <div class="v2-eyebrow" style="margin-bottom:6px">Theme Presets</div>
            <div style="display:flex;flex-direction:column;gap:6px">
              ${Object.values(THEME_PRESETS)
                .map(
                  (p) => `<button type="button" class="db-theme-card ${th.preset === p.preset ? "active" : ""}" data-theme-preset="${p.preset}">
                    <span>${esc(p.name)}</span>
                    <span style="display:inline-flex;gap:4px">
                      <span style="width:14px;height:14px;border-radius:4px;background:${p.canvasBg};border:1px solid #cbd5e1"></span>
                      <span style="width:14px;height:14px;border-radius:4px;background:${p.accentColor}"></span>
                    </span>
                  </button>`
                )
                .join("")}
            </div>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
            <label class="v2-field">Canvas bg<input type="color" id="db-th-canvas" value="${esc(th.canvasBg || "#f6f7f9")}" style="height:32px;padding:2px" /></label>
            <label class="v2-field">Card bg<input type="color" id="db-th-card" value="${esc(th.cardBg || "#ffffff")}" style="height:32px;padding:2px" /></label>
          </div>
          <label class="v2-field">Accent color<input type="color" id="db-th-accent" value="${esc(th.accentColor || "#2272b4")}" style="height:32px;padding:2px" /></label>
          <label class="v2-field">Card corner radius (${th.borderRadius ?? 6}px)
            <input type="range" id="db-th-radius" min="0" max="20" value="${th.borderRadius ?? 6}" />
          </label>
          <label style="display:flex;align-items:center;gap:8px;font-size:12.5px;cursor:pointer">
            <input type="checkbox" id="db-th-grid" ${th.gridLines !== false ? "checked" : ""} />
            Show canvas grid lines
          </label>

          <div style="border-top:1px solid #e2e8f0;padding-top:10px;display:flex;flex-direction:column;gap:8px">
            <div class="v2-eyebrow">Dashboard Details</div>
            <label class="v2-field">Description<textarea id="db-set-desc" rows="2" placeholder="What does this dashboard track?">${esc(draft.description || "")}</textarea></label>
            <label class="v2-field">Global filter label<input id="db-set-filter-lbl" value="${esc(draft.filterLabel || "")}" placeholder="e.g. Region" /></label>
          </div>
        </div>
      `;
    }

    const sel = selectedIdx !== null ? draft.tiles[selectedIdx] : null;
    if (!sel) {
      return `
        <div class="db-inspector-empty">Select a widget to configure</div>
        <div class="db-inspector-footer">
          <button type="button" class="db-settings-link" id="db-open-settings">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
            Settings and themes
          </button>
        </div>
      `;
    }

    const isDataViz = !NON_DATA_WIDGETS.has(sel.chart);
    const cols = sel.measureId ? columnsForMeasure(sel.measureId) : [];
    const opt = (val, label, selected = false) =>
      `<option value="${esc(val)}"${selected ? " selected" : ""}>${esc(label)}</option>`;
    const colOpts = (cur) => opt("", "(None)", !cur) + cols.map((c) => opt(c, c, cur === c)).join("");
    const st = sel.style || {};

    let tabBody = "";
    if (inspectorTab === "content") {
      if (isDataViz) {
        const curPolarity = getMetricPolarity(sel);
        tabBody = `
          <label class="v2-field">Measure / Dataset Metric
            <select id="db-in-measure">
              ${opt("", "— Select a measure —", !sel.measureId)}
              ${measures.map((m) => opt(m.id, `${m.name} (v${m.version})`, sel.measureId === m.id)).join("")}
            </select>
          </label>
          <div>
            <div class="v2-eyebrow" style="margin-bottom:5px">Visualization</div>
            <div class="db-chart-picker">
              ${CHART_OPTIONS.map(
                ([code, lbl]) =>
                  `<button type="button" class="db-chart-opt ${sel.chart === code ? "active" : ""}" data-chart-pick="${code}">${lbl}</button>`
              ).join("")}
            </div>
          </div>
          ${
            sel.measureId && sel.chart !== "KPI" && sel.chart !== "GAUGE"
              ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
                  <label class="v2-field">X-Axis / Group<select id="db-in-group">${colOpts(sel.view?.group || "")}</select></label>
                  <label class="v2-field">Time Grain<select id="db-in-grain">${GRAINS.map((g) => opt(g, g, (sel.view?.grain || "CATEGORY") === g)).join("")}</select></label>
                </div>
                <label class="v2-field">Secondary Group / Stack<select id="db-in-sec">${colOpts(sel.view?.secondaryGroup || "")}</select></label>
                <label class="v2-field">Window Calc<select id="db-in-win">${WINDOWS.map(([v, l]) => opt(v, l, (sel.view?.windowCalc || "NONE") === v)).join("")}</select></label>`
              : ""
          }
          ${
            sel.measureId
              ? `<label class="v2-field">Bind to Global Filter Column<select id="db-in-filter">${colOpts(sel.filterField || "")}</select></label>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
                  <label class="v2-field">Target<input type="number" step="any" id="db-in-target" value="${sel.targetValue ?? ""}" placeholder="Inherited" /></label>
                  <label class="v2-field">Goal Direction<select id="db-in-pol">
                    ${opt("HIGHER_IS_BETTER", "Higher is better", curPolarity === "HIGHER_IS_BETTER")}
                    ${opt("LOWER_IS_BETTER", "Lower is better", curPolarity === "LOWER_IS_BETTER")}
                  </select></label>
                </div>
                <div style="display:flex;gap:12px">
                  <label style="display:flex;align-items:center;gap:5px;font-size:12px"><input type="checkbox" id="db-in-fc" ${sel.showForecast ? "checked" : ""} /> Forecast</label>
                  <label style="display:flex;align-items:center;gap:5px;font-size:12px"><input type="checkbox" id="db-in-anom" ${sel.showAnomalies ? "checked" : ""} /> Anomalies</label>
                </div>`
              : `<p class="v2-desc" style="font-size:11.5px">Pick a certified measure above, or open the <strong>Data</strong> tab to create one from any dataset.</p>`
          }
        `;
      } else if (sel.chart === "MARKDOWN") {
        tabBody = `
          <label class="v2-field">Text / Markdown Content
            <textarea id="db-in-md" rows="6">${esc(sel.markdown || "")}</textarea>
          </label>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
            <label class="v2-field">Font Size
              <select id="db-in-fsize">
                ${["sm", "md", "lg", "xl", "2xl"].map((s) => opt(s, s.toUpperCase(), (st.fontSize || "md") === s)).join("")}
              </select>
            </label>
            <label class="v2-field">Align
              <select id="db-in-align">
                ${["left", "center", "right"].map((a) => opt(a, a[0].toUpperCase() + a.slice(1), (st.align || "left") === a)).join("")}
              </select>
            </label>
          </div>
        `;
      } else if (sel.chart === "IMAGE") {
        tabBody = `
          <label class="v2-field">Image URL<input id="db-in-imgurl" value="${esc(sel.imageUrl && !sel.imageUrl.startsWith("data:") ? sel.imageUrl : "")}" placeholder="https://…" /></label>
          <label class="v2-field">Fit Mode
            <select id="db-in-fit">
              ${opt("contain", "Contain (fit inside)", (st.fit || "contain") === "contain")}
              ${opt("cover", "Cover (fill frame)", st.fit === "cover")}
              ${opt("fill", "Stretch", st.fit === "fill")}
            </select>
          </label>
          <label class="v2-field">Click-through Link URL<input id="db-in-link" value="${esc(sel.linkUrl || "")}" placeholder="https://… (optional)" /></label>
          <div>
            <div class="v2-eyebrow" style="margin-bottom:6px">Workspace Presets</div>
            <div style="display:flex;flex-direction:column;gap:5px">
              ${WORKSPACE_IMAGES.map(
                (img, i) => `<button type="button" class="db-block-item" data-preset-img="${i}">${esc(img.label)}</button>`
              ).join("")}
            </div>
          </div>
        `;
      } else if (sel.chart === "HERO" || sel.chart === "BUTTON") {
        tabBody = `
          ${sel.chart === "HERO" ? `<label class="v2-field">Headline<input id="db-in-title" value="${esc(sel.title || "")}" /></label>
          <label class="v2-field">Subtitle<textarea id="db-in-desc" rows="2">${esc(sel.description || "")}</textarea></label>` : ""}
          <label class="v2-field">Button Label<input id="db-in-btnlbl" value="${esc(sel.buttonLabel || "")}" placeholder="e.g. Explore Data" /></label>
          <label class="v2-field">Button Action
            <select id="db-in-btnact">
              ${opt("PAGE", "Switch Dashboard Page", sel.buttonAction === "PAGE")}
              ${opt("ROUTE", "Open Veridian Workspace", sel.buttonAction === "ROUTE")}
              ${opt("URL", "Open External URL", sel.buttonAction === "URL")}
              ${opt("FILTER", "Apply Global Filter", sel.buttonAction === "FILTER")}
            </select>
          </label>
          <label class="v2-field">Action Target
            <input id="db-in-btntgt" value="${esc(sel.buttonTarget || "")}" placeholder="Page name, route (explore/agent/data), or URL" />
          </label>
          ${
            sel.chart === "BUTTON"
              ? `<label class="v2-field">Button Style
                  <select id="db-in-variant">
                    ${opt("primary", "Solid Primary", (st.variant || "primary") === "primary")}
                    ${opt("secondary", "Secondary Gray", st.variant === "secondary")}
                    ${opt("outline", "Outline", st.variant === "outline")}
                    ${opt("ghost", "Ghost Link", st.variant === "ghost")}
                  </select>
                </label>`
              : ""
          }
        `;
      } else if (sel.chart === "FILTER") {
        tabBody = `
          <label class="v2-field">Filter Label<input id="db-in-flbl" value="${esc(sel.filterConfig?.label || sel.title || "")}" /></label>
          <label class="v2-field">Default Value<input id="db-in-fdef" value="${esc(sel.filterConfig?.defaultValue || "")}" placeholder="Optional default" /></label>
          <p class="v2-desc" style="font-size:11.5px">Typing a value in this widget filters all charts that have a bound filter column.</p>
        `;
      } else if (sel.chart === "DIVIDER") {
        tabBody = `<label class="v2-field">Section Label (optional)<input id="db-in-title" value="${esc(sel.title || "")}" placeholder="e.g. Regional Performance" /></label>`;
      } else if (sel.chart === "EMBED") {
        tabBody = `<label class="v2-field">Embed URL (https://)<input id="db-in-link" value="${esc(sel.linkUrl || "")}" placeholder="https://…" /></label>`;
      }
    } else if (inspectorTab === "style") {
      const swatches = ["#ffffff", "#f8fafc", "#ecfdf5", "#eff6ff", "#fef3c7", "#fff1f2", "#0f172a", "#1e293b"];
      tabBody = `
        <div>
          <div class="v2-eyebrow" style="margin-bottom:6px">Background</div>
          <div class="db-swatch-row">
            ${swatches.map((c) => `<button type="button" class="db-swatch ${st.bg === c ? "active" : ""}" data-sw-bg="${c}" style="background:${c}" title="${c}"></button>`).join("")}
          </div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          <label class="v2-field">Custom Bg<input id="db-st-bg" value="${esc(st.bg || "")}" placeholder="#ffffff or gradient" /></label>
          <label class="v2-field">Text Color<input type="color" id="db-st-txt" value="${esc(st.textColor || "#0f172a")}" style="height:32px;padding:2px" /></label>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          <label class="v2-field">Border Color<input id="db-st-bdr" value="${esc(st.borderColor || "")}" placeholder="Default" /></label>
          <label class="v2-field">Radius (px)<input type="number" min="0" max="32" id="db-st-rad" value="${st.borderRadius ?? ""}" placeholder="Theme" /></label>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          <label class="v2-field">Padding
            <select id="db-st-pad">
              ${opt("", "Default", !st.padding)}
              ${opt("none", "None (Bleed)", st.padding === "none")}
              ${opt("sm", "Compact", st.padding === "sm")}
              ${opt("lg", "Spacious", st.padding === "lg")}
            </select>
          </label>
          <label class="v2-field">Shadow
            <select id="db-st-shd">
              ${opt("", "Subtle", !st.shadow)}
              ${opt("none", "Flat (None)", st.shadow === "none")}
              ${opt("md", "Elevated", st.shadow === "md")}
            </select>
          </label>
        </div>
        <button type="button" class="v2-btn v2-btn-sm" id="db-st-reset">Reset Widget Styling</button>
      `;
    } else {
      const lay = sel.layout || { x: 0, y: 0, w: 6, h: 5 };
      tabBody = `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          <label class="v2-field">Column (X: 0–11)<input type="number" min="0" max="11" id="db-lay-x" value="${lay.x}" /></label>
          <label class="v2-field">Row (Y)<input type="number" min="0" max="200" id="db-lay-y" value="${lay.y}" /></label>
          <label class="v2-field">Width (1–12 cols)<input type="number" min="2" max="12" id="db-lay-w" value="${lay.w}" /></label>
          <label class="v2-field">Height (rows)<input type="number" min="1" max="24" id="db-lay-h" value="${lay.h}" /></label>
        </div>
        <label class="v2-field">Page
          <select id="db-lay-page">
            ${draft.pages.map((p) => opt(p, p, (sel.page || draft.pages[0]) === p)).join("")}
          </select>
        </label>
        <div style="display:flex;gap:8px;margin-top:6px">
          <button type="button" class="v2-btn v2-btn-sm" id="db-lay-dup" style="flex:1">Duplicate</button>
          <button type="button" class="v2-btn v2-btn-danger v2-btn-sm" id="db-lay-del" style="flex:1">Delete</button>
        </div>
        <p class="v2-desc" style="font-size:11px">Tip: Use Arrow keys to nudge, Alt+Arrows to resize, Ctrl+D to duplicate, and Ctrl+Z to undo.</p>
      `;
    }

    return `
      <div class="db-inspector-head">
        <div>
          <div class="v2-eyebrow" style="margin:0">${esc(sel.chart)}</div>
          <strong style="font-size:13px">${esc(sel.title || "Widget")}</strong>
        </div>
        <button type="button" class="db-icon-btn" id="db-deselect" title="Done">✕</button>
      </div>
      <div class="db-inspector-tabs">
        <button type="button" class="db-inspector-tab ${inspectorTab === "content" ? "active" : ""}" data-insp-tab="content">${isDataViz ? "Data" : "Content"}</button>
        <button type="button" class="db-inspector-tab ${inspectorTab === "style" ? "active" : ""}" data-insp-tab="style">Style</button>
        <button type="button" class="db-inspector-tab ${inspectorTab === "layout" ? "active" : ""}" data-insp-tab="layout">Layout</button>
      </div>
      <div class="db-inspector-body">${tabBody}</div>
      <div class="db-inspector-footer">
        <button type="button" class="db-settings-link" id="db-open-settings">⚙ Settings and themes</button>
      </div>
    `;
  }

  function renderDataTabHtml() {
    return `<div class="db-data-tab">
      <div class="v2-between" style="align-items:center">
        <div>
          <h2 class="v2-h2" style="font-size:17px">Dashboard Data Sources</h2>
          <p class="v2-desc">Datasets and certified business measures available to drop onto your canvas.</p>
        </div>
        <div class="v2-row" style="gap:8px">
          <button type="button" class="v2-btn v2-btn-sm" id="db-data-sql">Open SQL Lab</button>
          <button type="button" class="v2-btn v2-btn-sm v2-btn-primary" id="db-data-new-measure">+ New Measure</button>
        </div>
      </div>

      <div style="margin-top:18px">
        <div class="v2-eyebrow">Certified Measures (${measures.length}) — click to add directly to "${esc(activePage)}"</div>
        <div class="db-data-grid">
          ${
            measures.length
              ? measures
                  .map(
                    (m) => `<div class="v2-card v2-card-compact" style="display:flex;flex-direction:column;gap:8px">
                      <div class="v2-between">
                        <strong>${esc(m.name)}</strong>
                        <span class="v2-pill">v${m.version}</span>
                      </div>
                      <div class="v2-desc" style="font-size:11.5px">${esc(m.operation || "METRIC")} · ${esc(m.unit || m.currency || "numeric")}</div>
                      <div class="v2-row" style="gap:6px">
                        <button type="button" class="v2-btn v2-btn-sm v2-btn-primary" data-add-meas-kpi="${esc(m.id)}">+ KPI Card</button>
                        <button type="button" class="v2-btn v2-btn-sm" data-add-meas-bar="${esc(m.id)}">+ Bar Chart</button>
                      </div>
                    </div>`
                  )
                  .join("")
              : `<p class="v2-desc">No measures yet. Click <strong>+ New Measure</strong> to create one.</p>`
          }
        </div>
      </div>

      <div style="margin-top:22px">
        <div class="v2-eyebrow">Workspace Datasets (${datasets.length})</div>
        <div class="db-data-grid">
          ${datasets
            .map(
              (d) => `<div class="v2-card v2-card-compact" style="display:flex;flex-direction:column;gap:6px">
                <div class="v2-between">
                  <strong>${esc(d.name)}</strong>
                  <span class="v2-pill">${esc(d.connectorType || "TABLE")}</span>
                </div>
                <div class="v2-desc" style="font-size:11.5px">${Number(d.rowCount || 0).toLocaleString()} rows · ${(d.schemaColumns || []).length} columns</div>
                <div style="font-size:11px;color:#64748b;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc((d.schemaColumns || []).slice(0, 6).join(", "))}</div>
              </div>`
            )
            .join("")}
        </div>
      </div>
    </div>`;
  }

  function renderPopoverHtml() {
    if (openPopover === "more") {
      return `<div class="db-popover">
        <div class="v2-eyebrow">No-Code Blocks</div>
        <div class="db-block-grid">
          <button type="button" class="db-block-item" data-add-block="KPI">📊 KPI Counter</button>
          <button type="button" class="db-block-item" data-add-block="HERO">✨ Hero Banner</button>
          <button type="button" class="db-block-item" data-add-block="BUTTON">🔘 Action Button</button>
          <button type="button" class="db-block-item" data-add-block="DIVIDER">➖ Section Divider</button>
        </div>
        <div class="v2-eyebrow" style="margin-top:12px">1-Click Page Templates</div>
        <div style="display:flex;flex-direction:column;gap:5px;margin-top:6px">
          <button type="button" class="db-block-item" data-tpl="executive">📈 Executive KPI &amp; Breakdown</button>
          <button type="button" class="db-block-item" data-tpl="landing">🌐 No-Code Portal + Media</button>
          <button type="button" class="db-block-item" data-tpl="starter">🧱 Blank Starter Canvas</button>
        </div>
      </div>`;
    }
    if (openPopover === "ai") {
      return `<div class="db-popover">
        <div class="v2-eyebrow">AI Dashboard Assistant</div>
        <p class="v2-desc" style="font-size:12px;margin:4px 0 8px">Generate a layout or chart on <strong>${esc(activePage)}</strong> from your workspace measures.</p>
        <div style="display:flex;gap:6px">
          <input type="text" id="db-ai-prompt" placeholder="e.g. Executive revenue overview with KPIs…" style="flex:1;height:32px;padding:0 10px;border:1px solid #cbd5e1;border-radius:6px;font-size:12.5px" />
          <button type="button" class="db-btn-primary" id="db-ai-run">Generate</button>
        </div>
      </div>`;
    }
    return "";
  }

  function render() {
    const th = draft.theme || THEME_PRESETS.databricks;
    const isDark = th.preset === "midnight";
    const pageTiles = draft.tiles
      .map((tile, idx) => ({ tile, idx }))
      .filter(({ tile }) => (tile.page || draft.pages[0]) === activePage);

    const maxRow = pageTiles.reduce((m, { tile }) => Math.max(m, (tile.layout?.y || 0) + (tile.layout?.h || 5)), 12);
    const stageMinH = Math.max(700, (maxRow + 3) * (ROW_H + GAP));

    const themeVars = `--db-accent:${esc(th.accentColor || "#2272b4")};--db-canvas-bg:${esc(th.canvasBg || "#f6f7f9")};--db-card-bg:${esc(th.cardBg || "#ffffff")};--db-card-radius:${Number(th.borderRadius ?? 6)}px;`;

    container.innerHTML = `<div class="db-shell ${isDark ? "db-theme-dark" : ""}" style="${themeVars}">
      <!-- Top Bar -->
      <header class="db-header">
        <div class="db-header-left">
          <button type="button" class="db-back-btn" id="db-exit" title="Back to Dashboard Viewer">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><polyline points="15 18 9 12 15 6"/></svg>
          </button>
          <input type="text" class="db-title-input" id="db-title" value="${esc(draft.name)}" aria-label="Dashboard title" />
          <button type="button" class="db-star-btn ${starred ? "starred" : ""}" id="db-star" title="Favorite dashboard">${starred ? "★" : "☆"}</button>
          <span class="db-status-dot ${dirty ? "dirty" : ""}">${dirty ? "Unsaved draft" : "Saved"}</span>
        </div>

        <div class="db-header-right">
          <button type="button" class="db-icon-btn" id="db-history" title="Version history">⋮</button>
          <button type="button" class="db-icon-btn" id="db-save" title="Save draft (Ctrl+S)">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
            <span>Save</span>
          </button>
          <button type="button" class="db-icon-btn" id="db-refresh" title="Refresh data">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
            <span>Refresh</span>
          </button>
          <select class="db-compute-select" id="db-compute" title="Compute Warehouse">
            <option value="AUTO" ${(draft.compute?.engine || "AUTO") === "AUTO" ? "selected" : ""}>Serverless Starter Warehouse</option>
            <option value="DUCKDB" ${draft.compute?.engine === "DUCKDB" ? "selected" : ""}>Embedded DuckDB v2 (OLAP)</option>
            <option value="SQLITE" ${draft.compute?.engine === "SQLITE" ? "selected" : ""}>Local SQLite Engine</option>
            <option value="CLICKHOUSE" ${draft.compute?.engine === "CLICKHOUSE" ? "selected" : ""}>ClickHouse Warehouse</option>
            <option value="SPARK_WORKER" ${draft.compute?.engine === "SPARK_WORKER" ? "selected" : ""}>Spark / DataFusion Pool</option>
          </select>
          <button type="button" class="db-icon-btn bordered" id="db-publish">Publish</button>
          <button type="button" class="db-btn-primary" id="db-share">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
            <span>Share</span>
          </button>
        </div>
      </header>

      <!-- Sub-header Tabs: Data | Page 1 | Page 2 | + -->
      <div class="db-subtabs">
        <div class="db-subtabs-left">
          <button type="button" class="db-subtab ${activeTab === "data" ? "active" : ""}" id="db-tab-data">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="9" x2="9" y2="21"/></svg>
            <span>Data</span>
          </button>
          <span class="db-subtab-sep"></span>
          ${draft.pages
            .map(
              (p, i) => `<button type="button" class="db-subtab ${activeTab === "page" && activePage === p ? "active" : ""}" data-page-tab="${esc(p)}">
                <span>${esc(p)}</span>
                <span class="db-page-more" data-page-menu="${i}" title="Rename or remove page">⋮</span>
              </button>`
            )
            .join("")}
          <button type="button" class="db-add-page-btn" id="db-add-page" title="Add new page">+</button>
        </div>
      </div>

      <!-- Main Body -->
      <div class="db-body">
        ${
          activeTab === "data"
            ? renderDataTabHtml()
            : `<div class="db-canvas-viewport" id="db-viewport">
                <div class="db-global-filters">
                  <button type="button" class="db-global-filter-btn" id="db-global-filter-toggle">
                    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>
                    <span>Global filters</span>
                  </button>
                  ${
                    globalFiltersExpanded
                      ? `<div class="db-filter-pill">
                          <span style="color:#64748b;font-weight:600">${esc(draft.filterLabel || "Filter")}:</span>
                          <input type="text" id="db-gf-val" value="${esc(activeFilter || "")}" placeholder="All values…" />
                          <button type="button" class="db-link-btn" id="db-gf-apply" style="font-size:11.5px">Apply</button>
                        </div>`
                      : ""
                  }
                </div>

                <div class="db-grid-stage ${th.gridLines !== false ? "show-grid" : ""}" id="db-stage" style="min-height:${stageMinH}px">
                  ${pageTiles.map(({ tile, idx }) => renderWidgetHtml(tile, idx)).join("")}
                </div>
              </div>

              <!-- Floating Bottom Canvas Toolbar -->
              ${renderPopoverHtml()}
              <div class="db-floating-bar" role="toolbar" aria-label="Canvas widgets">
                <button type="button" class="db-tool-btn ${openPopover === "ai" ? "active" : ""}" id="db-tool-ai" title="AI Dashboard Assistant">
                  <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="#9333ea" stroke-width="1.9"><path d="M12 3l1.8 4.8L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.7z"/><path d="M19 15l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/></svg>
                </button>
                <span class="db-tool-sep"></span>
                <button type="button" class="db-tool-btn ${activeTool === "select" ? "active" : ""}" id="db-tool-select" title="Select &amp; move">
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4l7.07 17 2.51-7.39L21 11.07z"/></svg>
                </button>
                <button type="button" class="db-tool-btn" id="db-tool-viz" title="Add a visualization">
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3v18h18"/><polyline points="7 14 11 10 15 13 20 7"/></svg>
                </button>
                <button type="button" class="db-tool-btn" id="db-tool-text" title="Add text / markdown">
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M9 9h6M12 9v6"/></svg>
                </button>
                <button type="button" class="db-tool-btn" id="db-tool-filter" title="Add a filter">
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>
                </button>
                <button type="button" class="db-tool-btn" id="db-tool-image" title="Add an image">
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M21 15l-5-5L5 20"/></svg>
                </button>
                <button type="button" class="db-tool-btn ${openPopover === "more" ? "active" : ""}" id="db-tool-more" title="More no-code blocks &amp; templates">
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                </button>
                <span class="db-tool-sep"></span>
                <button type="button" class="db-tool-btn" id="db-tool-undo" title="Undo (Ctrl+Z)" ${undoStack.length ? "" : "disabled"}>
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 14 4 9 9 4"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/></svg>
                </button>
                <button type="button" class="db-tool-btn" id="db-tool-redo" title="Redo (Ctrl+Y)" ${redoStack.length ? "" : "disabled"}>
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><polyline points="15 14 20 9 15 4"/><path d="M4 20v-7a4 4 0 0 1 4-4h12"/></svg>
                </button>
              </div>`
        }

        <aside class="db-inspector" aria-label="Widget inspector">
          ${renderInspectorHtml()}
        </aside>
      </div>
    </div>`;

    // Mount static no-code widget previews (Hero, Button, Filter, Divider, Embed)
    for (const { tile, idx } of pageTiles) {
      const host = container.querySelector(`[data-static-host="${idx}"]`);
      if (host) {
        renderStaticWidgetContent(host, tile, {
          interactive: false,
          activeFilter: activeFilter || ""
        });
      }
    }

    // Mount live charts
    mountLiveCharts();

    // Bind events
    bindEvents();
  }

  function bindEvents() {
    // Header controls
    container.querySelector("#db-exit")?.addEventListener("click", () => onExitBuilder?.());
    container.querySelector("#db-title")?.addEventListener("input", (e) => {
      draft.name = e.target.value;
      dirty = true;
    });
    container.querySelector("#db-star")?.addEventListener("click", () => {
      if (draft.id) {
        starred = toggleFavoriteDashboard(draft.id);
      } else {
        starred = !starred;
      }
      render();
    });
    container.querySelector("#db-history")?.addEventListener("click", () => onOpenHistory?.());
    container.querySelector("#db-compute")?.addEventListener("change", (e) => {
      draft.compute = { ...(draft.compute || {}), engine: e.target.value };
      dirty = true;
    });
    container.querySelector("#db-refresh")?.addEventListener("click", async () => {
      toast("Refreshing live dashboard data…");
      await runLivePreview();
    });
    container.querySelector("#db-save")?.addEventListener("click", async () => {
      const saved = await onSaveDraft?.(buildCleanSpec());
      if (saved) {
        draft.id = saved.id || draft.id;
        draft.revision = saved.revision || draft.revision;
        dirty = false;
        render();
      }
    });
    container.querySelector("#db-publish")?.addEventListener("click", async () => {
      await onPublish?.(buildCleanSpec());
    });
    container.querySelector("#db-share")?.addEventListener("click", () => onShare?.());

    // Sub-tabs
    container.querySelector("#db-tab-data")?.addEventListener("click", () => {
      activeTab = "data";
      selectedIdx = null;
      render();
    });
    container.querySelectorAll("[data-page-tab]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        if (e.target.closest("[data-page-menu]")) return;
        activeTab = "page";
        activePage = btn.dataset.pageTab;
        selectedIdx = null;
        render();
      });
    });
    container.querySelectorAll("[data-page-menu]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const idx = Number(btn.dataset.pageMenu);
        const curName = draft.pages[idx];
        const nextName = prompt("Rename page (leave blank to delete page):", curName);
        if (nextName === null) return;
        pushHistory();
        if (!nextName.trim()) {
          if (draft.pages.length <= 1) {
            toast("Dashboard must have at least one page.", true);
            return;
          }
          draft.pages.splice(idx, 1);
          draft.tiles = draft.tiles.filter((t) => t.page !== curName);
          if (activePage === curName) activePage = draft.pages[0];
        } else {
          const clean = nextName.trim().slice(0, 60);
          draft.pages[idx] = clean;
          for (const t of draft.tiles) {
            if (t.page === curName) t.page = clean;
          }
          if (activePage === curName) activePage = clean;
        }
        render();
      });
    });
    container.querySelector("#db-add-page")?.addEventListener("click", () => {
      pushHistory();
      const name = `Page ${draft.pages.length + 1}`;
      draft.pages.push(name);
      activeTab = "page";
      activePage = name;
      selectedIdx = null;
      render();
    });

    // Data tab actions
    container.querySelector("#db-data-sql")?.addEventListener("click", () => {
      v2.subRoute.explore = "sql";
      navigate("explore");
    });
    container.querySelector("#db-data-new-measure")?.addEventListener("click", () => {
      v2.subRoute.explore = "measures";
      navigate("explore");
    });
    container.querySelectorAll("[data-add-meas-kpi]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = measures.find((x) => x.id === btn.dataset.addMeasKpi);
        if (!m) return;
        addWidget("KPI", { measureId: m.id, measureVersion: m.version, title: m.name, targetValue: m.targetValue ?? null });
      });
    });
    container.querySelectorAll("[data-add-meas-bar]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = measures.find((x) => x.id === btn.dataset.addMeasBar);
        if (!m) return;
        const tile = { measureId: m.id, measureVersion: m.version, title: `${m.name} Breakdown`, chart: "BAR", view: { group: "", grain: "CATEGORY" } };
        autoFixTileForMeasure(tile);
        addWidget("VIZ", tile);
      });
    });

    // Global Filters
    container.querySelector("#db-global-filter-toggle")?.addEventListener("click", () => {
      globalFiltersExpanded = !globalFiltersExpanded;
      render();
    });
    container.querySelector("#db-gf-apply")?.addEventListener("click", () => {
      activeFilter = container.querySelector("#db-gf-val")?.value.trim() || null;
      schedulePreview(50);
    });

    // Deselect when clicking empty canvas background
    container.querySelector("#db-stage")?.addEventListener("click", (e) => {
      if (e.target.id === "db-stage") {
        selectedIdx = null;
        openPopover = null;
        render();
      }
    });

    // Floating Toolbar
    container.querySelector("#db-tool-select")?.addEventListener("click", () => {
      activeTool = "select";
      openPopover = null;
      render();
    });
    container.querySelector("#db-tool-viz")?.addEventListener("click", () => addWidget("VIZ"));
    container.querySelector("#db-tool-text")?.addEventListener("click", () => addWidget("TEXT"));
    container.querySelector("#db-tool-filter")?.addEventListener("click", () => addWidget("FILTER"));
    container.querySelector("#db-tool-image")?.addEventListener("click", () => addWidget("IMAGE"));
    container.querySelector("#db-tool-more")?.addEventListener("click", () => {
      openPopover = openPopover === "more" ? null : "more";
      render();
    });
    container.querySelector("#db-tool-ai")?.addEventListener("click", () => {
      openPopover = openPopover === "ai" ? null : "ai";
      render();
    });
    container.querySelector("#db-tool-undo")?.addEventListener("click", undo);
    container.querySelector("#db-tool-redo")?.addEventListener("click", redo);

    // Popover actions
    container.querySelectorAll("[data-add-block]").forEach((btn) => {
      btn.addEventListener("click", () => addWidget(btn.dataset.addBlock));
    });
    container.querySelectorAll("[data-tpl]").forEach((btn) => {
      btn.addEventListener("click", () => applyStarterTemplate(btn.dataset.tpl));
    });
    container.querySelector("#db-ai-run")?.addEventListener("click", () => {
      const q = (container.querySelector("#db-ai-prompt")?.value || "").toLowerCase();
      if (/landing|portal|hero|site|web/.test(q)) applyStarterTemplate("landing");
      else applyStarterTemplate("executive");
    });

    // Widget selection & quick actions
    container.querySelectorAll("[data-widget-idx]").forEach((el) => {
      el.addEventListener("mousedown", (e) => {
        if (e.target.closest("[data-act-dup],[data-act-del]")) return;
        const idx = Number(el.dataset.widgetIdx);
        if (selectedIdx !== idx || settingsOpen) {
          selectedIdx = idx;
          settingsOpen = false;
          openPopover = null;
          // Preserve focus if user clicked an inline input/textarea
          const focusSel = e.target.matches("input,textarea")
            ? e.target.dataset.inlineMd != null
              ? `[data-inline-md="${idx}"]`
              : e.target.dataset.inlineTitle != null
              ? `[data-inline-title="${idx}"]`
              : e.target.dataset.inlineDesc != null
              ? `[data-inline-desc="${idx}"]`
              : null
            : null;
          render();
          if (focusSel) {
            const target = container.querySelector(focusSel);
            target?.focus();
          }
        }
      });
    });

    container.querySelectorAll("[data-act-dup]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const idx = Number(btn.dataset.actDup);
        pushHistory();
        const copy = structuredClone(draft.tiles[idx]);
        copy.layout = { ...copy.layout, y: (copy.layout?.y || 0) + (copy.layout?.h || 4) };
        draft.tiles.push(copy);
        selectedIdx = draft.tiles.length - 1;
        schedulePreview();
        render();
      });
    });

    container.querySelectorAll("[data-act-del]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const idx = Number(btn.dataset.actDel);
        pushHistory();
        draft.tiles.splice(idx, 1);
        selectedIdx = null;
        schedulePreview();
        render();
      });
    });

    // Inline editing on widgets
    container.querySelectorAll("[data-inline-md]").forEach((ta) => {
      ta.addEventListener("input", () => {
        const idx = Number(ta.dataset.inlineMd);
        draft.tiles[idx].markdown = ta.value;
        dirty = true;
      });
    });
    container.querySelectorAll("[data-inline-title]").forEach((inp) => {
      inp.addEventListener("input", () => {
        const idx = Number(inp.dataset.inlineTitle);
        draft.tiles[idx].title = inp.value || "Widget title";
        dirty = true;
      });
    });
    container.querySelectorAll("[data-inline-desc]").forEach((inp) => {
      inp.addEventListener("input", () => {
        const idx = Number(inp.dataset.inlineDesc);
        draft.tiles[idx].description = inp.value;
        dirty = true;
      });
    });
    container.querySelectorAll("[data-quick-bind]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        selectedIdx = Number(btn.dataset.quickBind);
        inspectorTab = "content";
        settingsOpen = false;
        render();
        container.querySelector("#db-in-measure")?.focus();
      });
    });

    // Image dropzone interactions (URL, Browse, Drag & Drop, Workspace Gallery)
    container.querySelectorAll("[data-img-url]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const idx = Number(btn.dataset.imgUrl);
        const url = prompt("Paste image URL (https://…):");
        if (url && url.trim()) {
          pushHistory();
          draft.tiles[idx].imageUrl = url.trim();
          render();
        }
      });
    });
    container.querySelectorAll("[data-img-browse]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const idx = Number(btn.dataset.imgBrowse);
        container.querySelector(`[data-img-file="${idx}"]`)?.click();
      });
    });
    container.querySelectorAll("[data-img-file]").forEach((inp) => {
      inp.addEventListener("change", () => {
        const file = inp.files?.[0];
        if (!file) return;
        const idx = Number(inp.dataset.imgFile);
        const reader = new FileReader();
        reader.onload = () => {
          pushHistory();
          draft.tiles[idx].imageUrl = String(reader.result || "");
          render();
        };
        reader.readAsDataURL(file);
      });
    });
    container.querySelectorAll("[data-img-gallery]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const idx = Number(btn.dataset.imgGallery);
        pushHistory();
        draft.tiles[idx].imageUrl = WORKSPACE_IMAGES[0].url;
        selectedIdx = idx;
        inspectorTab = "content";
        render();
      });
    });
    container.querySelectorAll("[data-clear-img]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const idx = Number(btn.dataset.clearImg);
        pushHistory();
        draft.tiles[idx].imageUrl = "";
        render();
      });
    });
    container.querySelectorAll("[data-img-drop]").forEach((zone) => {
      zone.addEventListener("dragover", (e) => {
        e.preventDefault();
        zone.classList.add("drag-over");
      });
      zone.addEventListener("dragleave", () => zone.classList.remove("drag-over"));
      zone.addEventListener("drop", (e) => {
        e.preventDefault();
        zone.classList.remove("drag-over");
        const file = e.dataTransfer?.files?.[0];
        if (!file || !file.type.startsWith("image/")) return;
        const idx = Number(zone.dataset.imgDrop);
        const reader = new FileReader();
        reader.onload = () => {
          pushHistory();
          draft.tiles[idx].imageUrl = String(reader.result || "");
          render();
        };
        reader.readAsDataURL(file);
      });
    });

    // Drag-to-Move & 3-Handle Resize on 12-column Grid Stage
    const stage = container.querySelector("#db-stage");
    if (stage) {
      const startGridInteraction = (e, idx, mode) => {
        e.preventDefault();
        e.stopPropagation();
        const tile = draft.tiles[idx];
        const stageRect = stage.getBoundingClientRect();
        const colPx = stageRect.width / COLS;
        const rowPx = ROW_H + GAP;
        const startX = e.clientX;
        const startY = e.clientY;
        const orig = { ...tile.layout };

        const ghost = document.createElement("div");
        ghost.className = "db-snap-ghost";
        const badge = document.createElement("div");
        badge.className = "db-snap-badge";
        ghost.appendChild(badge);
        stage.appendChild(ghost);

        const widgetEl = stage.querySelector(`[data-widget-idx="${idx}"]`);
        widgetEl?.classList.add("dragging");

        let cur = { ...orig };
        const paintGhost = () => {
          ghost.style.left = `${(cur.x / COLS) * 100}%`;
          ghost.style.width = `${(cur.w / COLS) * 100}%`;
          ghost.style.top = `${cur.y * rowPx}px`;
          ghost.style.height = `${cur.h * ROW_H + (cur.h - 1) * GAP}px`;
          badge.textContent = mode === "move" ? `col ${cur.x + 1}, row ${cur.y + 1}` : `${cur.w} × ${cur.h}`;
        };
        paintGhost();

        const onMove = (ev) => {
          const dxCols = Math.round((ev.clientX - startX) / colPx);
          const dyRows = Math.round((ev.clientY - startY) / rowPx);
          if (mode === "move") {
            cur.x = Math.max(0, Math.min(COLS - orig.w, orig.x + dxCols));
            cur.y = Math.max(0, orig.y + dyRows);
          } else {
            if (mode === "e" || mode === "se") {
              cur.w = Math.max(2, Math.min(COLS - orig.x, orig.w + dxCols));
            }
            if (mode === "s" || mode === "se") {
              cur.h = Math.max(1, Math.min(24, orig.h + dyRows));
            }
          }
          paintGhost();
        };

        const onUp = () => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          ghost.remove();
          widgetEl?.classList.remove("dragging");
          if (cur.x !== orig.x || cur.y !== orig.y || cur.w !== orig.w || cur.h !== orig.h) {
            pushHistory();
            tile.layout = { ...tile.layout, ...cur };
            tile.colSpan = cur.w;
            tile.width = cur.w >= 10 ? "FULL" : "HALF";
            render();
          }
        };

        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
      };

      stage.querySelectorAll("[data-drag-handle]").forEach((handle) => {
        handle.addEventListener("pointerdown", (e) => {
          const idx = Number(handle.dataset.dragHandle);
          selectedIdx = idx;
          startGridInteraction(e, idx, "move");
        });
      });

      stage.querySelectorAll("[data-resize]").forEach((handle) => {
        handle.addEventListener("pointerdown", (e) => {
          const idx = Number(handle.dataset.resizeIdx);
          selectedIdx = idx;
          startGridInteraction(e, idx, handle.dataset.resize);
        });
      });
    }

    // Inspector Bindings
    container.querySelector("#db-open-settings")?.addEventListener("click", () => {
      settingsOpen = true;
      render();
    });
    container.querySelector("#db-close-settings")?.addEventListener("click", () => {
      settingsOpen = false;
      render();
    });
    container.querySelector("#db-deselect")?.addEventListener("click", () => {
      selectedIdx = null;
      render();
    });
    container.querySelectorAll("[data-insp-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        inspectorTab = btn.dataset.inspTab;
        render();
      });
    });

    // Settings & Theme controls
    container.querySelectorAll("[data-theme-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const preset = THEME_PRESETS[btn.dataset.themePreset];
        if (!preset) return;
        pushHistory();
        draft.theme = { ...preset };
        render();
      });
    });
    container.querySelector("#db-th-canvas")?.addEventListener("input", (e) => {
      draft.theme.canvasBg = e.target.value;
      render();
    });
    container.querySelector("#db-th-card")?.addEventListener("input", (e) => {
      draft.theme.cardBg = e.target.value;
      render();
    });
    container.querySelector("#db-th-accent")?.addEventListener("input", (e) => {
      draft.theme.accentColor = e.target.value;
      render();
    });
    container.querySelector("#db-th-radius")?.addEventListener("input", (e) => {
      draft.theme.borderRadius = Number(e.target.value);
      render();
    });
    container.querySelector("#db-th-grid")?.addEventListener("change", (e) => {
      draft.theme.gridLines = e.target.checked;
      render();
    });
    container.querySelector("#db-set-desc")?.addEventListener("input", (e) => {
      draft.description = e.target.value;
      dirty = true;
    });
    container.querySelector("#db-set-filter-lbl")?.addEventListener("input", (e) => {
      draft.filterLabel = e.target.value;
      dirty = true;
    });

    // Selected widget inspector controls
    const sel = selectedIdx !== null ? draft.tiles[selectedIdx] : null;
    if (sel && !settingsOpen) {
      container.querySelector("#db-in-measure")?.addEventListener("change", (e) => {
        pushHistory();
        const mId = e.target.value;
        if (!mId) {
          delete sel.measureId;
          delete sel.measureVersion;
        } else {
          const m = measures.find((x) => x.id === mId);
          sel.measureId = m.id;
          sel.measureVersion = m.version;
          if (!sel.title || sel.title === "Widget title") sel.title = m.name;
          sel.targetValue = m.targetValue ?? null;
          autoFixTileForMeasure(sel);
        }
        schedulePreview(60);
        render();
      });

      container.querySelectorAll("[data-chart-pick]").forEach((btn) => {
        btn.addEventListener("click", () => {
          pushHistory();
          sel.chart = btn.dataset.chartPick;
          autoFixTileForMeasure(sel);
          schedulePreview(60);
          render();
        });
      });

      container.querySelector("#db-in-group")?.addEventListener("change", (e) => {
        pushHistory();
        sel.view = { ...(sel.view || { grain: "CATEGORY" }), group: e.target.value };
        schedulePreview(60);
        render();
      });
      container.querySelector("#db-in-grain")?.addEventListener("change", (e) => {
        pushHistory();
        sel.view = { ...(sel.view || { group: "" }), grain: e.target.value };
        schedulePreview(60);
        render();
      });
      container.querySelector("#db-in-sec")?.addEventListener("change", (e) => {
        pushHistory();
        sel.view = { ...(sel.view || { group: "", grain: "CATEGORY" }), secondaryGroup: e.target.value };
        schedulePreview(60);
        render();
      });
      container.querySelector("#db-in-win")?.addEventListener("change", (e) => {
        pushHistory();
        sel.view = { ...(sel.view || { group: "", grain: "CATEGORY" }), windowCalc: e.target.value };
        schedulePreview(60);
        render();
      });
      container.querySelector("#db-in-filter")?.addEventListener("change", (e) => {
        pushHistory();
        sel.filterField = e.target.value;
        if (sel.filterField && !draft.filterLabel) draft.filterLabel = sel.filterField;
        schedulePreview(60);
      });
      container.querySelector("#db-in-target")?.addEventListener("input", (e) => {
        sel.targetValue = e.target.value === "" ? null : Number(e.target.value);
        schedulePreview(200);
      });
      container.querySelector("#db-in-pol")?.addEventListener("change", (e) => {
        setMetricPolarity(sel.measureId || sel.title, e.target.value);
        mountLiveCharts();
      });
      container.querySelector("#db-in-fc")?.addEventListener("change", (e) => {
        sel.showForecast = e.target.checked;
        schedulePreview(60);
      });
      container.querySelector("#db-in-anom")?.addEventListener("change", (e) => {
        sel.showAnomalies = e.target.checked;
        schedulePreview(60);
      });

      // Non-data content bindings
      container.querySelector("#db-in-md")?.addEventListener("input", (e) => {
        sel.markdown = e.target.value;
        const ta = container.querySelector(`[data-inline-md="${selectedIdx}"]`);
        if (ta) ta.value = e.target.value;
        dirty = true;
      });
      container.querySelector("#db-in-fsize")?.addEventListener("change", (e) => {
        pushHistory();
        sel.style = { ...(sel.style || {}), fontSize: e.target.value };
        render();
      });
      container.querySelector("#db-in-align")?.addEventListener("change", (e) => {
        pushHistory();
        sel.style = { ...(sel.style || {}), align: e.target.value };
        render();
      });
      container.querySelector("#db-in-imgurl")?.addEventListener("change", (e) => {
        pushHistory();
        sel.imageUrl = e.target.value.trim();
        render();
      });
      container.querySelector("#db-in-fit")?.addEventListener("change", (e) => {
        pushHistory();
        sel.style = { ...(sel.style || {}), fit: e.target.value };
        render();
      });
      container.querySelector("#db-in-link")?.addEventListener("change", (e) => {
        pushHistory();
        sel.linkUrl = e.target.value.trim();
        render();
      });
      container.querySelectorAll("[data-preset-img]").forEach((btn) => {
        btn.addEventListener("click", () => {
          pushHistory();
          sel.imageUrl = WORKSPACE_IMAGES[Number(btn.dataset.presetImg)].url;
          render();
        });
      });
      container.querySelector("#db-in-title")?.addEventListener("input", (e) => {
        sel.title = e.target.value;
        dirty = true;
        const host = container.querySelector(`[data-static-host="${selectedIdx}"]`);
        if (host) renderStaticWidgetContent(host, sel, { interactive: false });
      });
      container.querySelector("#db-in-desc")?.addEventListener("input", (e) => {
        sel.description = e.target.value;
        dirty = true;
        const host = container.querySelector(`[data-static-host="${selectedIdx}"]`);
        if (host) renderStaticWidgetContent(host, sel, { interactive: false });
      });
      container.querySelector("#db-in-btnlbl")?.addEventListener("input", (e) => {
        sel.buttonLabel = e.target.value;
        dirty = true;
        const host = container.querySelector(`[data-static-host="${selectedIdx}"]`);
        if (host) renderStaticWidgetContent(host, sel, { interactive: false });
      });
      container.querySelector("#db-in-btnact")?.addEventListener("change", (e) => {
        sel.buttonAction = e.target.value;
        dirty = true;
      });
      container.querySelector("#db-in-btntgt")?.addEventListener("input", (e) => {
        sel.buttonTarget = e.target.value;
        dirty = true;
      });
      container.querySelector("#db-in-variant")?.addEventListener("change", (e) => {
        pushHistory();
        sel.style = { ...(sel.style || {}), variant: e.target.value };
        render();
      });
      container.querySelector("#db-in-flbl")?.addEventListener("input", (e) => {
        sel.filterConfig = { ...(sel.filterConfig || { field: "", kind: "SELECT", defaultValue: "" }), label: e.target.value };
        sel.title = e.target.value || "Filter";
        const host = container.querySelector(`[data-static-host="${selectedIdx}"]`);
        if (host) renderStaticWidgetContent(host, sel, { interactive: false });
      });
      container.querySelector("#db-in-fdef")?.addEventListener("input", (e) => {
        sel.filterConfig = { ...(sel.filterConfig || { field: "", label: "Filter", kind: "SELECT" }), defaultValue: e.target.value };
      });

      // Style tab
      container.querySelectorAll("[data-sw-bg]").forEach((btn) => {
        btn.addEventListener("click", () => {
          pushHistory();
          const bg = btn.dataset.swBg;
          const darkBg = bg === "#0f172a" || bg === "#1e293b";
          sel.style = { ...(sel.style || {}), bg, ...(darkBg ? { textColor: "#f8fafc" } : {}) };
          render();
        });
      });
      container.querySelector("#db-st-bg")?.addEventListener("change", (e) => {
        pushHistory();
        sel.style = { ...(sel.style || {}), bg: e.target.value.trim() };
        render();
      });
      container.querySelector("#db-st-txt")?.addEventListener("input", (e) => {
        sel.style = { ...(sel.style || {}), textColor: e.target.value };
        render();
      });
      container.querySelector("#db-st-bdr")?.addEventListener("change", (e) => {
        pushHistory();
        sel.style = { ...(sel.style || {}), borderColor: e.target.value.trim() };
        render();
      });
      container.querySelector("#db-st-rad")?.addEventListener("change", (e) => {
        pushHistory();
        sel.style = { ...(sel.style || {}), borderRadius: e.target.value === "" ? undefined : Number(e.target.value) };
        render();
      });
      container.querySelector("#db-st-pad")?.addEventListener("change", (e) => {
        pushHistory();
        sel.style = { ...(sel.style || {}), padding: e.target.value || undefined };
        render();
      });
      container.querySelector("#db-st-shd")?.addEventListener("change", (e) => {
        pushHistory();
        sel.style = { ...(sel.style || {}), shadow: e.target.value || undefined };
        render();
      });
      container.querySelector("#db-st-reset")?.addEventListener("click", () => {
        pushHistory();
        sel.style = {};
        render();
      });

      // Layout tab
      const updateLay = (key, val) => {
        pushHistory();
        sel.layout = { ...(sel.layout || { x: 0, y: 0, w: 6, h: 5 }), [key]: Number(val) };
        if (key === "w") {
          sel.layout.w = Math.max(2, Math.min(COLS, sel.layout.w));
          sel.layout.x = Math.min(sel.layout.x, COLS - sel.layout.w);
          sel.colSpan = sel.layout.w;
          sel.width = sel.layout.w >= 10 ? "FULL" : "HALF";
        }
        render();
      };
      container.querySelector("#db-lay-x")?.addEventListener("change", (e) => updateLay("x", Math.max(0, Math.min(COLS - (sel.layout?.w || 6), Number(e.target.value)))));
      container.querySelector("#db-lay-y")?.addEventListener("change", (e) => updateLay("y", Math.max(0, Number(e.target.value))));
      container.querySelector("#db-lay-w")?.addEventListener("change", (e) => updateLay("w", e.target.value));
      container.querySelector("#db-lay-h")?.addEventListener("change", (e) => updateLay("h", Math.max(1, Math.min(24, Number(e.target.value)))));
      container.querySelector("#db-lay-page")?.addEventListener("change", (e) => {
        pushHistory();
        sel.page = e.target.value;
        activePage = e.target.value;
        render();
      });
      container.querySelector("#db-lay-dup")?.addEventListener("click", () => {
        container.querySelector(`[data-act-dup="${selectedIdx}"]`)?.click();
      });
      container.querySelector("#db-lay-del")?.addEventListener("click", () => {
        container.querySelector(`[data-act-del="${selectedIdx}"]`)?.click();
      });
    }
  }

  // Keyboard shortcuts (Undo, Redo, Save, Duplicate, Delete, Arrow nudge/resize)
  const onKeyDown = (e) => {
    if (!container.isConnected) {
      window.removeEventListener("keydown", onKeyDown);
      return;
    }
    const inEditable = e.target.matches("input, textarea, select, [contenteditable]");
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      container.querySelector("#db-save")?.click();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !inEditable) {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y" && !inEditable) {
      e.preventDefault();
      redo();
      return;
    }
    if (inEditable || selectedIdx === null) return;
    const sel = draft.tiles[selectedIdx];
    if (!sel) return;

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
      e.preventDefault();
      container.querySelector(`[data-act-dup="${selectedIdx}"]`)?.click();
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      container.querySelector(`[data-act-del="${selectedIdx}"]`)?.click();
    } else if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
      e.preventDefault();
      pushHistory();
      const l = sel.layout;
      if (e.altKey) {
        if (e.key === "ArrowRight") l.w = Math.min(COLS - l.x, l.w + 1);
        if (e.key === "ArrowLeft") l.w = Math.max(2, l.w - 1);
        if (e.key === "ArrowDown") l.h = Math.min(24, l.h + 1);
        if (e.key === "ArrowUp") l.h = Math.max(1, l.h - 1);
        sel.colSpan = l.w;
      } else {
        if (e.key === "ArrowRight") l.x = Math.min(COLS - l.w, l.x + 1);
        if (e.key === "ArrowLeft") l.x = Math.max(0, l.x - 1);
        if (e.key === "ArrowDown") l.y = l.y + 1;
        if (e.key === "ArrowUp") l.y = Math.max(0, l.y - 1);
      }
      render();
    }
  };
  window.addEventListener("keydown", onKeyDown);

  if (initialTemplate) {
    applyStarterTemplate(initialTemplate);
  } else {
    render();
    if (draft.tiles.some((t) => t.measureId)) {
      schedulePreview(80);
    }
  }
}
