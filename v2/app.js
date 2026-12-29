import { prepareLab, usesServerLab } from "./jupyter-server.js?v=2";
// Veridian Studio v2 — Main Router, Single-Scroll Navigation, Split Create vs Ctrl+K Search
import { mountTileChart } from "../report-charts.js";
import {
  api,
  closeDrawer,
  esc,
  formatMetricValue,
  loadCoreWorkspace,
  toast,
  v2
} from "./core.js";
import { renderAgent } from "./views-agent.js?v=3";
import { buildUniversalEntries, loadUniversalSearchIndex, renderOmniSearch } from "./omni-search.js?v=3";
import { renderExplore, renderHome, renderReports } from "./views-bi.js?v=23";
import { renderJupyterWorkbench } from "./notebooks-ide.js?v=5";
import { renderAdmin, renderAutomate, renderData, renderDataSources, renderInbox, renderPlan, unmountFlowStudio } from "./views-platform.js?v=22";
import { renderWorkspaceTree, renderWorkspaceView } from "./sidebar-tree.js?v=10";

const ROUTE_TITLES = {
  workspace: "Workspace",
  home: "Home",
  agent: "AI Agent",
  search: "Universal Search",
  reports: "Dashboards",
  explore: "SQL Editor",
  jupyter: "Notebooks",
  sources: "Data & Sources",
  data: "Catalog",
  automate: "Jobs & Pipelines",
  inbox: "Alerts",
  admin: "Admin",
  plan: "My Plan"
};

const VALID_ROUTES = new Set(Object.keys(ROUTE_TITLES));

function parseHashRoute() {
  const raw = location.hash.replace(/^#/, "").trim().toLowerCase();
  if (VALID_ROUTES.has(raw)) return raw;
  if (new URLSearchParams(location.search).has("report")) return "reports";
  return "home";
}

export async function navigate(route, resetScroll = true) {
  if (route === "search") {
    openSearchModal();
    return;
  }
  const notebook = document.getElementById("v2-explore-body");
  if (notebook?.flushNotebook && !await notebook.flushNotebook()) return;
  notebook?.disposeNotebook?.();
  unmountFlowStudio();
  const target = VALID_ROUTES.has(route) ? route : "home";
  v2.route = target;
  if (location.hash !== `#${target}`) {
    history.replaceState(null, "", `${location.pathname}${location.search}#${target}`);
  }

  document.querySelectorAll(".v2-nav-item[data-route]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.route === target);
  });
  const titleEl = document.getElementById("v2-page-title");
  if (titleEl) titleEl.textContent = ROUTE_TITLES[target];

  const canvas = document.getElementById("v2-canvas");
  if (!canvas) return;
  // Acceptance Test: One scroll owner — always reset scrollTop to heading when entering a section!
  if (resetScroll) canvas.scrollTop = 0;

  if (target === "workspace") await renderWorkspaceView(canvas, navigate);
  else if (target === "home") await renderHome(canvas, navigate);
  else if (target === "agent") await renderAgent(canvas, navigate);
  else if (target === "search") await renderOmniSearch(canvas, navigate);
  else if (target === "reports") await renderReports(canvas, navigate);
  else if (target === "explore") await renderExplore(canvas, navigate);
  else if (target === "jupyter") await renderJupyterWorkbench(canvas, navigate);
  else if (target === "sources") await renderDataSources(canvas, navigate);
  else if (target === "data") await renderData(canvas, navigate);
  else if (target === "automate") await renderAutomate(canvas, navigate);
  else if (target === "inbox") await renderInbox(canvas, navigate);
  else if (target === "admin") await renderAdmin(canvas, navigate);
  else if (target === "plan") await renderPlan(canvas, navigate);

  // Sync active highlight in Databricks-style sidebar folder tree
  void renderWorkspaceTree(navigate, false);
}

/* ============================================================================
 * Command Palette (Ctrl+K) — Searches BOTH Classic & v2 Names, Reports, Measures & Datasets!
 * ========================================================================== */
