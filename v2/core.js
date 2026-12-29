// Veridian Studio v2 — Core State, Lean Data Loader, Polarity-Aware Formatting & Drawer
import { formatNumber } from "../report-charts.js";

export const DEMO_PREF_KEY = "veridian.demoData";
const POLARITY_PREF_KEY = "veridian.v2.polarity";

export const BIZ_CLASS = {
  "EU-RESTRICTED": "Confidential — Executive",
  "TLP:AMBER": "Restricted — Internal",
  INTERNAL: "Company Internal",
  PUBLIC: "Public"
};

let savedPolarities = {};
try {
  savedPolarities = JSON.parse(localStorage.getItem(POLARITY_PREF_KEY) || "{}");
} catch {
  savedPolarities = {};
}

export const v2 = {
  route: "home",
  subRoute: {
    explore: "sql",
    data: "catalog",
    automate: "jobs",
    inbox: "alerts",
    admin: "system"
  },
  demoData: localStorage.getItem(DEMO_PREF_KEY) === "on",
  token: sessionStorage.getItem("veridian_session_token") || null,
  personaId: sessionStorage.getItem("demoRole") || "persona-director",

  // Core loaded on boot (6 lean calls instead of 23!)
  bootstrap: null,
  brand: null,
  datasets: [],
  reports: [],
  measures: [],
  metricsPayload: { metrics: [], events: [], scheduled: false },
  unreadDeliveries: 0,
  unavailable: [],

  // Contextual navigation handoff (preserves selection across views!)
  activeReportId: new URLSearchParams(location.search).get("report") || null,
  activeReportFilter: null,
  reportStudioMode: false,
  selectedTileIndex: 0,
  createNewReportDraft: false,

  askContext: null, // { measureKey, prompt, scope }
  selectedDatasetId: null,
  selectedMeasureId: "",
  preselectedSql: "",
  subscriptionReportId: null,

  // Lazy caches loaded only when visiting Data / Automate / Inbox / Admin
  objects: null,
  proposals: null,
  engines: null,
  connectorsPayload: null,
  jobsPayload: null,
  workflows: null,
  transforms: null,
  notebooks: null,
  opsOverview: null,
  localLlm: null,
  adminOverview: null,
  auditPayload: null,
  gdprSubjects: null,
  mapInstance: null
};

export function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

let toastTimer = null;
export function toast(msg, isError = false) {
  const el = document.getElementById("v2-toast");
  if (!el) return;
  el.textContent = msg;
  el.className = isError ? "v2-toast error" : "v2-toast";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), 4800);
}

export function workspaceHeaders() {
  return {
    ...(v2.token ? { Authorization: "Bearer " + v2.token } : { "x-persona-id": v2.personaId }),
    "x-processing-purpose": "GENERAL_ANALYTICS",
    "x-veridian-demo-data": v2.demoData ? "on" : "off"
  };
}

