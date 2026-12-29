export const BIZ_CLASS = {
  "EU-RESTRICTED": "Confidential — Executive",
  "TLP:AMBER": "Restricted — Internal",
  INTERNAL: "Company Internal",
  PUBLIC: "Public"
};

export const TAB_META = {
  overview: ["Executive Overview", "Unified European operations, live data pipelines, and governed BI"],
  catalog: ["Data Catalog, Governance & Write-Back", "Column profiling, PII masking, Row-Level Security, BI lineage, SLAs & write-back tables"],
  sqllab: ["SQL Lab (DuckDB v2)", "Parameterized analytical SQL, query history, Excel export, materialized views & live federation"],
  analysis: ["Semantic Studio & Formulas", "Governed measures, formulas, multi-hop joins, relative/fiscal calendars & 2D pivots"],
  analyst: ["AI Analyst", "Natural-language KPI comparisons, root-cause drivers, forecasts & record drill-through"],
  reports: ["Dashboards & Reports", "Multi-page 12-column dashboards, 20+ visualizations, XLSX/PDF export & signed embeds"],
  delivery: ["Subscriptions & Inbox", "Hourly, daily, weekly & monthly report schedules with Email, Slack, Teams & Webhooks"],
  metrics: ["Metrics & Alerts", "Proactive KPI threshold monitors with snooze, revision tracking & channel routing"],
  connectors: ["Data Connectors & CSV Upload", "Connect 166+ warehouses, ERPs, SaaS APIs, security logs, healthcare feeds, or custom REST/GraphQL"],
  jobs: ["Jobs & Reload Orchestrator", "Chain connectors, SQL views, transforms, workflows & SLAs on recurring cron schedules"],
  datahub: ["Notebooks, Transforms & SDKs", "Vectorized DuckDB SQL, collaborative Python/SQL notebooks, transforms, SLAs, and SDKs"],
  apps: ["Workflows & App Builder", "Visual business automation and interactive no-code dashboards with cross-filtering"],
  operations: ["Operations, Map & Cases", "OpenLayers European map, supply chain impact simulator, cases, evidence & field dispatch"],
  copilot: ["Copilot AI, RAG & Agents", "Configure Ollama/Mistral LLMs, PDF/image OCR, hybrid semantic search, custom agents & approvals"],
  control: ["Control, GDPR & Fleet IT", "SCIM users, projects, encrypted secrets vault, tenant shards, drift reconciler & GDPR audit"],
  plan: ["My Plan & API Keys", "View your active Veridian EU Cloud plan, monthly API allowance, and scoped tenant API keys"]
};

const demoPreference = "veridian.demoData";
const returnToPlan = sessionStorage.getItem("veridian.returnToPlan") === "yes";
sessionStorage.removeItem("veridian.returnToPlan");