function buildSearchDirectory() {
  const navEntries = [
    { kind: "Workspace", label: "Workspace (Folders, Notebooks & Files)", keywords: "workspace folders tree files notebooks", run: () => navigate("workspace") },
    { kind: "Workspace", label: "Home (Executive Overview)", keywords: "overview home kpis exceptions", run: () => navigate("home") },
    { kind: "Workspace", label: "AI Agent (Unified ChatGPT-Style Assistant)", keywords: "ai agent analyst copilot rag forecast timestral ask chat build", run: () => navigate("agent") },
    { kind: "Workspace", label: "Reports (Dashboards & Reports)", keywords: "dashboards reports charts pivot export", run: () => navigate("reports") },
    { kind: "Explore", label: "Explore → Measures (Semantic Studio & Formulas)", keywords: "analysis formulas semantic studio measures", run: () => { v2.subRoute.explore = "measures"; navigate("explore"); } },
    { kind: "Explore", label: "Explore → SQL Lab (DuckDB v2 & SQLite)", keywords: "sql lab duckdb query", run: () => { v2.subRoute.explore = "sql"; navigate("explore"); } },
    { kind: "Workspace", label: "Jupyter Workbench (JupyterLab IDE + Stateful Python 3.13 + DuckDB)", keywords: "jupyter jupyterlab ipynb python pandas matplotlib sklearn notebooks kernel", run: () => navigate("jupyter") },
    { kind: "Explore", label: "Explore → Notebooks (JupyterLab)", keywords: "notebooks jupyter python datahub", run: () => { v2.subRoute.explore = "notebooks"; navigate("explore"); } },
    { kind: "Data", label: "Data → Veridian Catalog & Lineage", keywords: "catalog lineage profiler columns", run: () => { v2.subRoute.data = "catalog"; navigate("data"); } },
    { kind: "Data", label: "Data → Add Data (CSV Upload & Connectors)", keywords: "connectors csv upload postgres sap databricks", run: () => { v2.subRoute.data = "add"; navigate("data"); } },
    { kind: "Data", label: "Data → Planning & Overrides (Editable Tables)", keywords: "writeback planning overrides editable tables budgets targets", run: () => { v2.subRoute.data = "writeback"; navigate("data"); } },
    { kind: "Data", label: "Data → Keys, Joins & Row-Level Security", keywords: "rls policy glossary relationships keys", run: () => { v2.subRoute.data = "policy"; navigate("data"); } },
    { kind: "Automate", label: "Automate → Jobs & Reloads", keywords: "jobs reloads cron orchestrator schedule", run: () => { v2.subRoute.automate = "jobs"; navigate("automate"); } },
    { kind: "Automate", label: "Automate → Workflows", keywords: "workflows apps automation dag node builder flow studio", run: () => { v2.subRoute.automate = "workflows"; navigate("automate"); } },
    { kind: "Automate", label: "Automate → SQL Transforms", keywords: "transforms materialize code", run: () => { v2.subRoute.automate = "transforms"; navigate("automate"); } },
    { kind: "Inbox & Ops", label: "Inbox → Alerts & Breaches (Metrics)", keywords: "metrics alerts breaches thresholds", run: () => { v2.subRoute.inbox = "alerts"; navigate("inbox"); } },
    { kind: "Inbox & Ops", label: "Inbox → Report Schedules (Subscriptions)", keywords: "subscriptions delivery schedules email digest", run: () => { v2.subRoute.inbox = "schedules"; navigate("inbox"); } },
    { kind: "Inbox & Ops", label: "Inbox → Operations, Map & Simulator", keywords: "operations map cases dispatch cascade simulator", run: () => { v2.subRoute.inbox = "ops"; navigate("inbox"); } },
    { kind: "Inbox & Ops", label: "Inbox → Action Reviews (EU AI Act Art. 14)", keywords: "approvals reviews copilot agents", run: () => { v2.subRoute.inbox = "reviews"; navigate("inbox"); } },
    { kind: "Admin", label: "Admin → System, Engines & SDKs", keywords: "control engines ollama sdk", run: () => { v2.subRoute.admin = "system"; navigate("admin"); } },
    { kind: "Admin", label: "Admin → People & SCIM Provisioning", keywords: "scim users people", run: () => { v2.subRoute.admin = "people"; navigate("admin"); } },
    { kind: "Admin", label: "Admin → Privacy & GDPR", keywords: "gdpr dsar privacy erasure", run: () => { v2.subRoute.admin = "privacy"; navigate("admin"); } },
    { kind: "Admin", label: "Admin → Audit Ledger & Release Bundles", keywords: "audit sha256 bundle export import releases", run: () => { v2.subRoute.admin = "audit"; navigate("admin"); } },
    { kind: "Account", label: "My Plan & workspace settings", keywords: "my plan billing api keys demo data classic gui switcher", run: () => navigate("plan") }
  ];

  const reportEntries = (v2.reports || []).map((r) => ({
    kind: "Report",
    label: r.name,
    keywords: "report dashboard",
    run: () => {
      v2.activeReportId = r.id;
      v2.reportStudioMode = false;
      navigate("reports");
    }
  }));

  const measureEntries = (v2.measures || []).map((m) => ({
    kind: "Measure",
    label: `${m.name} (v${m.version})`,
    keywords: `measure ${m.operation}`,
    run: () => {
      v2.selectedMeasureId = m.id;
      v2.subRoute.explore = "measures";
      navigate("explore");
    }
  }));

  const datasetEntries = (v2.datasets || []).map((d) => ({
    kind: "Dataset",
    label: `${d.name} (${d.rowCount} rows)`,
    keywords: `dataset table ${d.id}`,
    run: () => {
      // Preserves exact dataset selection when jumping to Veridian Catalog!
      v2.selectedDatasetId = d.id;
      v2.subRoute.data = "catalog";
      navigate("data");
    }
  }));

  return [...reportEntries, ...measureEntries, ...datasetEntries, ...navEntries];
}

