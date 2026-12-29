/**
 * Veridian Static Demo API Shim (Zero-Server / GitHub Pages Mode)
 * Intercepts /api/* fetch calls in the browser with realistic data and localStorage persistence.
 */
(function () {
  const origFetch = window.fetch.bind(window);
  const STORE_KEY = "veridian.staticDemo.state.v1";

  const NOW = new Date();
  const isoAgo = (mins) => new Date(NOW.getTime() - mins * 60000).toISOString();

  const SAMPLE_ORDERS = [
    { order_id: "ORD-1001", order_date: "2026-07-12", region: "DACH", customer: "RheinMetall Logistics", category: "Industrial", status: "DELIVERED", revenue: 142000, units: 42 },
    { order_id: "ORD-1002", order_date: "2026-07-18", region: "Nordics", customer: "Nordic Freight AB", category: "Maritime", status: "DELIVERED", revenue: 98500, units: 28 },
    { order_id: "ORD-1003", order_date: "2026-08-04", region: "Benelux", customer: "Rotterdam Port Ops", category: "Maritime", status: "LATE", revenue: 215000, units: 64 },
    { order_id: "ORD-1004", order_date: "2026-08-19", region: "DACH", customer: "Bavaria Precision GmbH", category: "Industrial", status: "DELIVERED", revenue: 176400, units: 51 },
    { order_id: "ORD-1005", order_date: "2026-09-02", region: "France", customer: "Lyon Aero Systems", category: "Aerospace", status: "DELIVERED", revenue: 310000, units: 19 },
    { order_id: "ORD-1006", order_date: "2026-09-15", region: "Iberia", customer: "Iberia Grid Energy", category: "Energy", status: "LATE", revenue: 129000, units: 37 },
    { order_id: "ORD-1007", order_date: "2026-10-03", region: "DACH", customer: "SwissRail Cargo AG", category: "Rail", status: "DELIVERED", revenue: 248000, units: 73 },
    { order_id: "ORD-1008", order_date: "2026-10-21", region: "Nordics", customer: "Oslo Marine Tech", category: "Maritime", status: "DELIVERED", revenue: 164200, units: 44 },
    { order_id: "ORD-1009", order_date: "2026-11-08", region: "Benelux", customer: "Antwerp Bulk Terminals", category: "Maritime", status: "LATE", revenue: 189500, units: 58 },
    { order_id: "ORD-1010", order_date: "2026-11-24", region: "France", customer: "Toulouse Avionics", category: "Aerospace", status: "DELIVERED", revenue: 294000, units: 22 },
    { order_id: "ORD-1011", order_date: "2026-12-05", region: "DACH", customer: "Hamburg Dockyards", category: "Maritime", status: "DELIVERED", revenue: 228900, units: 61 },
    { order_id: "ORD-1012", order_date: "2026-12-18", region: "Iberia", customer: "Madrid Rail Infrastructure", category: "Rail", status: "DELIVERED", revenue: 152300, units: 49 }
  ];

  const SAMPLE_CUSTOMERS = [
    { customer_id: "CUST-01", name: "RheinMetall Logistics", region: "DACH", tier: "Enterprise", annual_spend: 1420000, account_owner: "Elena Weber" },
    { customer_id: "CUST-02", name: "Rotterdam Port Ops", region: "Benelux", tier: "Enterprise", annual_spend: 2150000, account_owner: "Lars Hendriks" },
    { customer_id: "CUST-03", name: "Lyon Aero Systems", region: "France", tier: "Strategic", annual_spend: 3100000, account_owner: "Claire Dubois" },
    { customer_id: "CUST-04", name: "Nordic Freight AB", region: "Nordics", tier: "Mid-Market", annual_spend: 985000, account_owner: "Soren Lind" },
    { customer_id: "CUST-05", name: "Iberia Grid Energy", region: "Iberia", tier: "Enterprise", annual_spend: 1290000, account_owner: "Mateo Silva" }
  ];

  const SAMPLE_SUPPLIERS = [
    { supplier_id: "SUP-01", name: "Alpen Steel Works", country: "Germany", lead_time_days: 11, reliability_pct: 96.4, risk_score: 22 },
    { supplier_id: "SUP-02", name: "Baltic Maritime Parts", country: "Sweden", lead_time_days: 14, reliability_pct: 92.1, risk_score: 38 },
    { supplier_id: "SUP-03", name: "Antwerp Polymer Co.", country: "Belgium", lead_time_days: 23, reliability_pct: 81.5, risk_score: 79 },
    { supplier_id: "SUP-04", name: "Pyrenees Electronics", country: "Spain", lead_time_days: 16, reliability_pct: 94.0, risk_score: 31 }
  ];

  const DEFAULT_CONNECTOR_CATALOG = window.__VERIDIAN_CONNECTOR_CATALOG__ || [
    { driver: "POSTGRES_SQL_POLL", name: "PostgreSQL", description: "Connect and sync tables from PostgreSQL databases.", requiredFields: ["host", "port", "database", "user", "password", "sqlQuery"] },
    { driver: "SNOWFLAKE", name: "Snowflake", description: "Sync warehouses and tables from Snowflake.", requiredFields: ["account", "warehouse", "database", "user", "password"] },
    { driver: "BIGQUERY", name: "Google BigQuery", description: "Query and materialize datasets from BigQuery.", requiredFields: ["projectId", "dataset", "serviceAccountJson"] },
    { driver: "SAP_ODATA", name: "SAP S/4HANA OData", description: "Ingest ERP orders, invoices, and supply chain entities from SAP.", requiredFields: ["baseUrl", "servicePath", "username", "password"] },
    { driver: "SALESFORCE", name: "Salesforce CRM", description: "Sync accounts, opportunities, and pipeline objects.", requiredFields: ["instanceUrl", "clientId", "clientSecret"] },
    { driver: "STRIPE", name: "Stripe", description: "Sync payments, invoices, and MRR subscriptions.", requiredFields: ["apiKey"] },
    { driver: "SHOPIFY", name: "Shopify", description: "Sync orders, products, and fulfillment telemetry.", requiredFields: ["shopDomain", "accessToken"] },
    { driver: "GOOGLE_SHEETS", name: "Google Sheets", description: "Sync live spreadsheets directly into Catalog tables.", requiredFields: ["spreadsheetId", "accessToken"] }
  ];

  function createDefaultState() {
    const mRevId = "11111111-1111-4111-8111-111111111101";
    const mOrdId = "11111111-1111-4111-8111-111111111102";
    const mLateId = "11111111-1111-4111-8111-111111111103";
    const rep1Id = "22222222-2222-4222-8222-222222222201";
    const rep2Id = "22222222-2222-4222-8222-222222222202";

    return {
      datasets: [
        { id: "ds-eu-orders", name: "eu_orders", rowCount: SAMPLE_ORDERS.length, connectorType: "POSTGRES_SQL_POLL", classification: "INTERNAL", jurisdiction: "EU-ALL", schemaColumns: Object.keys(SAMPLE_ORDERS[0]), lastIngestedAt: isoAgo(18), rows: SAMPLE_ORDERS },
        { id: "ds-eu-customers", name: "eu_customers", rowCount: SAMPLE_CUSTOMERS.length, connectorType: "SALESFORCE", classification: "INTERNAL", jurisdiction: "EU-ALL", schemaColumns: Object.keys(SAMPLE_CUSTOMERS[0]), lastIngestedAt: isoAgo(45), rows: SAMPLE_CUSTOMERS },
        { id: "ds-eu-suppliers", name: "eu_suppliers", rowCount: SAMPLE_SUPPLIERS.length, connectorType: "SAP_ODATA", classification: "INTERNAL", jurisdiction: "EU-ALL", schemaColumns: Object.keys(SAMPLE_SUPPLIERS[0]), lastIngestedAt: isoAgo(95), rows: SAMPLE_SUPPLIERS }
      ],
      measures: [
        { id: mRevId, version: 1, name: "Total Revenue", datasetId: "ds-eu-orders", operation: "SUM", field: "revenue", unit: "", currency: "EUR", targetValue: 2200000, published: true, joins: [], filters: [], view: { group: "region", grain: "CATEGORY" }, updatedAt: isoAgo(30) },
        { id: mOrdId, version: 1, name: "Order Volume", datasetId: "ds-eu-orders", operation: "COUNT", field: "", unit: "orders", currency: "", targetValue: 10, published: true, joins: [], filters: [], view: { group: "order_date", grain: "MONTH" }, updatedAt: isoAgo(40) },
        { id: mLateId, version: 1, name: "Late Order Rate", datasetId: "ds-eu-orders", operation: "SHARE_IF", field: "", condition: "status = 'LATE'", unit: "%", currency: "", targetValue: 15, published: true, joins: [], filters: [], view: { group: "region", grain: "CATEGORY" }, updatedAt: isoAgo(25) }
      ],
      reports: [
        {
          id: rep1Id,
          owner: "alex.morgan@veridian.io",
          draftRevision: 2,
          publishedRevision: 2,
          savedAt: isoAgo(25),
          tags: ["Executive", "Operations"],
          spec: {
            name: "Executive Operations Overview",
            description: "Live European revenue, order volume, and delivery SLA performance.",
            filterLabel: "Region",
            pages: ["Overview", "Regional Breakdown"],
            controls: [],
            compute: { engine: "DUCKDB", targetId: "", label: "" },
            theme: { preset: "clean", canvasBg: "#f6f7f9", cardBg: "#ffffff", accentColor: "#2272b4", borderRadius: 6, gridLines: true },
            tiles: [
              { measureId: mRevId, measureVersion: 1, title: "Total Revenue", chart: "KPI", width: "HALF", colSpan: 4, layout: { x: 0, y: 0, w: 4, h: 3 }, page: "Overview", view: { group: "", grain: "CATEGORY" }, filterField: "region", detailFields: ["order_id", "customer", "region", "revenue", "status"], markdown: "", targetValue: 2200000 },
              { measureId: mOrdId, measureVersion: 1, title: "Order Volume", chart: "KPI", width: "HALF", colSpan: 4, layout: { x: 4, y: 0, w: 4, h: 3 }, page: "Overview", view: { group: "", grain: "CATEGORY" }, filterField: "region", detailFields: ["order_id", "customer", "region", "status"], markdown: "", targetValue: 10 },
              { measureId: mLateId, measureVersion: 1, title: "Late Order Rate", chart: "GAUGE", width: "HALF", colSpan: 4, layout: { x: 8, y: 0, w: 4, h: 3 }, page: "Overview", view: { group: "", grain: "CATEGORY" }, filterField: "region", detailFields: ["order_id", "customer", "status"], markdown: "", targetValue: 15 },
              { measureId: mRevId, measureVersion: 1, title: "Revenue by Region", description: "Click any bar to cross-filter", chart: "BAR", width: "HALF", colSpan: 6, layout: { x: 0, y: 3, w: 6, h: 6 }, page: "Overview", view: { group: "region", grain: "CATEGORY" }, filterField: "region", detailFields: ["order_id", "customer", "revenue"], markdown: "" },
              { measureId: mRevId, measureVersion: 1, title: "Monthly Revenue Trend", description: "H2 2026 trajectory", chart: "LINE", width: "HALF", colSpan: 6, layout: { x: 6, y: 3, w: 6, h: 6 }, page: "Overview", view: { group: "order_date", grain: "MONTH" }, filterField: "region", detailFields: ["order_id", "order_date", "revenue"], markdown: "" },
              { measureId: mRevId, measureVersion: 1, title: "Revenue by Category", chart: "DONUT", width: "HALF", colSpan: 6, layout: { x: 0, y: 0, w: 6, h: 6 }, page: "Regional Breakdown", view: { group: "category", grain: "CATEGORY" }, filterField: "region", detailFields: ["order_id", "category", "revenue"], markdown: "" },
              { title: "Executive Notes", chart: "MARKDOWN", width: "HALF", colSpan: 6, layout: { x: 6, y: 0, w: 6, h: 6 }, page: "Regional Breakdown", view: { group: "", grain: "CATEGORY" }, filterField: "", detailFields: [], markdown: "## Q4 Executive Summary\n- **DACH** and **France** lead revenue growth.\n- **Benelux** maritime corridor accounts for 2 of 3 late orders.\n- Click **Edit in Studio** to customize this page with the no-code builder." }
            ]
          }
        },
        {
          id: rep2Id,
          owner: "alex.morgan@veridian.io",
          draftRevision: 1,
          publishedRevision: null,
          savedAt: isoAgo(180),
          tags: ["Draft"],
          spec: {
            name: "Q4 Supply Chain Draft",
            description: "Work-in-progress no-code dashboard canvas.",
            filterLabel: "",
            pages: ["Untitled page"],
            controls: [],
            compute: { engine: "AUTO", targetId: "", label: "" },
            theme: { preset: "clean", canvasBg: "#f6f7f9", cardBg: "#ffffff", accentColor: "#2272b4", borderRadius: 6, gridLines: true },
            tiles: [
              { title: "Text block", chart: "MARKDOWN", width: "FULL", colSpan: 12, layout: { x: 0, y: 0, w: 12, h: 2 }, page: "Untitled page", view: { group: "", grain: "CATEGORY" }, filterField: "", detailFields: [], markdown: "Q4 Supply Chain Draft — click to edit inline or drag widgets to rearrange." },
              { measureId: mRevId, measureVersion: 1, title: "Revenue by Category", description: "Grouped by industry vertical", chart: "COLUMN", width: "HALF", colSpan: 6, layout: { x: 0, y: 2, w: 6, h: 7 }, page: "Untitled page", view: { group: "category", grain: "CATEGORY" }, filterField: "", detailFields: [], markdown: "" },
              { title: "Image", chart: "IMAGE", width: "HALF", colSpan: 6, layout: { x: 6, y: 2, w: 6, h: 7 }, page: "Untitled page", view: { group: "", grain: "CATEGORY" }, filterField: "", detailFields: [], markdown: "", imageUrl: "" }
            ]
          }
        }
      ],
      connectors: [
        { id: "conn-pg-1", name: "PostgreSQL Production", driver: "POSTGRES_SQL_POLL", datasetId: "ds-eu-orders", pollIntervalSec: 300, status: "ACTIVE", lastStatus: "OK" },
        { id: "conn-sf-1", name: "Salesforce EMEA", driver: "SALESFORCE", datasetId: "ds-eu-customers", pollIntervalSec: 3600, status: "ACTIVE", lastStatus: "OK" },
        { id: "conn-sap-1", name: "SAP S/4HANA ERP", driver: "SAP_ODATA", datasetId: "ds-eu-suppliers", pollIntervalSec: 3600, status: "ACTIVE", lastStatus: "OK" }
      ],
      folders: [
        { id: "fld-exec", name: "Executive Reviews", parentId: null, createdAt: isoAgo(7200), updatedAt: isoAgo(120) }
      ],
      assetMeta: [],
      jobs: [
        { id: "job-rev-sync", name: "Daily Revenue Sync", owner: "alex.morgan@veridian.io", targetType: "DATASET", targetId: "ds-eu-orders", cron: "0 6 * * *", createdAt: isoAgo(7200), updatedAt: isoAgo(30) },
        { id: "job-sup-audit", name: "Hourly Supplier Refresh", owner: "alex.morgan@veridian.io", targetType: "DATASET", targetId: "ds-eu-suppliers", cron: "0 * * * *", createdAt: isoAgo(4320), updatedAt: isoAgo(60) }
      ],
      runs: [
        { id: "run-1", jobId: "job-rev-sync", jobName: "Daily Revenue Sync", status: "SUCCESS", startedAt: isoAgo(30), targetType: "DATASET", message: "Synced 12 rows in 140ms" },
        { id: "run-2", jobId: "job-rev-sync", jobName: "Daily Revenue Sync", status: "SUCCESS", startedAt: isoAgo(1470), targetType: "DATASET", message: "Synced 12 rows in 152ms" },
        { id: "run-3", jobId: "job-sup-audit", jobName: "Hourly Supplier Refresh", status: "SUCCESS", startedAt: isoAgo(60), targetType: "DATASET", message: "Synced 4 supplier records" }
      ],
      workflows: [
        {
          id: "wf-eu-etl",
          name: "EU Orders → Revenue Enrichment Pipeline",
          description: "Ingests ERP orders, filters late shipments, and updates governed analytics tables.",
          active: true,
          owner: "alex.morgan@veridian.io",
          createdAt: isoAgo(4320),
          updatedAt: isoAgo(90),
          nodes: [
            { id: "n1", type: "dataset", position: { x: 40, y: 120 }, data: { label: "Read EU Orders", subtitle: "Dataset: ds-eu-orders", datasetId: "ds-eu-orders" } },
            { id: "n2", type: "filter", position: { x: 320, y: 120 }, data: { label: "Filter Late Orders", subtitle: "status == 'LATE'", field: "status", op: "EQ", value: "LATE" } },
            { id: "n3", type: "sql", position: { x: 600, y: 120 }, data: { label: "Aggregate by Region", subtitle: "SUM(revenue) GROUP BY region", sql: "SELECT region, SUM(revenue) FROM input GROUP BY region" } }
          ],
          edges: [
            { id: "e1-2", source: "n1", target: "n2" },
            { id: "e2-3", source: "n2", target: "n3" }
          ]
        }
      ],
      transforms: [
        { id: "tf-regional-rev", name: "regional_revenue_summary", targetDatasetId: "ds-eu-orders", sql: "SELECT region, COUNT(*) AS orders, SUM(revenue) AS total_revenue FROM ds_eu_orders GROUP BY region", updatedAt: isoAgo(120) }
      ],
      metrics: [
        { id: "met-late-rate", name: "Late Order Rate (%)", datasetId: "ds-eu-orders", operation: "SHARE_IF", condition: "status = 'LATE'", direction: "ABOVE", threshold: 15, value: 25, lastValue: 25, unit: "%", breached: true, updatedAt: isoAgo(15) },
        { id: "met-rev-floor", name: "Monthly Revenue Floor", datasetId: "ds-eu-orders", operation: "SUM", field: "revenue", direction: "BELOW", threshold: 1500000, value: 2347800, lastValue: 2347800, unit: "EUR", breached: false, updatedAt: isoAgo(15) }
      ],
      events: [
        { seq: 1, metric: "met-late-rate", occurred: isoAgo(15), breached: true, value: 25, acknowledged: false }
      ],
      artifacts: [],
      savedQueries: [
        { id: "q1", name: "Revenue by Region", sql: "SELECT region, COUNT(*) AS orders, SUM(revenue) AS total_revenue FROM eu_orders GROUP BY region" },
        { id: "q2", name: "Late Shipments", sql: "SELECT order_id, customer, region, revenue, status FROM eu_orders WHERE status = 'LATE'" }
      ]
    };
  }

  let state;
  try {
    state = JSON.parse(localStorage.getItem(STORE_KEY) || "null") || createDefaultState();
  } catch {
    state = createDefaultState();
  }
  const saveState = () => {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch {}
  };

  function jsonRes(obj, status = 200) {
    return new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json" } });
  }

  function evalMeasure(measure, view, filterVal, filterField) {
    const ds = state.datasets.find((d) => d.id === measure.datasetId) || state.datasets[0];
    let rows = [...(ds?.rows || [])];
    if (filterVal && filterField) {
      rows = rows.filter((r) => String(r[filterField] ?? "").toLowerCase() === String(filterVal).toLowerCase());
    }
    const calcRows = (subset) => {
      if (!subset.length) return 0;
      if (measure.operation === "COUNT") return subset.length;
      if (measure.operation === "SHARE_IF") {
        const hits = subset.filter((r) => String(r.status || "").toUpperCase() === "LATE").length;
        return Number(((hits / subset.length) * 100).toFixed(1));
      }
      const nums = subset.map((r) => Number(r[measure.field] || 0)).filter(Number.isFinite);
      const sum = nums.reduce((a, b) => a + b, 0);
      return measure.operation === "AVG" ? (nums.length ? sum / nums.length : 0) : sum;
    };

    const total = calcRows(rows);
    const groups = [];
    const grp = view?.group || "";
    if (grp) {
      const buckets = new Map();
      for (const r of rows) {
        let key = r[grp] == null ? "Unknown" : String(r[grp]);
        if (view?.grain === "MONTH" && /^\d{4}-\d{2}/.test(key)) key = key.slice(0, 7);
        const arr = buckets.get(key) || [];
        arr.push(r);
        buckets.set(key, arr);
      }
      for (const [label, arr] of [...buckets.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
        groups.push({ label, value: calcRows(arr), rows: arr.length });
      }
    }
    return { value: total, rows: rows.length, groups, observed: new Date().toISOString() };
  }

  function evaluateReportSpec(id, revision, spec, filterVal = null) {
    const tiles = (spec.tiles || []).map((t) => {
      const m = t.measureId ? state.measures.find((x) => x.id === t.measureId) : null;
      const colSpan = t.layout?.w ?? t.colSpan ?? (t.width === "FULL" ? 12 : 6);
      if (!m) {
        return {
          ...t,
          colSpan,
          measureName: ["MARKDOWN", "IMAGE", "FILTER", "BUTTON", "HERO", "DIVIDER", "EMBED"].includes(t.chart) ? t.chart : "Unbound Visualization",
          measureVersion: 1,
          unit: "",
          currency: "",
          drillable: false,
          data: { value: null, rows: 0, groups: [] }
        };
      }
      const data = evalMeasure(m, t.view, filterVal, t.filterField);
      return {
        ...t,
        colSpan,
        measureName: m.name,
        measureVersion: m.version || 1,
        unit: m.unit || "",
        currency: m.currency || "",
        targetValue: t.targetValue ?? m.targetValue ?? null,
        drillable: true,
        data
      };
    });
    const pages = spec.pages?.length ? spec.pages : [...new Set(tiles.map((t) => t.page || "Overview"))];
    return { id, revision, name: spec.name, description: spec.description || "", pages, controls: spec.controls || [], compute: spec.compute || { engine: "DUCKDB" }, theme: spec.theme, filter: filterVal, tiles, evaluatedAt: new Date().toISOString() };
  }

  function parseCsv(text) {
    const lines = String(text || "").split(/\r?\n/).filter((l) => l.trim());
    if (!lines.length) return { cols: [], rows: [] };
    const split = (l) => l.split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
    const cols = split(lines[0]);
    const rows = lines.slice(1).map((l) => {
      const vals = split(l);
      const obj = {};
      cols.forEach((c, i) => {
        const v = vals[i] ?? "";
        obj[c] = v !== "" && !Number.isNaN(Number(v)) ? Number(v) : v;
      });
      return obj;
    });
    return { cols, rows };
  }

  window.fetch = async function (input, init = {}) {
    const urlStr = typeof input === "string" ? input : input?.url || "";
    let url;
    try { url = new URL(urlStr, location.origin); } catch { return origFetch(input, init); }
    const p = url.pathname;
    if (!p.startsWith("/api/")) return origFetch(input, init);

    const method = (init.method || "GET").toUpperCase();
    let body = {};
    if (init.body && typeof init.body === "string") {
      try { body = JSON.parse(init.body); } catch {}
    }

    // Core boot endpoints
    if (p === "/api/bootstrap") {
      return jsonRes({
        authMode: "demo",
        demoData: true,
        sharedDemo: false,
        activePersona: { id: "persona-director", name: "Alex Morgan", canManageOntology: true, canExecuteActions: true }
      });
    }
    if (p === "/api/brand") {
      return jsonRes({ name: "Veridian", edition: "Enterprise", demoDataToggle: false });
    }
    if (p === "/api/forge/datasets" && method === "GET") {
      return jsonRes({ datasets: state.datasets.map(({ rows, ...d }) => d) });
    }
    if (p === "/api/forge/datasets/ingest" && method === "POST") {
      const parsed = parseCsv(body.csvText || "");
      const id = body.datasetId || "ds-" + Date.now();
      const rec = {
        id,
        name: body.name || "uploaded_table",
        rowCount: parsed.rows.length,
        connectorType: "CSV_UPLOAD",
        classification: "INTERNAL",
        jurisdiction: "EU-ALL",
        schemaColumns: parsed.cols,
        lastIngestedAt: new Date().toISOString(),
        rows: parsed.rows
      };
      const idx = state.datasets.findIndex((d) => d.id === id);
      if (idx >= 0) state.datasets[idx] = rec;
      else state.datasets.unshift(rec);
      saveState();
      return jsonRes({ dataset: rec }, 201);
    }
    if (p.match(/^\/api\/forge\/bi-catalog\/datasets\/([^/]+)\/preview$/)) {
      const id = decodeURIComponent(p.split("/")[5]);
      const ds = state.datasets.find((d) => d.id === id) || state.datasets[0];
      return jsonRes({ columns: ds?.schemaColumns || [], rows: ds?.rows || [] });
    }
    if (p === "/api/forge/bi-catalog/lineage") {
      return jsonRes({ nodes: state.datasets.map((d) => ({ id: d.id, label: d.name })), edges: [{ from: "ds-eu-orders", to: "Total Revenue" }] });
    }

    // Measures
    if (p === "/api/forge/semantic/measures" && method === "GET") {
      return jsonRes({ measures: state.measures });
    }
    if (p === "/api/forge/semantic/preview" && method === "POST") {
      const spec = body.spec || body;
      const view = body.view || spec.view || { group: "", grain: "CATEGORY" };
      return jsonRes(evalMeasure(spec, view, null, null));
    }
    if (p === "/api/forge/semantic/measures" && method === "POST") {
      const m = { id: "m-" + Date.now(), version: 1, ...body, updatedAt: new Date().toISOString() };
      state.measures.unshift(m);
      saveState();
      return jsonRes(m, 201);
    }

    // Reports & Dashboards
    if (p === "/api/forge/reports" && method === "GET") {
      return jsonRes({
        reports: state.reports.map((r) => ({
          id: r.id,
          name: r.spec.name,
          owner: r.owner,
          mine: true,
          collection: r.spec.collection || "",
          charts: (r.spec.tiles || []).map((t) => t.chart),
          description: r.spec.description || "",
          editable: true,
          draftRevision: r.draftRevision,
          publishedRevision: r.publishedRevision,
          certification: r.publishedRevision ? "CERTIFIED" : "DRAFT",
          folderId: null,
          tags: r.tags || [],
          savedAt: r.savedAt
        }))
      });
    }
    if (p === "/api/forge/reports/preview" && method === "POST") {
      return jsonRes(evaluateReportSpec("preview", 0, body, null));
    }
    if (p === "/api/forge/reports" && method === "POST") {
      const id = "rep-" + Date.now();
      state.reports.unshift({ id, owner: "alex.morgan@veridian.io", draftRevision: 1, publishedRevision: null, savedAt: new Date().toISOString(), tags: [], spec: body });
      saveState();
      return jsonRes({ id, revision: 1 }, 201);
    }
    const repMatch = p.match(/^\/api\/forge\/reports\/([^/]+)(?:\/(run|publish|unpublish|history|drill|comments|bookmarks))?$/);
    if (repMatch) {
      const id = decodeURIComponent(repMatch[1]);
      const action = repMatch[2];
      const rep = state.reports.find((r) => r.id === id);
      if (!rep) return jsonRes({ error: "Dashboard not found" }, 404);
      if (!action && method === "GET") {
        return jsonRes({ id: rep.id, editable: true, draftRevision: rep.draftRevision, publishedRevision: rep.publishedRevision, revision: rep.draftRevision, savedAt: rep.savedAt, spec: rep.spec });
      }
      if (!action && method === "PUT") {
        rep.draftRevision += 1;
        rep.spec = body.spec;
        rep.savedAt = new Date().toISOString();
        saveState();
        return jsonRes({ id: rep.id, revision: rep.draftRevision });
      }
      if (!action && method === "DELETE") {
        state.reports = state.reports.filter((r) => r.id !== id);
        saveState();
        return jsonRes({ deleted: true, id });
      }
      if (action === "publish") {
        rep.publishedRevision = rep.draftRevision;
        rep.savedAt = new Date().toISOString();
        saveState();
        return jsonRes({ id: rep.id, publishedRevision: rep.publishedRevision });
      }
      if (action === "unpublish") {
        rep.publishedRevision = null;
        saveState();
        return jsonRes({ id: rep.id, publishedRevision: null });
      }
      if (action === "run") {
        return jsonRes(evaluateReportSpec(rep.id, body.draft ? rep.draftRevision : rep.publishedRevision || rep.draftRevision, rep.spec, body.filter || null));
      }
      if (action === "history") {
        return jsonRes({ draftRevision: rep.draftRevision, publishedRevision: rep.publishedRevision, revisions: [{ revision: rep.draftRevision, name: rep.spec.name, tiles: rep.spec.tiles.length, savedAt: rep.savedAt }] });
      }
      if (action === "drill") {
        const ds = state.datasets[0];
        return jsonRes({ columns: ds.schemaColumns, rows: ds.rows, total: ds.rows.length });
      }
      if (action === "comments") return jsonRes({ comments: [] });
      if (action === "bookmarks") return jsonRes({ bookmarks: [] });
    }

    // Connectors
    if (p === "/api/forge/connectors" && method === "GET") {
      return jsonRes({ connectors: state.connectors, catalog: DEFAULT_CONNECTOR_CATALOG });
    }
    if (p === "/api/forge/connectors/test" && method === "POST") {
      return jsonRes({ ok: true, message: "Connection verified (static demo sandbox)." });
    }
    if (p === "/api/forge/connectors" && method === "POST") {
      const c = { id: "conn-" + Date.now(), status: "ACTIVE", lastStatus: "OK", ...body };
      state.connectors.unshift(c);
      saveState();
      return jsonRes({ connector: c }, 201);
    }

    // SQL Lab
    if (p === "/api/forge/sql-lab/state") {
      return jsonRes({ savedQueries: state.savedQueries, history: [], configuredEngine: "duckdb" });
    }
    if (p === "/api/forge/sql-lab/execute" && method === "POST") {
      const sql = String(body.sql || "");
      const matchedDs = state.datasets.find((d) => sql.toLowerCase().includes(d.name.toLowerCase()) || sql.toLowerCase().includes(d.id.toLowerCase())) || state.datasets[0];
      return jsonRes({ columns: matchedDs.schemaColumns, rows: matchedDs.rows, rowCount: matchedDs.rows.length, elapsedMs: 14, engine: "DuckDB (Demo)" });
    }
    if (p === "/api/forge/sql-lab/saved" && method === "POST") {
      state.savedQueries.unshift({ id: "q-" + Date.now(), name: body.name || "Saved Query", sql: body.sql || "" });
      saveState();
      return jsonRes({ ok: true }, 201);
    }

    // Governance & Folders
    if (p === "/api/forge/bi-governance/overview") {
      return jsonRes({ folders: state.folders, assetMeta: state.assetMeta, policies: [], glossary: [] });
    }
    if (p === "/api/forge/bi-governance/folders" && method === "POST") {
      const f = { id: "fld-" + Date.now(), name: body.name, parentId: body.parentId || null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
      state.folders.push(f);
      saveState();
      return jsonRes(f, 201);
    }
    if (p.startsWith("/api/forge/bi-governance/folders/") && method === "DELETE") {
      const id = decodeURIComponent(p.split("/").pop());
      state.folders = state.folders.filter((f) => f.id !== id);
      saveState();
      return jsonRes({ deleted: true });
    }
    if (p.match(/^\/api\/forge\/bi-governance\/assets\/([^/]+)\/([^/]+)\/meta$/) && method === "PUT") {
      const [, assetType, assetId] = p.match(/^\/api\/forge\/bi-governance\/assets\/([^/]+)\/([^/]+)\/meta$/);
      state.assetMeta = state.assetMeta.filter((m) => !(m.assetType === assetType && m.assetId === assetId));
      state.assetMeta.push({ assetType, assetId, folderId: body.folderId || null });
      saveState();
      return jsonRes({ ok: true });
    }

    // Jobs, Flows, Transforms
    if (p === "/api/forge/jobs" && method === "GET") {
      return jsonRes({ scheduled: true, jobs: state.jobs, runs: state.runs, targets: { datasets: state.datasets.map(({ rows, ...d }) => d), notebooks: [] } });
    }
    if (p === "/api/forge/jobs" && method === "POST") {
      const j = { id: "job-" + Date.now(), owner: "alex.morgan@veridian.io", createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), ...body };
      state.jobs.unshift(j);
      saveState();
      return jsonRes({ job: j }, 201);
    }
    if (p.match(/^\/api\/forge\/jobs\/([^/]+)\/run$/) && method === "POST") {
      const id = decodeURIComponent(p.split("/")[4]);
      const j = state.jobs.find((x) => x.id === id);
      state.runs.unshift({ id: "run-" + Date.now(), jobId: id, jobName: j?.name || id, status: "SUCCESS", startedAt: new Date().toISOString(), targetType: j?.targetType || "DATASET", message: "Completed in 128ms (demo)" });
      saveState();
      return jsonRes({ ok: true });
    }
    if (p === "/api/forge/flows" && method === "GET") return jsonRes({ workflows: state.workflows });
    if (p === "/api/forge/flows" && method === "POST") {
      const w = { id: "wf-" + Date.now(), owner: "alex.morgan@veridian.io", createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), ...body };
      state.workflows.unshift(w);
      saveState();
      return jsonRes({ workflow: w }, 201);
    }
    if (p.startsWith("/api/forge/flows/") && method === "PUT") {
      const id = decodeURIComponent(p.split("/")[4]);
      const idx = state.workflows.findIndex((w) => w.id === id);
      if (idx >= 0) state.workflows[idx] = { ...state.workflows[idx], ...body, updatedAt: new Date().toISOString() };
      saveState();
      return jsonRes({ workflow: state.workflows[idx] });
    }
    if (p.endsWith("/run") && p.startsWith("/api/forge/flows/")) {
      return jsonRes({ run: { status: "SUCCESS", durationMs: 112, nodeOutputs: {} } });
    }
    if (p === "/api/forge/transforms") return jsonRes({ transforms: state.transforms });

    // Alerts & Metrics
    if (p === "/api/forge/metrics" && method === "GET") {
      return jsonRes({ metrics: state.metrics, events: state.events, scheduled: true });
    }
    if (p === "/api/forge/metrics" && method === "POST") {
      const m = { id: "met-" + Date.now(), ...body, value: Number(body.threshold || 0) * 0.85, breached: false, updatedAt: new Date().toISOString() };
      state.metrics.unshift(m);
      saveState();
      return jsonRes({ metric: m }, 201);
    }
    if (p.startsWith("/api/forge/metrics/") && method === "DELETE") {
      const id = decodeURIComponent(p.split("/").pop());
      state.metrics = state.metrics.filter((m) => m.id !== id);
      saveState();
      return jsonRes({ deleted: true });
    }

    // Notebooks & Volumes
    if (p === "/api/forge/notebooks") return jsonRes({ notebooks: [] });
    if (p === "/api/minerva/multimodal/artifacts") return jsonRes({ artifacts: state.artifacts });
    if (p === "/api/minerva/multimodal/ingest" && method === "POST") {
      const art = { id: "vol-" + Date.now(), title: body.title, mimeType: body.mimeType || "application/octet-stream", byteSize: (body.contentBase64 || "").length * 0.75, createdAt: new Date().toISOString() };
      state.artifacts.unshift(art);
      saveState();
      return jsonRes({ artifact: art }, 201);
    }

    // Universal Search & AI Agent fallback
    if (p === "/api/forge/universal-search" || p.startsWith("/api/minerva/omnifinder")) {
      return jsonRes({
        datasets: state.datasets.map(({ rows, ...d }) => d),
        reports: state.reports.map((r) => ({ id: r.id, name: r.spec.name })),
        measures: state.measures,
        workflows: state.workflows,
        jobs: state.jobs,
        hits: []
      });
    }
    if (p === "/api/minerva/agent/chat" || p === "/api/forge/analyst") {
      return jsonRes({
        reply: "In this static GitHub Pages demo, live LLM execution is disabled. You can explore the Dashboards Builder, SQL Editor, Catalog, Data & Sources, Flow Studio, and JupyterLab interactively!",
        measures: state.measures.map((m) => ({ measure: m })),
        reports: state.reports
      });
    }

    // Safe empty fallback for any other auxiliary endpoint
    return jsonRes({ ok: true, items: [], deliveries: [], subscriptions: [], proposals: [], objects: [], unreadCount: 0 });
  };
})();