export const state = {
  demoData: localStorage.getItem(demoPreference) === "on",
  tab: returnToPlan ? "plan" : new URLSearchParams(location.search).has("report") ? "reports" : "overview",
  pendingReportId: new URLSearchParams(location.search).get("report") || null,
  activeReportId: null,
  subscriptionReportId: null,
  token: sessionStorage.getItem("veridian_session_token") || null,
  personaId: sessionStorage.getItem("demoRole") || "persona-director",
  bootstrap: null,
  connectors: [],
  connectorCatalog: [],
  workflows: [],
  notebooks: [],
  transforms: [],
  columnLineage: [],
  dlqEntries: [],
  apps: [],
  activeAppView: null,
  appCrossFilter: null,
  geofences: [],
  dossiers: [],
  evidence: [],
  resources: [],
  minervaConfig: null,
  localLlm: null,
  agents: [],
  prompts: [],
  models: [],
  engines: null,
  shard: null,
  admin: null,
  fleetTelemetry: null,
  gdprSubjects: [],
  auditIntegrity: null,

  // Interactive form & output state
  connSubTab: "add",
  connDrawer: null,
  connCategory: "ALL",
  connSearch: "",
  connDriver: "POSTGRES_SQL_POLL",
  connName: "",
  connDatasetId: "",
  connIntervalSec: 0,
  connMergeKey: "id",
  connWriteMode: "UPSERT_MERGE",
  connFieldValues: {},
  connTestOut: null,
  csvName: "",
  volumeName: "",
  qlikDatasetName: "",
  qlikScript: "",
  qlikConvertOut: null,
  duckSql: "",
  duckResult: null,
  nlQuestion: "",
  nlModel: "phi4:14b",
  nlVerify: true,
  nlResult: null,
  slaResult: null,
  sdkLang: "typescript",
  sdkCode: "",
  flowRunOut: null,
  newAppName: "",
  cascadeTargetId: "",
  cascadeResult: null,
  entitySearch: "",
  copilotInput: "",
  copilotReply: null,
  selectedAgentId: "",
  agentInput: "",
  agentReply: null,
  agentTraces: [],
  evalOut: null,
  ragQuery: "",
  ragExtUrl: "",
  ragResult: null,
  k8sYaml: "",
  gdprOut: null,
  mapInstance: null,
  brand: null,
  flowEditor: null,
  mapDatasetId: "",
  mapResult: null,
  bundleOut: null
};

export function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function showToast(msg, isError = false) {
  const el = document.getElementById("toast-bar");
  if (!el) return;
  el.textContent = msg;
  el.className = isError ? "toast error" : "toast";
  setTimeout(() => {
    el.className = "toast hidden";
  }, 5500);
}

export function workspaceHeaders() {
  return {
    ...(state.token ? { Authorization: "Bearer " + state.token } : { "x-persona-id": state.personaId }),
    "x-processing-purpose": "GENERAL_ANALYTICS",
    "x-veridian-demo-data": state.demoData ? "on" : "off"
  };
}

export async function setDemoData(enabled) {
  const boot = await api("/api/bootstrap", {
    headers: { "x-veridian-demo-data": enabled ? "on" : "off" }
  });
  if (Boolean(boot.demoData) !== enabled) throw new Error("The workspace could not switch demo data.");
  localStorage.setItem(demoPreference, enabled ? "on" : "off");
  sessionStorage.setItem("veridian.returnToPlan", "yes");
  location.reload();
}