function openSearchModal() {
  const backdrop = document.getElementById("v2-cmd-backdrop");
  const resultsEl = document.getElementById("v2-cmd-results");
  if (!backdrop || !resultsEl) return;

  backdrop.classList.remove("hidden");
  const closeAndNavigate = async (route, resetScroll = true) => {
    backdrop.classList.add("hidden");
    if (route !== "search") await navigate(route, resetScroll);
  };

  void renderOmniSearch(resultsEl, closeAndNavigate).then(() => {
    const inp = resultsEl.querySelector('input[type="search"], input[type="text"]');
    if (inp) setTimeout(() => inp.focus(), 20);
  });
}

/* ============================================================================
 * Dedicated Create Menu (Separate from Search!)
 * ========================================================================== */
let chromeBound = false;
function bindGlobalChrome() {
  if (chromeBound) return;
  chromeBound = true;
  document.querySelectorAll(".v2-nav-item[data-route]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.dataset.route === "search") v2.omniSearch = {};
      if (btn.dataset.route === "reports") {
        v2.activeReportId = null;
        v2.reportStudioMode = false;
        v2.createNewReportDraft = false;
      }
      if (btn.dataset.route === "explore") {
        v2.subRoute.explore = "sql";
      }
      if (btn.dataset.route === "automate") {
        v2.subRoute.automate = "jobs";
      }
      void navigate(btn.dataset.route);
    });
  });

  // Create menu
  const createTrigger = document.getElementById("v2-create-trigger");
  const createMenu = document.getElementById("v2-create-menu");
  createTrigger?.addEventListener("click", (e) => {
    e.stopPropagation();
    const open = createMenu.classList.toggle("hidden");
    createTrigger.setAttribute("aria-expanded", String(!open));
  });

  createMenu?.querySelectorAll("[data-create]").forEach((item) => {
    item.addEventListener("click", () => {
      createMenu.classList.add("hidden");
      const kind = item.dataset.create;
      if (kind === "report") {
        v2.createNewReportDraft = true;
        v2.reportStudioMode = true;
        void navigate("reports");
      } else if (kind === "measure") {
        v2.selectedMeasureId = "";
        v2.subRoute.explore = "measures";
        void navigate("explore");
      } else if (kind === "ask") {
        void navigate("agent");
      } else if (kind === "sql") {
        v2.subRoute.explore = "sql";
        void navigate("explore");
      } else if (kind === "notebook") {
        v2.jupyterTab = "server";
        v2.createNewNotebookDraft = true;
        void navigate("jupyter");
      } else if (kind === "workflow") {
        v2.newWorkflow = true;
        v2.subRoute.automate = "workflows";
        void navigate("automate");
      } else if (kind === "data") {
        void navigate("sources");
      } else if (kind === "alert") {
        v2.subRoute.inbox = "alerts";
        void navigate("inbox");
      }
    });
  });

  // Close open dropdown menus when clicking outside
  document.addEventListener("click", () => {
    document.querySelectorAll(".v2-menu").forEach((m) => m.classList.add("hidden"));
  });

  // Collapsible Sidebar (persisted + Ctrl+B)
  const SIDEBAR_KEY = "veridian.v2.sidebarCollapsed";
  const shellEl = document.getElementById("v2-shell");
  const applySidebarState = (collapsed) => {
    shellEl?.classList.toggle("sidebar-collapsed", collapsed);
    const btn = document.getElementById("v2-sidebar-toggle");
    if (btn) btn.title = collapsed ? "Expand sidebar (Ctrl+B)" : "Collapse sidebar (Ctrl+B)";
    // Add native tooltips on nav items when collapsed into icon-rail mode
    document.querySelectorAll(".v2-nav-item[data-route]").forEach((el) => {
      const label = el.querySelector("span:not(.v2-badge)")?.textContent?.trim() || el.dataset.route;
      if (collapsed) el.setAttribute("title", label);
      else el.removeAttribute("title");
    });
  };
  applySidebarState(localStorage.getItem(SIDEBAR_KEY) === "1");
  const toggleSidebar = () => {
    const next = !shellEl?.classList.contains("sidebar-collapsed");
    localStorage.setItem(SIDEBAR_KEY, next ? "1" : "0");
    applySidebarState(next);
  };
  document.getElementById("v2-sidebar-toggle")?.addEventListener("click", toggleSidebar);
  document.getElementById("v2-topbar-sidebar-toggle")?.addEventListener("click", toggleSidebar);

  // Search trigger + Ctrl+K + Ctrl+B
  document.getElementById("v2-search-btn")?.addEventListener("click", () => {
    v2.omniSearch = {};
    openSearchModal();
  });
  document.getElementById("v2-cmd-close")?.addEventListener("click", () => {
    document.getElementById("v2-cmd-backdrop")?.classList.add("hidden");
  });
  document.getElementById("v2-cmd-backdrop")?.addEventListener("click", (e) => {
    if (e.target.id === "v2-cmd-backdrop") e.currentTarget.classList.add("hidden");
  });
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      openSearchModal();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
      e.preventDefault();
      toggleSidebar();
    } else if (e.key === "Escape") {
      closeDrawer();
      document.getElementById("v2-cmd-backdrop")?.classList.add("hidden");
    }
  });

  // Drawer close
  document.getElementById("v2-drawer-close")?.addEventListener("click", closeDrawer);
  document.getElementById("v2-drawer-backdrop")?.addEventListener("click", closeDrawer);

  // Refresh button
  document.getElementById("v2-refresh-btn")?.addEventListener("click", async () => {
    try {
      await loadCoreWorkspace();
      await navigate(v2.route, false);
      toast("Workspace refreshed.");
    } catch (err) {
      toast(err.message, true);
    }
  });

  // Logout
  document.getElementById("v2-logout-btn")?.addEventListener("click", async () => {
    sessionStorage.removeItem("veridian.lab.stopped");
    if (v2.bootstrap?.sharedDemo) {
      try {
        await api("/logout", {method: "POST"});
        location.replace("/");
      } catch (error) {
        toast(error.message, true);
      }
      return;
    }
    try {
      if (v2.token) {
        await fetch("/api/auth/logout", {
          method: "POST",
          headers: { Authorization: "Bearer " + v2.token }
        }).catch(() => {});
      }
    } finally {
      sessionStorage.removeItem("veridian_session_token");
      v2.token = null;
      location.reload();
    }
  });

  window.addEventListener("hashchange", () => {
    const next = parseHashRoute();
    if (next !== v2.route) void navigate(next);
  });
}