export async function api(path, options = {}) {
  const headers = {
    ...workspaceHeaders(),
    ...(options.headers || {})
  };
  if (options.body !== undefined && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(path, { ...options, headers });
  if (!res.ok) {
    const txt = await res.text();
    if (res.status === 401 && v2.token && path !== "/api/auth/login") {
      sessionStorage.removeItem("veridian_session_token");
      v2.token = null;
      location.reload();
    }
    let message = txt;
    let code = null;
    try {
      const parsed = JSON.parse(txt);
      message = parsed.error || txt;
      code = parsed.code || null;
    } catch {}
    throw Object.assign(new Error(message || `HTTP ${res.status}`), { status: res.status, code });
  }
  const ct = res.headers.get("content-type") || "";
  return ct.includes("application/json") ? res.json() : res.text();
}

export async function setDemoData(enabled) {
  const boot = await api("/api/bootstrap", {
    headers: { "x-veridian-demo-data": enabled ? "on" : "off" }
  });
  if (Boolean(boot.demoData) !== enabled) {
    throw new Error("The workspace could not switch demo data.");
  }
  localStorage.setItem(DEMO_PREF_KEY, enabled ? "on" : "off");
  location.hash = "#plan";
  location.reload();
}

/**
 * Deduplicated, consistent metric number + unit formatting.
 * Fixes doubled labels like "1.714.000,00 € EUR" -> "€1,714,000" or "25%".
 */
export function formatMetricValue(value, currency = "", unit = "") {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "—";
  const num = Number(value);
  const cleanCurr = (currency || "").trim().toUpperCase();
  const cleanUnit = (unit || "").trim();

  if (cleanCurr) {
    try {
      const maxFrac = Number.isInteger(num) && Math.abs(num) >= 100 ? 0 : 2;
      return new Intl.NumberFormat(undefined, {
        style: "currency",
        currency: cleanCurr,
        maximumFractionDigits: maxFrac
      }).format(num);
    } catch {}
  }

  if (cleanUnit === "%") {
    const formatted = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(num);
    return `${formatted}%`;
  }

  const base = formatNumber(num, "");
  if (!cleanUnit) return base;
  // Never append unit if it matches currency code already rendered
  if (cleanCurr && cleanUnit.toUpperCase() === cleanCurr) return base;
  return `${base} ${cleanUnit}`;
}

/**
 * Determines whether a metric's target is a FLOOR (higher is better, e.g. Revenue, Margin)
 * or a CEILING (lower is better, e.g. Late Order Rate, Churn, Risk, Error, Defect, Cost).
 */
export function getMetricPolarity(tileOrMeasure) {
  const key = tileOrMeasure?.measureId || tileOrMeasure?.id || tileOrMeasure?.title || tileOrMeasure?.name || "";
  if (key && savedPolarities[key]) return savedPolarities[key];

  // Check if a live threshold alert monitor defines direction === "ABOVE" (ceiling breach)
  const label = `${tileOrMeasure?.title || ""} ${tileOrMeasure?.measureName || ""} ${tileOrMeasure?.name || ""}`.toLowerCase();
  const matchingMonitor = (v2.metricsPayload?.metrics || []).find(
    (m) => m.direction === "ABOVE" && m.threshold != null && label && m.name &&
      (label.includes("late") && m.name.toLowerCase().includes("late"))
  );
  if (matchingMonitor) return "LOWER_IS_BETTER";

  if (/\b(late|delay|breach|error|defect|churn|cancel|return|incident|risk|overdue|loss|downtime|sla\s*breach)\b/i.test(label)) {
    return "LOWER_IS_BETTER";
  }
  return "HIGHER_IS_BETTER";
}

export function setMetricPolarity(key, polarity) {
  if (!key) return;
  savedPolarities[key] = polarity;
  try {
    localStorage.setItem(POLARITY_PREF_KEY, JSON.stringify(savedPolarities));
  } catch {}
}

/**
 * Evaluates actual vs target respecting HIGHER_IS_BETTER vs LOWER_IS_BETTER.
 * Fixes Astra Finding #2 ("Late Order Rate 25% vs 15% ceiling shows 100% teal completion").
 */
export function evaluateTargetStatus(value, target, currency = "", unit = "", polarity = "HIGHER_IS_BETTER") {
  if (value == null || target == null || Number.isNaN(Number(value)) || Number.isNaN(Number(target)) || target <= 0) {
    return null;
  }
  const actual = Number(value);
  const goal = Number(target);
  const isPct = (unit || "").trim() === "%";
  const formattedGoal = formatMetricValue(goal, currency, unit);

  if (polarity === "LOWER_IS_BETTER") {
    const diff = actual - goal;
    const breached = diff > 0;
    const diffLabel = isPct
      ? `${Math.abs(diff).toFixed(1)} pp ${breached ? "over" : "under"} ${formattedGoal} ceiling`
      : `${formatMetricValue(Math.abs(diff), currency, unit)} ${breached ? "over" : "under"} ${formattedGoal} ceiling`;
    const ratioPct = Math.min(100, Math.max(4, (actual / (goal * 1.5)) * 100));
    return {
      breached,
      tone: breached ? "breach" : actual >= goal * 0.9 ? "warn" : "ok",
      pillClass: breached ? "v2-pill-red" : "v2-pill-green",
      headline: breached ? `Breach · +${diffLabel}` : `Within limit · ${diffLabel}`,
      goalText: `Ceiling: ${formattedGoal}`,
      barPct: breached ? 100 : ratioPct
    };
  }

  const diff = actual - goal;
  const met = diff >= 0;
  const pctOfGoal = (actual / goal) * 100;
  const diffLabel = isPct
    ? `${met ? "+" : "−"}${Math.abs(diff).toFixed(1)} pp vs ${formattedGoal} goal`
    : `${pctOfGoal.toFixed(0)}% of ${formattedGoal} goal`;
  return {
    breached: !met && pctOfGoal < 80,
    tone: met ? "ok" : pctOfGoal >= 85 ? "warn" : "breach",
    pillClass: met ? "v2-pill-green" : pctOfGoal >= 85 ? "v2-pill-amber" : "v2-pill-red",
    headline: met ? `On target · ${diffLabel}` : diffLabel,
    goalText: `Goal: ${formattedGoal}`,
    barPct: Math.min(100, Math.max(0, pctOfGoal))
  };
}

export function renderPolarityGaugeSvg(value, target, currency, unit, polarity) {
  const num = value == null ? 0 : Number(value);
  const max = target && target > 0 ? Math.max(target * 1.35, num * 1.1) : Math.max(100, num * 1.25 || 100);
  const pct = Math.max(0, Math.min(1, num / max));
  const angle = -Math.PI + pct * Math.PI;
  const r = 72, cx = 100, cy = 90;
  const x = cx + Math.cos(angle) * r;
  const y = cy + Math.sin(angle) * r;
  const status = evaluateTargetStatus(value, target, currency, unit, polarity);
  const stroke = !status ? "#047857" : status.tone === "breach" ? "#be123c" : status.tone === "warn" ? "#d97706" : "#047857";
  return `<div style="display:flex;flex-direction:column;align-items:center">
    <svg viewBox="0 0 200 112" width="196" height="110">
      <path d="M 28 90 A 72 72 0 0 1 172 90" fill="none" stroke="#e5e7eb" stroke-width="13" stroke-linecap="round"/>
      <path d="M 28 90 A 72 72 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)}" fill="none" stroke="${stroke}" stroke-width="13" stroke-linecap="round"/>
      <text x="100" y="80" text-anchor="middle" font-size="18" font-weight="700" fill="#0f172a">${esc(formatMetricValue(value, currency, unit))}</text>
      <text x="100" y="99" text-anchor="middle" font-size="10.5" fill="#64748b">${esc(status ? status.goalText : unit || "")}</text>
    </svg>
    ${status ? `<span class="v2-pill ${status.pillClass}">${esc(status.headline)}</span>` : ""}
  </div>`;
}

/**
 * Reasons for unavailable operations, used by control handlers.
 */
export function demoRestrictionReason(capability) {
  if (!v2.demoData) return null;
  const editableInDemoAuth = v2.bootstrap?.authMode === "demo";
  const map = {
    sql_execute: "SQL execution is unavailable in this workspace.",
    connector_write: "This workspace does not allow connection changes.",
    job_run: "Job execution is unavailable in this workspace.",
    subscription_write: "Report scheduling is unavailable in this workspace.",
    writeback: "This workspace does not allow write-back.",
    admin_mutation: "This workspace does not allow administrative changes.",
    semantic_write: editableInDemoAuth ? null : "Sample workspace measures and reports are read-only in enforced authentication mode."
  };
  return map[capability] || null;
}

/* Lean Core Boot Loader (only 6 essential endpoints!) */
export async function loadCoreWorkspace() {
  const boot = await api("/api/bootstrap");
  if (Boolean(boot.demoData) !== v2.demoData) {
    v2.demoData = Boolean(boot.demoData);
  }
  const unavailable = [];
  const safe = async (label, promise, fallback) => {
    try {
      return await promise;
    } catch {
      unavailable.push(label);
      return fallback;
    }
  };

  const [brand, dsRes, repRes, semRes, metRes, delivRes] = await Promise.all([
    safe("brand", api("/api/brand"), null),
    safe("datasets", api("/api/forge/datasets"), { datasets: [] }),
    safe("reports", api("/api/forge/reports"), { reports: [] }),
    safe("measures", api("/api/forge/semantic"), { measures: [] }),
    safe("metrics", api("/api/forge/metrics"), { metrics: [], events: [], scheduled: false }),
    api("/api/forge/report-delivery/unread").catch(() => ({ count: 0 }))
  ]);

  v2.bootstrap = boot;
  v2.brand = brand;
  v2.datasets = dsRes.datasets || [];
  v2.reports = repRes.reports || [];
  v2.measures = semRes.measures || [];
  v2.metricsPayload = metRes || { metrics: [], events: [], scheduled: false };
  v2.unreadDeliveries = delivRes?.count || 0;
  v2.unavailable = unavailable;

  if (!v2.activeReportId && v2.reports.length) {
    v2.activeReportId = v2.reports[0].id;
  }
  if (!v2.selectedDatasetId && v2.datasets.length) {
    v2.selectedDatasetId = v2.datasets[0].id;
  }
  updateGlobalBadges();
}

export async function ensureObjectsAndProposals(force = false) {
  if (!force && v2.objects !== null && v2.proposals !== null) return;
  const [objRes, minRes] = await Promise.all([
    api("/api/core/objects").catch(() => ({ objects: [] })),
    api("/api/minerva/state").catch(() => ({ stagedProposals: [], config: null }))
  ]);
  v2.objects = objRes.objects || [];
  v2.proposals = minRes.stagedProposals || minRes.proposals || [];
}

export function updateGlobalBadges() {
  const unreadAlerts = (v2.metricsPayload?.events || []).filter((e) => !e.acknowledged).length;
  const activeBreaches = (v2.metricsPayload?.metrics || []).filter((m) => m.breached).length;
  const pendingReviews = (v2.proposals || []).filter((p) => p.status === "PENDING_HUMAN_REVIEW").length;
  const totalInbox = unreadAlerts || activeBreaches + v2.unreadDeliveries + pendingReviews;

  const badge = document.getElementById("v2-inbox-badge");
  if (badge) {
    badge.textContent = String(totalInbox);
    badge.classList.toggle("hidden", totalInbox === 0);
  }
}

/* Right Slide-Over Drawer Controller */
export function openDrawer({ eyebrow = "Details", title = "", html = "", onMount = null }) {
  const backdrop = document.getElementById("v2-drawer-backdrop");
  const drawer = document.getElementById("v2-drawer");
  const eyebrowEl = document.getElementById("v2-drawer-eyebrow");
  const titleEl = document.getElementById("v2-drawer-title");
  const bodyEl = document.getElementById("v2-drawer-body");
  if (!drawer || !bodyEl) return;

  eyebrowEl.textContent = eyebrow;
  titleEl.textContent = title;
  bodyEl.innerHTML = html;
  backdrop.classList.remove("hidden");
  drawer.classList.remove("hidden");
  if (typeof onMount === "function") onMount(bodyEl);
}

export function closeDrawer() {
  document.getElementById("v2-drawer-backdrop")?.classList.add("hidden");
  document.getElementById("v2-drawer")?.classList.add("hidden");
}