export async function api(path, options = {}) {
  const headers = {
    ...workspaceHeaders(),
    ...(options.headers || {})
  };
  if (options.body !== undefined && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(path, {
    ...options,
    headers
  });
  if (!res.ok) {
    const txt = await res.text();
    if (res.status === 401 && state.token && path !== "/api/auth/login") {
      sessionStorage.removeItem("veridian_session_token");
      state.token = null;
      location.reload();
    }
    let message = txt;
    let code = null;
    try {
      const parsed = JSON.parse(txt);
      message = parsed.error || txt;
      code = parsed.code || null;
    } catch {}
    throw Object.assign(new Error(message || "Request failed"), { status: res.status, code });
  }
  const ct = res.headers.get("content-type") || "";
  return ct.includes("application/json") ? res.json() : res.text();
}

export async function loadAll() {
  const boot = await api("/api/bootstrap");
  if (Boolean(boot.demoData) !== state.demoData) throw new Error("The demo data selection could not be loaded.");
  const unavailable = [];
  const optional = async path => {
    try { return await api(path); }
    catch (error) {
      if (error.status !== 404 || !path.startsWith("/api/citadel/tenants/")) unavailable.push(path.split("/").pop());
      throw error;
    }
  };
  const [
    objsRes,
    dsRes,
    minervaRes,
    localLlmRes,
    auditRes,
    connRes,
    flowRes,
    nbRes,
    trRes,
    dlqRes,
    appsRes,
    geoRes,
    dosRes,
    opsRes,
    agRes,
    modRes,
    engRes,
    shardRes,
    adminRes,
    recRes,
    gdprRes,
    brandRes
  ] = await Promise.all([
    optional("/api/core/objects").catch(() => ({ objects: [] })),
    optional("/api/forge/datasets").catch(() => ({ datasets: [] })),
    optional("/api/minerva/state").catch(() => ({ stagedProposals: [], config: null })),
    optional("/api/veridian/local-llm").catch(() => null),
    optional("/api/citadel/audit").catch(() => ({ integrity: null, entries: [] })),
    optional("/api/forge/connectors").catch(() => ({ connectors: [], catalog: [] })),
    optional("/api/forge/flows").catch(() => ({ workflows: [] })),
    optional("/api/forge/notebooks").catch(() => ({ notebooks: [] })),
    optional("/api/forge/code-transforms").catch(() => ({ transforms: [], columnLineage: [] })),
    optional("/api/forge/streaming/dlq").catch(() => ({ entries: [] })),
    optional("/api/forge/apps").catch(() => ({ apps: [] })),
    optional("/api/aegis/geofences").catch(() => ({ geofences: [] })),
    optional("/api/aegis/dossiers").catch(() => ({ dossiers: [] })),
    optional("/api/aegis/operations/overview").catch(() => ({ evidence: [], resources: [] })),
    optional("/api/minerva/agents/overview").catch(() => ({ agents: [], prompts: [] })),
    optional("/api/minerva/models/overview").catch(() => ({ models: [] })),
    optional("/api/citadel/engines/status").catch(() => null),
    api("/api/citadel/tenants/tenant-eu-core/shard-status").catch(() => null),
    optional("/api/citadel/admin/overview").catch(() => null),
    api("/api/citadel/reconcile/status").catch(() => ({ telemetry: null })),
    optional("/api/citadel/gdpr/subjects").catch(() => ({ subjects: [] })),
    optional("/api/brand").catch(() => null)
  ]);

  state.unavailable = unavailable;
  state.bootstrap = {
    ...boot,
    objects: objsRes.objects || [],
    datasets: dsRes.datasets || [],
    stagedProposals: minervaRes.stagedProposals || minervaRes.proposals || [],
    auditLog: auditRes.entries || []
  };
  state.auditIntegrity = auditRes.integrity || null;
  state.scheduler = connRes.scheduler;
  state.connectors = connRes.connectors || [];
  state.connectorCatalog = connRes.catalog || [];
  state.workflows = flowRes.workflows || [];
  state.notebooks = nbRes.notebooks || [];
  state.transforms = trRes.transforms || [];
  state.columnLineage = trRes.columnLineage || [];
  state.dlqEntries = dlqRes.entries || [];
  state.apps = appsRes.apps || [];
  state.geofences = geoRes.geofences || [];
  state.dossiers = dosRes.dossiers || [];
  state.evidence = opsRes.evidence || [];
  state.resources = opsRes.resources || [];
  state.minervaConfig = minervaRes.config || localLlmRes?.activeConfig || null;
  state.localLlm = localLlmRes || null;
  if (state.minervaConfig?.modelName) {
    state.nlModel = state.minervaConfig.modelName;
  }
  state.agents = agRes.agents || [];
  state.prompts = agRes.prompts || [];
  state.models = modRes.models || [];
  state.engines = engRes;
  state.shard = shardRes?.shard || null;
  state.admin = adminRes;
  state.fleetTelemetry = recRes.telemetry || null;
  state.gdprSubjects = gdprRes.subjects || [];
  state.brand = brandRes || null;
  if (!state.mapDatasetId && state.bootstrap.datasets.length > 0) {
    state.mapDatasetId = state.bootstrap.datasets[0].id;
  }

  if (!state.cascadeTargetId && state.bootstrap.objects.length > 0) {
    state.cascadeTargetId = state.bootstrap.objects[0].id;
  }

  const mini = document.getElementById("engine-mini-status");
  if (mini) {
    mini.textContent = engRes?.duckdb?.available
      ? `DuckDB ${engRes.duckdb.version} OLAP Active`
      : "Embedded SQL Core Active";
  }
}