function renderSignIn() {
  const shell = document.getElementById("v2-shell");
  shell?.classList.add("hidden");
  if (document.getElementById("v2-signin")) return;
  const wrap = document.createElement("form");
  wrap.id = "v2-signin";
  wrap.className = "v2-card";
  wrap.style.cssText = "width:min(380px,90vw);margin:14vh auto;display:flex;flex-direction:column;gap:14px";
  wrap.innerHTML = `
    <div class="v2-eyebrow">Veridian</div>
    <h1 class="v2-h2" style="font-size:20px">Sign in to your workspace</h1>
    <label class="v2-field">Username<input name="username" required autocomplete="username" /></label>
    <label class="v2-field">Password<input name="password" type="password" required autocomplete="current-password" /></label>
    <button type="submit" class="v2-btn v2-btn-primary">Sign in</button>
    <div id="v2-signin-err" style="color:var(--danger);font-size:12.5px" role="alert"></div>
  `;
  document.body.append(wrap);
  wrap.onsubmit = async (e) => {
    e.preventDefault();
    try {
      const session = await api("/api/auth/login", {
        method: "POST",
        body: JSON.stringify(Object.fromEntries(new FormData(wrap)))
      });
      v2.token = session.token;
      sessionStorage.setItem("veridian_session_token", session.token);
      v2.personaId = session.persona.id;
      wrap.remove();
      shell?.classList.remove("hidden");
      await boot();
    } catch (err) {
      wrap.querySelector("#v2-signin-err").textContent = err.message;
    }
  };
}

async function renderEmbedView(token) {
  document.querySelector(".v2-sidebar")?.classList.add("hidden");
  document.querySelector(".v2-topbar")?.classList.add("hidden");
  const canvas = document.getElementById("v2-canvas");
  try {
    const res = await fetch(`/api/forge/embed?token=${encodeURIComponent(token)}`);
    if (!res.ok) throw new Error("Embed link is invalid or expired.");
    const evaluated = await res.json();
    canvas.innerHTML = `<div class="v2-container">
      <section class="v2-card v2-card-compact v2-between">
        <div><h1 class="v2-h2">${esc(evaluated.name)}</h1><span class="v2-desc">Revision r${evaluated.revision} · ${esc(new Date(evaluated.evaluatedAt).toLocaleString())}</span></div>
        <span class="v2-pill v2-pill-green">Verified Embed</span>
      </section>
      <section class="report-grid-12" id="v2-embed-grid"></section>
    </div>`;
    const grid = canvas.querySelector("#v2-embed-grid");
    grid.innerHTML = evaluated.tiles
      .map((t, i) => `<article class="v2-card span-${t.colSpan || 6}"><div class="v2-kpi-label">${esc(t.title)}</div><div class="v2-kpi-num">${esc(formatMetricValue(t.data?.value, t.currency, t.unit))}</div><div data-v2-emb="${i}"></div></article>`)
      .join("");
    evaluated.tiles.forEach((t, i) => {
      if (!t.error) mountTileChart(grid.querySelector(`[data-v2-emb="${i}"]`), t, {});
    });
  } catch (err) {
    canvas.innerHTML = `<div class="v2-container"><div class="v2-banner v2-banner-danger">${esc(err.message)}</div></div>`;
  }
}

async function boot() {
  const params = new URLSearchParams(location.search);
  const embed = params.get("embed");
  if (embed) {
    await renderEmbedView(embed);
    return;
  }

  try {
    await loadCoreWorkspace();
    if (usesServerLab()) prepareLab(document.getElementById("v2-canvas"));
    bindGlobalChrome();
    const isDemoAuth = v2.bootstrap?.authMode === "demo";
    document.getElementById("v2-logout-btn")?.classList.toggle("hidden", isDemoAuth && !v2.bootstrap.sharedDemo);

    await navigate(parseHashRoute());
    await renderWorkspaceTree(navigate, true);
  } catch (err) {
    if (err.status === 401) {
      renderSignIn();
      return;
    }
    const canvas = document.getElementById("v2-canvas");
    if (canvas) {
      canvas.innerHTML = `<div class="v2-container"><div class="v2-banner v2-banner-danger">Workspace load error: ${esc(err.message)}</div></div>`;
    }
  }
}

void boot();
