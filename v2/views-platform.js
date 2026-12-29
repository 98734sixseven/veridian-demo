// Veridian Studio v2 — Data, Automate, Inbox & Ops, Admin, and My Plan (with Classic Switcher)
import { connectorRequest } from "../connector-request.js";
import { renderConnectorLogoHtml, resolveConnectorBrand } from "./connector-logos.js?v=2";
import { mountCatalogExplorer } from "./catalog-explorer.js?v=3";
import { mountJobsAndPipelines } from "./jobs-pipelines.js?v=1";
import {
  api,
  BIZ_CLASS,
  closeDrawer,
  demoRestrictionReason,
  ensureObjectsAndProposals,
  esc,
  formatMetricValue,
  loadCoreWorkspace,
  openDrawer,
  setDemoData,
  toast,
  updateGlobalBadges,
  v2
} from "./core.js";
import { inspectDatasetRecordsInDrawer } from "./views-bi.js";

const opt = (val, label, sel = false) =>
  `<option value="${esc(val)}" ${sel ? "selected" : ""}>${esc(label)}</option>`;

/* ============================================================================
 * 4. DATA — Veridian Catalog (Single Asset Context) · Add Data · Write-Back · Policy
 * ========================================================================== */
export async function renderData(canvas, navigate) {
  const sub = v2.subRoute.data || "catalog";
  if (sub === "catalog") {
    await mountCatalogExplorer(canvas, navigate, (nextSub) => {
      v2.subRoute.data = nextSub;
      void renderData(canvas, navigate);
    });
    return;
  }
  if (sub === "add") {
    await renderDataSources(canvas, navigate);
    return;
  }

  canvas.innerHTML = `<div class="v2-container">
    <div class="v2-between" style="align-items:center;margin-bottom:12px">
      <div class="v2-subnav" style="margin:0">
        <button type="button" class="v2-subtab" data-data-sub="catalog">← Back to Catalog</button>
        <button type="button" class="v2-subtab ${sub === "writeback" ? "active" : ""}" data-data-sub="writeback">Planning &amp; Overrides</button>
        <button type="button" class="v2-subtab ${sub === "policy" ? "active" : ""}" data-data-sub="policy">Keys, Joins &amp; RLS</button>
      </div>
    </div>
    <div id="v2-data-body"></div>
  </div>`;

  canvas.querySelectorAll("[data-data-sub]").forEach((btn) => {
    btn.addEventListener("click", () => {
      v2.subRoute.data = btn.dataset.dataSub;
      void renderData(canvas, navigate);
    });
  });

  const body = canvas.querySelector("#v2-data-body");
  if (sub === "writeback") await mountWriteBack(body);
  else await mountPolicyAndJoins(body);
}

/* --- 4A. Veridian Catalog (One Persistent Selected Asset Across Overview, Columns & Lineage!) --- */
async function mountVeridianCatalog(host, navigate) {
  const [catData, linData, govData, connData, tfData] = await Promise.all([
    api("/api/forge/bi-catalog/explorer").catch(() => ({ assets: [] })),
    api("/api/forge/bi-catalog/lineage").catch(() => ({ nodes: [], edges: [] })),
    api("/api/forge/bi-governance/overview").catch(() => ({ datasetPolicies: [], rlsPolicies: [], glossary: [] })),
    api("/api/forge/connectors").catch(() => ({ connectors: [] })),
    api("/api/forge/code-transforms").catch(() => ({ transforms: [] }))
  ]);
  const assets = catData.assets || [];
  const allConnectors = connData.connectors || [];
  const allTransforms = tfData.transforms || [];
  let selectedId =
    assets.find((a) => a.datasetId === v2.selectedDatasetId || a.id === v2.selectedDatasetId)?.id ||
    assets.find((a) => a.kind === "TABLE")?.id ||
    assets[0]?.id ||
    "";
  let detailTab = "overview"; // overview | columns | measures | policies | definition | lineage
  let lineageMode = "flow"; // flow | list
  let search = "";
  let originFilter = "ALL"; // ALL | CONNECTOR | POINTER | MANUAL | TRANSFORM | MEASURE | REPORT

  const classifySourceOrigin = (asset) => {
    if (!asset) return { key: "MANUAL", badge: "Unknown", pillClass: "", detail: "—" };
    if (asset.kind === "MEASURE") {
      return { key: "MEASURE", badge: "Semantic Measure", pillClass: "v2-pill-green", detail: "Virtual semantic calculation over governed tables" };
    }
    if (asset.kind === "REPORT") {
      return { key: "REPORT", badge: "Dashboard", pillClass: "", detail: "Published or draft BI dashboard specification" };
    }
    const dsId = asset.datasetId || asset.id.replace(/^table:/, "");
    const dsObj = (v2.datasets || []).find((d) => d.id === dsId);
    const cType = String(dsObj?.connectorType || asset.connectorType || "").toUpperCase();
    const matchedTf = allTransforms.find((t) => t.outputDatasetId === dsId || t.id === dsId);
    const matchedConn = allConnectors.find(
      (c) => c.targetDatasetId === dsId || c.datasetId === dsId || (c.driver && c.driver.toUpperCase() === cType && cType !== "CSV_UPLOAD" && cType !== "JSON_UPLOAD")
    );

    if (asset.kind === "WRITEBACK" || cType === "WRITEBACK" || cType === "PLANNING_WRITEBACK") {
      return { key: "MANUAL", badge: "Planning Table (Editable)", pillClass: "v2-pill-amber", detail: "Editable planning & override table (approved changes materialize here with audit history)" };
    }
    if (matchedTf || asset.kind === "VIEW" || cType === "SQL_TRANSFORM" || cType === "MATERIALIZED_VIEW" || cType === "DBT") {
      return {
        key: "TRANSFORM",
        badge: "SQL Transform",
        pillClass: "",
        detail: matchedTf ? `Materialized by Code Transform '${matchedTf.name}'` : "Derived via SQL Transform / View"
      };
    }
    if (
      ["PARQUET", "ICEBERG", "DELTA_SHARING", "S3", "AZURE_BLOB", "GOOGLE_CLOUD_STORAGE", "NFS", "SMB", "SFTP", "FTPS", "DATA_POINTER"].includes(cType) ||
      /parquet|pointer|partition/i.test(cType)
    ) {
      return {
        key: "POINTER",
        badge: `Data Pointer (${cType || "PARQUET"})`,
        pillClass: "v2-pill-green",
        detail: `External / out-of-core data pointer (${cType || "PARQUET"}) queried directly without full SQLite copy`
      };
    }
    if (["CSV_UPLOAD", "JSON_UPLOAD", "EXCEL_UPLOAD", "MANUAL", "INLINE", ""].includes(cType) && !matchedConn) {
      return {
        key: "MANUAL",
        badge: cType === "CSV_UPLOAD" ? "Manual CSV" : cType === "JSON_UPLOAD" ? "Manual JSON / API" : "Manual / Local",
        pillClass: "v2-pill-amber",
        detail: `Created manually (${cType || "Workspace upload / inline ingestion"})`
      };
    }
    return {
      key: "CONNECTOR",
      badge: `Connector (${matchedConn?.driver || cType || "LIVE"})`,
      pillClass: "v2-pill-green",
      detail: matchedConn
        ? `Connected via Live Connector '${matchedConn.name}' (${matchedConn.driver || cType}, status: ${matchedConn.status || "ACTIVE"})`
        : `Ingested via Live Connector (${cType})`
    };
  };

  async function paint() {
    const filtered = assets.filter((a) => {
      const matchesSearch = !search || a.name.toLowerCase().includes(search) || a.kind.toLowerCase().includes(search);
      if (!matchesSearch) return false;
      if (originFilter === "ALL") return true;
      return classifySourceOrigin(a).key === originFilter;
    });
    const active = assets.find((a) => a.id === selectedId) || filtered[0] || null;
    if (active?.datasetId) v2.selectedDatasetId = active.datasetId;

    let dsDetail = null;
    if (active && (active.kind === "TABLE" || active.kind === "VIEW" || active.kind === "WRITEBACK") && detailTab !== "lineage") {
      const dsId = active.datasetId || active.id.replace(/^table:/, "");
      dsDetail = await api(`/api/forge/bi-catalog/datasets/${encodeURIComponent(dsId)}/preview?limit=20`).catch(() => null);
    }

    // Focused upstream & downstream lineage for the selected asset!
    const matchNodeIds = new Set(
      (linData.nodes || [])
        .filter((n) => active && (n.id.includes(active.id) || n.label === active.name || (active.datasetId && n.id.includes(active.datasetId))))
        .map((n) => n.id)
    );
    const upstreamEdges = (linData.edges || []).filter((e) => matchNodeIds.has(e.to));
    const downstreamEdges = (linData.edges || []).filter((e) => matchNodeIds.has(e.from));
    const nodeById = new Map((linData.nodes || []).map((n) => [n.id, n]));

    const inferColumnType = (col, pol, sampleRows) => {
      if (pol?.columnTypes?.[col]) return String(pol.columnTypes[col]).toUpperCase();
      const nonNull = (sampleRows || []).map((r) => r?.[col]).filter((v) => v !== null && v !== undefined && v !== "");
      if (!nonNull.length) {
        if (/(_at|timestamp)$/i.test(col)) return "TIMESTAMP";
        if (/(_date|date)$/i.test(col)) return "DATE";
        if (/(^id$|_id$)/i.test(col)) return "VARCHAR";
        return "VARCHAR";
      }
      if (nonNull.every((v) => typeof v === "boolean")) return "BOOLEAN";
      if (nonNull.every((v) => typeof v === "number" && Number.isInteger(v))) return "BIGINT";
      if (nonNull.every((v) => typeof v === "number" && Number.isFinite(v))) return "DOUBLE";
      if (nonNull.every((v) => typeof v === "object")) return "JSON";
      if (nonNull.every((v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v))) return "DATE";
      if (nonNull.every((v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(v))) return "TIMESTAMP";
      if (nonNull.every((v) => typeof v === "string" && /^-?\d+$/.test(v))) return "BIGINT";
      if (nonNull.every((v) => typeof v === "string" && /^-?\d+\.\d+$/.test(v))) return "DOUBLE";
      return "VARCHAR";
    };

    const buildFullDefinition = (asset) => {
      if (!asset) return { summaryHtml: "", codeText: "", codeLabel: "Definition" };
      const dsId = asset.datasetId || asset.id.replace(/^table:/, "");
      const dsObj = (v2.datasets || []).find((d) => d.id === dsId);
      const measObj = (v2.measures || []).find((m) => m.id === asset.id || `measure:${m.id}` === asset.id || m.name === asset.name);
      const repObj = (v2.reports || []).find((r) => r.id === asset.id || `report:${r.id}` === asset.id || r.name === asset.name);

      if (asset.kind === "MEASURE" && measObj) {
        const filtersList = (measObj.filters || [])
          .map((f) => `${f.field} ${f.op} ${f.values ? f.values.join(",") : f.value}`)
          .join(" AND ");
        const joinsList = (measObj.joins || [])
          .map((j) => `${j.joinType || "LEFT"} JOIN ${j.datasetId} AS ${j.alias} ON ${j.baseField} = ${j.targetField}`)
          .join("\n  ");
        const expr =
          measObj.operation === "FORMULA" && measObj.formula
            ? measObj.formula
            : `${measObj.operation}(${measObj.field || "*"})`;
        const sqlDef = [
          `-- Business Measure: ${measObj.name} (v${measObj.version})`,
          `SELECT ${expr}${measObj.unit ? ` /* unit: ${measObj.unit} */` : ""}`,
          `FROM ${measObj.datasetId}`,
          ...(joinsList ? [`  ${joinsList}`] : []),
          ...(filtersList ? [`WHERE ${filtersList}`] : []),
          ...(measObj.view?.group ? [`GROUP BY ${measObj.view.group} (${measObj.view.grain || "CATEGORY"})`] : [])
        ].join("\n");
        const summaryHtml = `
          <div class="v2-card v2-card-subtle" style="margin-bottom:14px">
            <div class="v2-eyebrow">Full Measure Definition</div>
            <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:8px;margin-top:8px;font-size:12.5px">
              <div><span class="v2-desc">Expression:</span> <code>${esc(expr)}</code></div>
              <div><span class="v2-desc">Source Table:</span> <strong>${esc(measObj.datasetId)}</strong></div>
              <div><span class="v2-desc">Version:</span> v${measObj.version} (${measObj.published ? "Published" : "Draft"})</div>
              <div><span class="v2-desc">Unit / Currency:</span> ${esc(measObj.currency || measObj.unit || "None")}</div>
              <div><span class="v2-desc">Target:</span> ${measObj.targetValue != null ? esc(String(measObj.targetValue)) : "Not set"}</div>
              <div><span class="v2-desc">Joins:</span> ${(measObj.joins || []).length} · <span class="v2-desc">Filters:</span> ${(measObj.filters || []).length}</div>
            </div>
            ${measObj.description ? `<p class="v2-desc" style="margin-top:8px">${esc(measObj.description)}</p>` : ""}
            <pre class="v2-nb-pre" style="margin-top:8px;padding:8px 10px;background:var(--bg-surface);border:1px solid var(--border);border-radius:6px">${esc(sqlDef)}</pre>
          </div>`;
        return { summaryHtml, codeText: `${sqlDef}\n\n/* Full JSON Spec */\n${JSON.stringify(measObj, null, 2)}`, codeLabel: "Measure SQL & Spec" };
      }

      if (asset.kind === "REPORT" && repObj) {
        const tiles = repObj.spec?.tiles || repObj.tiles || [];
        const summaryHtml = `
          <div class="v2-card v2-card-subtle" style="margin-bottom:14px">
            <div class="v2-eyebrow">Full Dashboard Definition</div>
            <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:8px;margin-top:8px;font-size:12.5px">
              <div><span class="v2-desc">Status:</span> ${repObj.publishedRevision ? `Published r${repObj.publishedRevision}` : `Draft r${repObj.draftRevision || 1}`}</div>
              <div><span class="v2-desc">Tiles:</span> ${tiles.length || repObj.tileCount || "—"}</div>
              <div><span class="v2-desc">Filter Label:</span> ${esc(repObj.spec?.filterLabel || "None")}</div>
              <div><span class="v2-desc">Owner:</span> ${esc(repObj.owner || "—")}</div>
            </div>
            ${repObj.description || repObj.spec?.description ? `<p class="v2-desc" style="margin-top:8px">${esc(repObj.description || repObj.spec?.description)}</p>` : ""}
          </div>`;
        return { summaryHtml, codeText: JSON.stringify(repObj, null, 2), codeLabel: "Dashboard Specification" };
      }

      // TABLE / VIEW / DATASET full definition + DDL + Governance Policy + RLS rules
      const cols = asset.columns || dsObj?.schemaColumns || [];
      const pol = (govData.datasetPolicies || []).find((p) => p.datasetId === dsId);
      const rlsRules = (govData.rlsPolicies || []).filter((r) => r.datasetId === dsId && r.active);
      const sampleRows = dsDetail?.rows || [];
      const colDefs = cols.map((c) => {
        const inferredType = inferColumnType(c, pol, sampleRows);
        const piiTag = asset.piiColumns?.[c] || pol?.piiColumns?.[c];
        return `  "${c}" ${inferredType}${piiTag ? ` /* PII: ${piiTag} */` : ""}`;
      });
      const createdHow =
        dsObj?.connectorType === "CSV_UPLOAD"
          ? "CSV file upload"
          : dsObj?.connectorType === "JSON_UPLOAD"
          ? "JSON / API ingestion"
          : dsObj?.connectorType === "PARQUET"
          ? "Apache Parquet partition ingest"
          : dsObj?.connectorType
          ? `Connector sync (${dsObj.connectorType})`
          : asset.kind === "VIEW"
          ? "SQL / Materialized View"
          : "Workspace ingestion";
      const upstreamNames = upstreamEdges.map((e) => nodeById.get(e.from)?.label || e.from);
      const ddl = [
        `-- Table: ${asset.fqn || dsId}`,
        `-- Created via: ${createdHow}${upstreamNames.length ? ` ← ${upstreamNames.join(", ")}` : ""}`,
        `-- Branch: ${dsObj?.branch || "main"} | Last Ingested: ${dsObj?.lastIngestedAt || "—"}`,
        `-- Classification: ${dsObj?.classification || asset.classification || "INTERNAL"} | Jurisdiction: ${dsObj?.jurisdiction || asset.jurisdiction || "EU"}`,
        `CREATE TABLE "${dsId.replace(/[^a-zA-Z0-9_]/g, "_")}" (`,
        colDefs.length ? colDefs.join(",\n") : "  -- schema columns pending ingestion",
        `);`,
        ...(rlsRules.length
          ? ["", "-- Active Row-Level Security (RLS) Policies:", ...rlsRules.map((r) => `--   [${r.subjectType}:${r.subjectValue}] ${r.field} ${r.operator} ${JSON.stringify(r.values)}`)]
          : [])
      ].join("\n");

      const originInfo = classifySourceOrigin(asset);
      const summaryHtml = `
        <div class="v2-card v2-card-subtle" style="margin-bottom:14px">
          <div class="v2-between" style="align-items:center">
            <div class="v2-eyebrow" style="margin:0">Full Table Definition &amp; Connection Mode</div>
            <span class="v2-pill ${originInfo.pillClass}">${esc(originInfo.badge)}</span>
          </div>
          <div style="font-size:12.5px;margin-top:6px;padding:6px 9px;background:var(--bg-surface);border:1px solid var(--border);border-radius:6px">
            <strong>Connection / Origin:</strong> ${esc(originInfo.detail)}
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:8px;margin-top:8px;font-size:12.5px">
            <div><span class="v2-desc">How It Was Created:</span> <strong>${esc(createdHow)}</strong></div>
            <div><span class="v2-desc">Dataset ID:</span> <code>${esc(dsId)}</code></div>
            <div><span class="v2-desc">Branch / Origin:</span> <code>${esc(dsObj?.branch || "main")}</code>${upstreamNames.length ? ` ← ${esc(upstreamNames.join(", "))}` : ""}</div>
            <div><span class="v2-desc">Last Ingested:</span> ${dsObj?.lastIngestedAt ? esc(new Date(dsObj.lastIngestedAt).toLocaleString()) : "—"}</div>
            <div><span class="v2-desc">Classification:</span> <strong>${esc(dsObj?.classification || asset.classification || "INTERNAL")}</strong></div>
            <div><span class="v2-desc">Jurisdiction:</span> <strong>${esc(dsObj?.jurisdiction || asset.jurisdiction || "EU-ALL")}</strong></div>
            <div><span class="v2-desc">Active RLS Rules:</span> <strong>${rlsRules.length}</strong></div>
            <div><span class="v2-desc">Steward / Roles:</span> ${esc(asset.steward || pol?.steward || "Unassigned")} · ${pol?.analyticsRoles?.length ? esc(pol.analyticsRoles.join(", ")) : "All authorized"}</div>
          </div>
          ${asset.description ? `<p class="v2-desc" style="margin-top:8px">${esc(asset.description)}</p>` : ""}
        </div>`;

      return { summaryHtml, codeText: ddl, codeLabel: "Table DDL & Policies", pol, sampleRows };
    };

    const fullDef = buildFullDefinition(active);

    const activeDsId = active ? active.datasetId || active.id.replace(/^table:/, "") : "";
    const tableMeasures = (v2.measures || []).filter(
      (m) => m.datasetId === activeDsId || (m.joins || []).some((j) => j.datasetId === activeDsId)
    );
    const tablePol = (govData.datasetPolicies || []).find((p) => p.datasetId === activeDsId) || null;
    const tableRls = (govData.rlsPolicies || []).filter((r) => r.datasetId === activeDsId);
    const tablePiiEntries = Object.entries({ ...(active?.piiColumns || {}), ...(tablePol?.piiColumns || {}) });
    const policyCount = tableRls.length + tablePiiEntries.length + (tablePol ? 1 : 0);

    const activeOrigin = classifySourceOrigin(active);

    host.innerHTML = `<div class="v2-catalog-split">
      <aside class="v2-card">
        <div class="v2-eyebrow">Veridian Catalog</div>
        <input type="search" id="v2-cat-search" value="${esc(search)}" placeholder="Search tables, measures, reports…" style="margin:8px 0 8px" />
        <div class="v2-row" style="gap:4px;flex-wrap:wrap;margin-bottom:8px">
          ${[
            ["ALL", "All"],
            ["CONNECTOR", "Connectors"],
            ["POINTER", "Data Pointers"],
            ["MANUAL", "Manual"],
            ["TRANSFORM", "Transforms"],
            ["MEASURE", "Measures"],
            ["REPORT", "Reports"]
          ]
            .map(
              ([k, lbl]) =>
                `<button type="button" class="v2-chip ${originFilter === k ? "selected" : ""}" data-cat-origin="${k}" style="font-size:10.5px;padding:1px 7px">${lbl}</button>`
            )
            .join("")}
        </div>
        <div style="display:flex;flex-direction:column;gap:3px;max-height:460px;overflow-y:auto">
          ${filtered
            .map((a) => {
              const orig = classifySourceOrigin(a);
              return `<button type="button" class="v2-asset-btn ${active?.id === a.id ? "active" : ""}" data-cat-pick="${esc(a.id)}">
                <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(a.name)}</span>
                <span class="v2-pill ${orig.pillClass}" style="font-size:10px;flex-shrink:0">${esc(orig.badge)}</span>
              </button>`;
            })
            .join("") || `<p class="v2-desc">No matching governed assets.</p>`}
        </div>
      </aside>

      <section class="v2-card">
        ${
          active
            ? `
              <div class="v2-between">
                <div>
                  <div class="v2-eyebrow">${esc(active.kind)} · ${esc(activeOrigin.badge)} · ${esc(active.jurisdiction || "EU-ALL")}</div>
                  <h2 class="v2-h2" style="font-size:18px;margin-top:2px">${esc(active.name)}</h2>
                  <p class="v2-desc"><code>${esc(active.fqn || active.id)}</code>${active.steward ? ` · Steward: ${esc(active.steward)}` : ""}</p>
                </div>
                <div class="v2-row">
                  <span class="v2-pill ${active.certification === "CERTIFIED" ? "v2-pill-green" : ""}">${esc(active.certification || "GOVERNED")}</span>
                  ${
                    active.kind === "TABLE" || active.kind === "VIEW"
                      ? `<button type="button" class="v2-btn v2-btn-sm" id="v2-cat-open-sql">Query in SQL Lab →</button>
                         <button type="button" class="v2-btn v2-btn-primary v2-btn-sm" id="v2-cat-new-meas">+ Create Measure</button>`
                      : ""
                  }
                </div>
              </div>

              <div class="v2-subnav" style="margin:14px 0">
                <button type="button" class="v2-subtab ${detailTab === "overview" ? "active" : ""}" data-cat-tab="overview">Overview &amp; Sample</button>
                <button type="button" class="v2-subtab ${detailTab === "columns" ? "active" : ""}" data-cat-tab="columns">Columns (${(active.columns || []).length})</button>
                <button type="button" class="v2-subtab ${detailTab === "measures" ? "active" : ""}" data-cat-tab="measures">Measures (${tableMeasures.length})</button>
                <button type="button" class="v2-subtab ${detailTab === "policies" ? "active" : ""}" data-cat-tab="policies">Policies (${policyCount})</button>
                <button type="button" class="v2-subtab ${detailTab === "definition" ? "active" : ""}" data-cat-tab="definition">Full Definition / DDL</button>
                <button type="button" class="v2-subtab ${detailTab === "lineage" ? "active" : ""}" data-cat-tab="lineage">Focused Lineage</button>
              </div>

              ${
                detailTab === "overview"
                  ? `
                    ${fullDef.summaryHtml}
                    <div class="v2-grid-3" style="margin-bottom:14px">
                      <div class="v2-card v2-card-subtle"><div class="v2-kpi-label">Rows</div><div class="v2-kpi-num" style="font-size:20px">${active.rowCount ?? "—"}</div></div>
                      <div class="v2-card v2-card-subtle"><div class="v2-kpi-label">Columns</div><div class="v2-kpi-num" style="font-size:20px">${active.columnCount ?? (active.columns || []).length}</div></div>
                      <div class="v2-card v2-card-subtle"><div class="v2-kpi-label">PII Protected Columns</div><div class="v2-kpi-num" style="font-size:20px">${Object.keys(active.piiColumns || {}).length}</div></div>
                    </div>
                    ${
                      dsDetail?.rows?.length
                        ? `<div class="table-wrap"><table>
                            <thead><tr>${(dsDetail.columns || []).map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead>
                            <tbody>${dsDetail.rows.slice(0, 10).map((r) => `<tr>${(dsDetail.columns || []).map((c) => `<td>${esc(r[c] ?? "—")}</td>`).join("")}</tr>`).join("")}</tbody>
                          </table></div>`
                        : `<p class="v2-desc">${esc(active.description || "Select Full Definition / DDL, Columns, or Focused Lineage above to inspect full details.")}</p>`
                    }
                  `
                  : detailTab === "measures"
                  ? `
                    <div class="v2-between" style="margin-bottom:10px;align-items:center">
                      <span class="v2-desc">${tableMeasures.length} business measure(s) built on <code>${esc(activeDsId)}</code></span>
                      <button type="button" class="v2-btn v2-btn-sm v2-btn-primary" id="v2-cat-new-meas-tab">+ New Measure on This Table</button>
                    </div>
                    ${
                      tableMeasures.length
                        ? `<div class="table-wrap"><table>
                            <thead><tr><th>Measure</th><th>Formula / Operation</th><th>Status</th><th>Unit / Target</th><th></th></tr></thead>
                            <tbody>${tableMeasures
                              .map((m) => {
                                const expr = m.operation === "FORMULA" && m.formula ? m.formula : `${m.operation}(${m.field || "*"})`;
                                const viaJoin = m.datasetId !== activeDsId;
                                return `<tr>
                                  <td><strong>${esc(m.name)}</strong> <span class="v2-desc">v${m.version}</span>${viaJoin ? ` <span class="v2-pill" style="font-size:10px">Joined</span>` : ""}</td>
                                  <td><code>${esc(expr)}</code></td>
                                  <td><span class="v2-pill ${m.published ? "v2-pill-green" : "v2-pill-amber"}">${m.published ? "Published" : "Draft"}</span></td>
                                  <td>${esc(m.currency || m.unit || "—")}${m.targetValue != null ? ` · Goal: ${esc(String(m.targetValue))}` : ""}</td>
                                  <td><button type="button" class="v2-btn v2-btn-sm" data-cat-open-meas="${esc(m.id)}">Open →</button></td>
                                </tr>`;
                              })
                              .join("")}</tbody>
                          </table></div>`
                        : `<div class="v2-card v2-card-subtle"><p class="v2-desc">No business measures reference this table yet. Click <strong>+ New Measure on This Table</strong> to define one.</p></div>`
                    }
                  `
                  : detailTab === "policies"
                  ? `
                    <div class="v2-between" style="margin-bottom:10px;align-items:center">
                      <span class="v2-desc">Access, PII masking &amp; Row-Level Security (RLS) policies for <code>${esc(activeDsId)}</code></span>
                      <button type="button" class="v2-btn v2-btn-sm" id="v2-cat-manage-policies">Manage Policies &amp; RLS →</button>
                    </div>
                    <div class="v2-grid-2" style="margin-bottom:12px">
                      <div class="v2-card v2-card-subtle">
                        <div class="v2-eyebrow">Table Governance Policy</div>
                        <div style="display:flex;flex-direction:column;gap:5px;margin-top:8px;font-size:12.5px">
                          <div><span class="v2-desc">Certification:</span> <strong>${esc(tablePol?.certification || active.certification || "DRAFT")}</strong></div>
                          <div><span class="v2-desc">Steward:</span> <strong>${esc(tablePol?.steward || active.steward || "Unassigned")}</strong></div>
                          <div><span class="v2-desc">Allowed Analytics Roles:</span> ${tablePol?.analyticsRoles?.length ? tablePol.analyticsRoles.map((r) => `<span class="v2-pill" style="font-size:10.5px">${esc(r)}</span>`).join(" ") : `<span class="v2-desc">Default clearance rules</span>`}</div>
                        </div>
                      </div>
                      <div class="v2-card v2-card-subtle">
                        <div class="v2-eyebrow">PII Column Masking (${tablePiiEntries.length})</div>
                        ${
                          tablePiiEntries.length
                            ? `<div style="display:flex;flex-direction:column;gap:5px;margin-top:8px;font-size:12.5px">
                                ${tablePiiEntries
                                  .map(([col, cat]) => `<div class="v2-between"><code>${esc(col)}</code><span class="v2-pill v2-pill-amber">${esc(cat)} · Pseudonymized</span></div>`)
                                  .join("")}
                              </div>`
                            : `<p class="v2-desc" style="margin-top:8px">No PII-masked columns configured on this table.</p>`
                        }
                      </div>
                    </div>
                    <div class="v2-card v2-card-subtle">
                      <div class="v2-eyebrow" style="margin-bottom:8px">Row-Level Security (RLS) Policies (${tableRls.length})</div>
                      ${
                        tableRls.length
                          ? `<div class="table-wrap"><table>
                              <thead><tr><th>Policy Name</th><th>Subject</th><th>Predicate</th><th>Status</th></tr></thead>
                              <tbody>${tableRls
                                .map(
                                  (r) => `<tr>
                                    <td><strong>${esc(r.name)}</strong></td>
                                    <td><code>${esc(r.subjectType)}:${esc(r.subjectValue)}</code></td>
                                    <td><code>${esc(r.field)} ${esc(r.operator)} ${esc(JSON.stringify(r.values))}</code></td>
                                    <td><span class="v2-pill ${r.active ? "v2-pill-green" : ""}">${r.active ? "Active" : "Disabled"}</span></td>
                                  </tr>`
                                )
                                .join("")}</tbody>
                            </table></div>`
                          : `<p class="v2-desc">No Row-Level Security predicates configured on this table yet.</p>`
                      }
                    </div>
                  `
                  : detailTab === "definition"
                  ? `
                    ${fullDef.summaryHtml}
                    <div class="v2-between" style="margin-bottom:6px;align-items:center">
                      <span class="v2-eyebrow" style="margin:0">${esc(fullDef.codeLabel)}</span>
                      <button type="button" class="v2-btn v2-btn-sm" id="v2-cat-copy-def">Copy Definition</button>
                    </div>
                    <pre class="v2-nb-pre" style="padding:12px;background:var(--bg-subtle);border:1px solid var(--border);border-radius:8px;max-height:420px">${esc(fullDef.codeText)}</pre>
                  `
                  : detailTab === "columns"
                  ? `<div class="table-wrap"><table>
                      <thead><tr><th>Column Name</th><th>Data Type</th><th>Nullable</th><th>PII / Masking</th><th>Sample Value</th></tr></thead>
                      <tbody>${(active.columns || [])
                        .map((col) => {
                          const rows = dsDetail?.rows || [];
                          const sampleVal = rows.find((r) => r?.[col] !== null && r?.[col] !== undefined)?.[col];
                          const hasNull = rows.some((r) => r?.[col] === null || r?.[col] === undefined || r?.[col] === "");
                          const colType = inferColumnType(col, fullDef.pol, rows);
                          const pii = active.piiColumns?.[col] || fullDef.pol?.piiColumns?.[col];
                          const isKey = /^id$/i.test(col) || /_id$/i.test(col);
                          return `<tr>
                            <td><strong>${esc(col)}</strong>${isKey ? ` <span class="v2-pill" style="font-size:10px;padding:0 5px">KEY</span>` : ""}</td>
                            <td><code style="font-weight:600;color:var(--brand)">${esc(colType)}</code></td>
                            <td><span class="v2-desc">${rows.length ? (hasNull ? "YES" : "NO") : "—"}</span></td>
                            <td>${pii ? `<span class="v2-pill v2-pill-amber">${esc(pii)}</span>` : `<span class="v2-desc">Standard</span>`}</td>
                            <td><code>${esc(sampleVal ?? "—")}</code></td>
                          </tr>`;
                        })
                        .join("")}</tbody>
                    </table></div>`
                  : (() => {
                      const upNodes = upstreamEdges.map((e) => {
                        const n = nodeById.get(e.from);
                        return { id: e.from, label: n?.label || e.from, kind: n?.kind || "SOURCE" };
                      });
                      const downNodes = downstreamEdges.map((e) => {
                        const n = nodeById.get(e.to);
                        return { id: e.to, label: n?.label || e.to, kind: n?.kind || "DEPENDENT" };
                      });
                      const kindColor = (k) => {
                        const u = String(k || "").toUpperCase();
                        if (u.includes("CONNECTOR") || u.includes("SOURCE")) return "#0d9488";
                        if (u.includes("MEASURE") || u.includes("METRIC")) return "#047857";
                        if (u.includes("REPORT") || u.includes("DASHBOARD")) return "#d97706";
                        if (u.includes("TRANSFORM") || u.includes("VIEW")) return "#7c3aed";
                        return "#2563eb";
                      };
                      const maxSide = Math.max(1, upNodes.length, downNodes.length);
                      const svgH = Math.max(200, maxSide * 66 + 44);
                      const svgW = 760;
                      const nodeW = 195;
                      const nodeH = 44;
                      const leftX = 16;
                      const midX = 282;
                      const rightX = 548;
                      const midY = Math.round(svgH / 2 - nodeH / 2);

                      const posY = (i, total) => {
                        const span = total * 62;
                        const top = Math.max(20, Math.round((svgH - span) / 2));
                        return top + i * 62;
                      };

                      const trunc = (s, n = 23) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

                      const upSvg = upNodes.map((n, i) => {
                        const y = posY(i, upNodes.length);
                        const x1 = leftX + nodeW;
                        const y1 = y + nodeH / 2;
                        const x2 = midX;
                        const y2 = midY + nodeH / 2;
                        const cx = (x1 + x2) / 2;
                        const col = kindColor(n.kind);
                        return `
                          <path d="M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}" fill="none" stroke="#94a3b8" stroke-width="1.8" marker-end="url(#v2-flow-arrow)" />
                          <g class="v2-flow-node" data-flow-jump="${esc(n.label)}" style="cursor:pointer">
                            <rect x="${leftX}" y="${y}" width="${nodeW}" height="${nodeH}" rx="8" fill="#ffffff" stroke="${col}" stroke-width="1.5" />
                            <rect x="${leftX}" y="${y}" width="5" height="${nodeH}" rx="2" fill="${col}" />
                            <text x="${leftX + 13}" y="${y + 17}" font-size="9.5" font-weight="700" fill="${col}">${esc(n.kind)}</text>
                            <text x="${leftX + 13}" y="${y + 33}" font-size="11.5" font-weight="600" fill="#0f172a">${esc(trunc(n.label))}</text>
                          </g>`;
                      });

                      const downSvg = downNodes.map((n, i) => {
                        const y = posY(i, downNodes.length);
                        const x1 = midX + nodeW;
                        const y1 = midY + nodeH / 2;
                        const x2 = rightX;
                        const y2 = y + nodeH / 2;
                        const cx = (x1 + x2) / 2;
                        const col = kindColor(n.kind);
                        return `
                          <path d="M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}" fill="none" stroke="#64748b" stroke-width="1.8" marker-end="url(#v2-flow-arrow)" />
                          <g class="v2-flow-node" data-flow-jump="${esc(n.label)}" style="cursor:pointer">
                            <rect x="${rightX}" y="${y}" width="${nodeW}" height="${nodeH}" rx="8" fill="#ffffff" stroke="${col}" stroke-width="1.5" />
                            <rect x="${rightX}" y="${y}" width="5" height="${nodeH}" rx="2" fill="${col}" />
                            <text x="${rightX + 13}" y="${y + 17}" font-size="9.5" font-weight="700" fill="${col}">${esc(n.kind)}</text>
                            <text x="${rightX + 13}" y="${y + 33}" font-size="11.5" font-weight="600" fill="#0f172a">${esc(trunc(n.label))}</text>
                          </g>`;
                      });

                      const centerCol = kindColor(active.kind);
                      const flowSvgHtml = `
                        <div style="overflow-x:auto;background:#f8fafc;border:1px solid var(--border);border-radius:10px;padding:10px">
                          <svg viewBox="0 0 ${svgW} ${svgH}" width="100%" style="min-width:640px;max-height:420px;display:block">
                            <defs>
                              <marker id="v2-flow-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                                <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748b" />
                              </marker>
                            </defs>
                            <text x="${leftX}" y="14" font-size="10" font-weight="700" fill="#64748b">UPSTREAM SOURCES (${upNodes.length})</text>
                            <text x="${midX}" y="14" font-size="10" font-weight="700" fill="#2563eb">SELECTED ASSET</text>
                            <text x="${rightX}" y="14" font-size="10" font-weight="700" fill="#047857">DOWNSTREAM CONSUMERS (${downNodes.length})</text>
                            ${upNodes.length === 0 ? `<text x="${leftX}" y="${midY + 26}" font-size="11" fill="#94a3b8">Root source (no upstream)</text>` : upSvg.join("")}
                            ${downNodes.length === 0 ? `<text x="${rightX}" y="${midY + 26}" font-size="11" fill="#94a3b8">No downstream consumers yet</text>` : downSvg.join("")}
                            <g>
                              <rect x="${midX}" y="${midY}" width="${nodeW}" height="${nodeH + 6}" rx="9" fill="#eff6ff" stroke="${centerCol}" stroke-width="2.2" />
                              <text x="${midX + 12}" y="${midY + 18}" font-size="9.5" font-weight="700" fill="${centerCol}">${esc(active.kind)} · FOCAL</text>
                              <text x="${midX + 12}" y="${midY + 36}" font-size="12" font-weight="700" fill="#0f172a">${esc(trunc(active.name, 22))}</text>
                            </g>
                          </svg>
                        </div>
                        <p class="v2-desc" style="font-size:11.5px;margin-top:6px">Click any upstream or downstream node in the diagram to jump straight to its definition and lineage.</p>
                      `;

                      const listHtml = `<div class="v2-grid-2">
                        <div class="v2-card v2-card-subtle">
                          <strong class="v2-kpi-label">Upstream Sources (${upNodes.length})</strong>
                          <div style="display:flex;flex-direction:column;gap:6px;margin-top:8px">
                            ${upNodes.length ? upNodes.map((n) => `<div class="v2-between"><span><strong>${esc(n.label)}</strong></span><span class="v2-pill">${esc(n.kind)}</span></div>`).join("") : `<p class="v2-desc">Root asset (no upstream dependencies).</p>`}
                          </div>
                        </div>
                        <div class="v2-card v2-card-subtle">
                          <strong class="v2-kpi-label">Downstream Impact (${downNodes.length})</strong>
                          <div style="display:flex;flex-direction:column;gap:6px;margin-top:8px">
                            ${downNodes.length ? downNodes.map((n) => `<div class="v2-between"><span><strong>${esc(n.label)}</strong></span><span class="v2-pill v2-pill-green">${esc(n.kind)}</span></div>`).join("") : `<p class="v2-desc">No downstream measures or reports affected yet.</p>`}
                          </div>
                        </div>
                      </div>`;

                      return `
                        <div class="v2-between" style="margin-bottom:10px;align-items:center">
                          <span class="v2-desc">${upNodes.length} upstream → <strong>${esc(active.name)}</strong> → ${downNodes.length} downstream</span>
                          <div class="v2-row" style="gap:4px">
                            <button type="button" class="v2-btn v2-btn-sm ${lineageMode === "flow" ? "v2-btn-primary" : ""}" data-lin-mode="flow">Data Flow View</button>
                            <button type="button" class="v2-btn v2-btn-sm ${lineageMode === "list" ? "v2-btn-primary" : ""}" data-lin-mode="list">List View</button>
                          </div>
                        </div>
                        ${lineageMode === "flow" ? flowSvgHtml : listHtml}
                      `;
                    })()
              }
            `
            : `<p class="v2-desc">No catalog assets registered yet.</p>`
        }
      </section>
    </div>`;

    host.querySelector("#v2-cat-search")?.addEventListener("input", (e) => {
      search = e.target.value.trim().toLowerCase();
      void paint();
    });
    host.querySelectorAll("[data-cat-origin]").forEach((btn) => {
      btn.addEventListener("click", () => {
        originFilter = btn.dataset.catOrigin;
        void paint();
      });
    });
    host.querySelectorAll("[data-cat-pick]").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectedId = btn.dataset.catPick;
        void paint();
      });
    });
    host.querySelectorAll("[data-cat-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        detailTab = btn.dataset.catTab;
        void paint();
      });
    });
    host.querySelectorAll("[data-lin-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        lineageMode = btn.dataset.linMode;
        void paint();
      });
    });
    host.querySelectorAll("[data-flow-jump]").forEach((el) => {
      el.addEventListener("click", () => {
        const lbl = el.getAttribute("data-flow-jump");
        const match = assets.find((a) => a.name === lbl || a.id === lbl || a.datasetId === lbl);
        if (match) {
          selectedId = match.id;
          void paint();
        }
      });
    });
    host.querySelector("#v2-cat-copy-def")?.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(fullDef.codeText);
        toast("Copied full definition to clipboard.");
      } catch {
        toast("Could not access clipboard.", true);
      }
    });
    host.querySelector("#v2-cat-new-meas-tab")?.addEventListener("click", () => {
      v2.selectedDatasetId = activeDsId;
      v2.subRoute.explore = "measures";
      navigate("explore");
    });
    host.querySelectorAll("[data-cat-open-meas]").forEach((btn) => {
      btn.addEventListener("click", () => {
        v2.selectedMeasureId = btn.dataset.catOpenMeas;
        v2.subRoute.explore = "measures";
        navigate("explore");
      });
    });
    host.querySelector("#v2-cat-manage-policies")?.addEventListener("click", () => {
      v2.selectedDatasetId = activeDsId;
      v2.subRoute.data = "policy";
      void renderData(host.closest(".v2-canvas") || document.getElementById("v2-canvas"), navigate);
    });
    host.querySelector("#v2-cat-open-sql")?.addEventListener("click", () => {
      const dsId = active.datasetId || active.id.replace(/^table:/, "");
      v2.selectedDatasetId = dsId;
      v2.preselectedSql = `SELECT * FROM ${dsId.replace(/[^a-zA-Z0-9_]/g, "_")} LIMIT 25`;
      v2.subRoute.explore = "sql";
      navigate("explore");
    });
    host.querySelector("#v2-cat-new-meas")?.addEventListener("click", () => {
      v2.selectedDatasetId = active.datasetId || active.id.replace(/^table:/, "");
      v2.subRoute.explore = "measures";
      navigate("explore");
    });
  }

  await paint();
}

export async function renderDataSources(canvas, navigate) {
  canvas.innerHTML = `<div class="v2-container"><div id="v2-sources-body"></div></div>`;
  await mountAddDataWizard(canvas.querySelector("#v2-sources-body"), navigate, true);
}

/* --- 4B. Data & Sources (Visual Connector Gallery with Brand Logos · CSV · Active Connections) --- */
async function mountAddDataWizard(host, navigate, standalone = false) {
  if (!v2.connectorsPayload) {
    v2.connectorsPayload = await api("/api/forge/connectors").catch(() => ({ connectors: [], catalog: [] }));
  }
  const connectors = v2.connectorsPayload.connectors || [];
  const catalog = v2.connectorsPayload.catalog || [];
  const connRestricted = demoRestrictionReason("connector_write");
  const csvRestricted = demoRestrictionReason("semantic_write");

  let mode = standalone ? "connect" : "connect"; // connect | csv | volume | existing
  let selectedDriver = null;
  let driverSearch = "";
  let csvPreview = null;
  let replaceDatasetId = "";
  let volumeUploads = [];
  let volumeUploading = false;
  let connWriteMode = "UPSERT_MERGE";
  let connTestResult = null;

  function parseCsvPreview(fileName, text) {
    const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
    if (!lines.length) return null;
    const splitLine = (line) => line.split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
    const headers = splitLine(lines[0]);
    const sampleRows = lines.slice(1, 6).map(splitLine);
    return { fileName, name: fileName.replace(/\.[^.]+$/, ""), csvText: text, headers, sampleRows, totalRows: Math.max(0, lines.length - 1) };
  }

  function paint() {
    const entry = selectedDriver ? catalog.find((c) => c.driver === selectedDriver) : null;
    const matchingDrivers = catalog.filter((c) => {
      if (driverSearch && !c.name.toLowerCase().includes(driverSearch) && !c.driver.toLowerCase().includes(driverSearch) && !(c.description || "").toLowerCase().includes(driverSearch)) {
        return false;
      }
      return true;
    });

    host.innerHTML = `
      <div class="dl-header" style="margin-bottom:14px">
        <div>
          <h1 class="dl-title">Data &amp; Sources</h1>
          <p class="v2-desc">Upload files, create tables, or connect databases and cloud apps directly into your workspace.</p>
        </div>
        <div class="dl-header-actions">
          <button type="button" class="dl-btn-secondary ${mode === "connect" ? "ds-tab-active" : ""}" data-add-mode="connect">All Sources (${catalog.length})</button>
          <button type="button" class="dl-btn-secondary ${mode === "existing" ? "ds-tab-active" : ""}" data-add-mode="existing">Active Connections (${connectors.length})</button>
        </div>
      </div>

      ${
        mode === "csv"
          ? `<section class="v2-card">
              <div class="v2-between" style="align-items:center;margin-bottom:10px">
                <div>
                  <h3 class="v2-h2" style="margin:0">Create or modify table</h3>
                  <p class="v2-desc" style="margin:2px 0 0">Upload tabular data files (CSV/TSV) to create a new table or replace an existing one.</p>
                </div>
                <button type="button" class="v2-btn v2-btn-ghost v2-btn-sm" data-add-mode="connect">← Back to Data &amp; Sources</button>
              </div>
              <div class="v2-form-grid" style="margin-top:12px">
                <label class="v2-field">Tabular File (CSV / TSV)<input type="file" id="v2-csv-file" accept=".csv,.tsv,text/csv,text/tab-separated-values" ${csvRestricted ? "disabled" : ""} /></label>
                <label class="v2-field">Target Action
                  <select id="v2-csv-replace">
                    <option value="">Create new table</option>
                    ${(v2.datasets || []).map((d) => `<option value="${esc(d.id)}" ${replaceDatasetId === d.id ? "selected" : ""}>Replace existing: ${esc(d.name)}</option>`).join("")}
                  </select>
                </label>
                <label class="v2-field">Table Name<input type="text" id="v2-csv-name" value="${esc(csvPreview?.name || "")}" placeholder="e.g. Q3 Supplier Orders" /></label>
                <label class="v2-field">Primary Key Column (optional)<input type="text" id="v2-csv-pk" placeholder="e.g. id" /></label>
              </div>
              ${
                csvPreview
                  ? `<div style="margin-top:14px">
                      <div class="v2-between" style="margin-bottom:8px">
                        <span class="v2-pill v2-pill-green">Typed Preview · ${csvPreview.totalRows} rows · ${csvPreview.headers.length} columns</span>
                        <button type="button" class="v2-btn v2-btn-primary" id="v2-csv-commit">${replaceDatasetId ? "Replace Table →" : "Create Table in Catalog →"}</button>
                      </div>
                      <div class="table-wrap"><table>
                        <thead><tr>${csvPreview.headers.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead>
                        <tbody>${csvPreview.sampleRows.map((r) => `<tr>${csvPreview.headers.map((_, i) => `<td>${esc(r[i] ?? "")}</td>`).join("")}</tr>`).join("")}</tbody>
                      </table></div>
                    </div>`
                  : ""
              }
            </section>`
          : mode === "volume"
          ? `<section class="v2-card">
              <div class="v2-between" style="align-items:center;margin-bottom:12px">
                <div>
                  <h3 class="v2-h2" style="margin:0">Upload files to a volume</h3>
                  <p class="v2-desc" style="margin:2px 0 0">Store files of any format, such as PDFs, images, audio, and CSVs, in a governed Catalog volume.</p>
                </div>
                <button type="button" class="v2-btn v2-btn-ghost v2-btn-sm" data-add-mode="connect">← Back to Data &amp; Sources</button>
              </div>
              <div class="db-image-dropzone" id="v2-vol-drop" style="min-height:150px;cursor:pointer">
                <svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="#2272b4" stroke-width="1.7"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                <div style="font-weight:600;color:#0f172a">${volumeUploading ? "Uploading to Catalog volume…" : "Drop PDFs, images, CSVs, or documents here"}</div>
                <div class="v2-desc">or click to browse files · indexed automatically for Universal Search</div>
                <input type="file" id="v2-vol-file" multiple class="hidden" />
              </div>
              ${
                volumeUploads.length
                  ? `<div style="margin-top:14px">
                      <div class="v2-eyebrow" style="margin-bottom:6px">Uploaded to Volume (${volumeUploads.length})</div>
                      <div class="table-wrap"><table>
                        <thead><tr><th>File</th><th>Type</th><th>Size</th><th>Status</th></tr></thead>
                        <tbody>${volumeUploads
                          .map(
                            (u) => `<tr>
                              <td><strong>${esc(u.title)}</strong></td>
                              <td><code>${esc(u.mimeType)}</code></td>
                              <td>${(Number(u.byteSize || 0) / 1024).toFixed(1)} KB</td>
                              <td><span class="v2-pill v2-pill-green">Stored in Volume</span></td>
                            </tr>`
                          )
                          .join("")}</tbody>
                      </table></div>
                    </div>`
                  : ""
              }
            </section>`
          : mode === "existing"
          ? `<section class="v2-card">
              <h3 class="v2-h2" style="margin-bottom:10px">Configured Data Connections (${connectors.length})</h3>
              <div class="table-wrap"><table>
                <thead><tr><th>Connection</th><th>Driver</th><th>Target Dataset</th><th>Cadence</th><th>Status</th><th>Actions</th></tr></thead>
                <tbody>${
                  connectors.length
                    ? connectors
                        .map(
                          (c) => `<tr>
                            <td>
                              <div style="display:flex;align-items:center;gap:10px">
                                ${renderConnectorLogoHtml(c.driver, c.name, 30)}
                                <strong>${esc(c.name)}</strong>
                              </div>
                            </td>
                            <td><code>${esc(c.driver)}</code></td>
                            <td><code>${esc(c.datasetId || c.targetDatasetId || "—")}</code></td>
                            <td>${c.pollIntervalSec ? `Every ${c.pollIntervalSec}s` : "Manual"}</td>
                            <td><span class="v2-pill ${c.lastStatus === "ERROR" || c.status === "ERROR" ? "v2-pill-red" : "v2-pill-green"}">${esc(c.lastStatus || c.status || "READY")}</span></td>
                            <td class="v2-row" style="gap:4px">
                              <button type="button" class="v2-btn v2-btn-sm" data-view-conn="${esc(c.id)}">View Details</button>
                              <button type="button" class="v2-btn v2-btn-sm" data-edit-conn="${esc(c.id)}" ${connRestricted ? "disabled" : ""}>Edit</button>
                              <button type="button" class="v2-btn v2-btn-primary v2-btn-sm" data-sync-conn="${esc(c.id)}" ${connRestricted ? "disabled" : ""}>Sync Now</button>
                            </td>
                          </tr>`
                        )
                        .join("")
                    : `<tr><td colspan="6" class="v2-desc" style="text-align:center;padding:28px">No external connections configured yet. Browse <strong>All Sources</strong> to connect a source.</td></tr>`
                }</tbody>
              </table></div>
            </section>`
          : selectedDriver && entry
          ? `<section class="v2-card">
              <div class="v2-between" style="align-items:center;margin-bottom:14px">
                <div style="display:flex;align-items:center;gap:12px">
                  <button type="button" class="v2-btn v2-btn-ghost v2-btn-sm" id="v2-drv-back">← All Sources</button>
                  ${renderConnectorLogoHtml(entry.driver, entry.name, 40)}
                  <div>
                    <h3 class="v2-h2" style="margin:0">${esc(entry.name)}</h3>
                    <p class="v2-desc" style="margin:0">${esc(entry.description || "Enter connection endpoint & credentials, then test access before scheduling.")}</p>
                  </div>
                </div>
              </div>

              <div class="v2-form-grid" style="margin-top:12px" id="v2-conn-fields">
                ${(entry.requiredFields || ["host", "port", "database", "user", "password", "sqlQuery"])
                  .map(
                    (f) => `<label class="v2-field">${esc(f)}
                      <input type="${/password|secret|token|key/i.test(f) ? "password" : "text"}" data-conn-f="${esc(f)}" placeholder="${esc(f)}" />
                    </label>`
                  )
                  .join("")}
              </div>

              <div class="v2-row" style="margin-top:12px">
                <button type="button" class="v2-btn" id="v2-conn-test" ${connRestricted ? "disabled" : ""}>1. Test Connection</button>
              </div>

              ${connTestResult ? `<pre class="v2-code" style="margin-top:10px">${esc(connTestResult)}</pre>` : ""}

              <details style="margin-top:14px" open>
                <summary style="cursor:pointer;font-weight:600;color:var(--ink-secondary)">Step 2 · Target dataset &amp; sync behavior</summary>
                <div class="v2-form-grid" style="margin-top:10px">
                  <label class="v2-field">Connection name<input id="v2-conn-name" value="${esc((entry.name || "Source") + " Production")}" /></label>
                  <label class="v2-field">Target dataset ID<input id="v2-conn-ds" value="ds-${esc(selectedDriver.toLowerCase().replace(/[^a-z0-9]+/g, "-"))}" /></label>
                  <label class="v2-field">Poll interval
                    <select id="v2-conn-int">
                      <option value="0">Manual only</option>
                      <option value="300">Every 5 minutes</option>
                      <option value="3600">Hourly</option>
                    </select>
                  </label>
                  <label class="v2-field">Write mode
                    <select id="v2-conn-wm">
                      ${opt("UPSERT_MERGE", "Upsert / Merge", connWriteMode === "UPSERT_MERGE")}
                      ${opt("APPEND_LOG", "Append Only", connWriteMode === "APPEND_LOG")}
                      ${opt("REPLACE_SNAPSHOT", "Replace Snapshot", connWriteMode === "REPLACE_SNAPSHOT")}
                    </select>
                  </label>
                  ${
                    connWriteMode === "UPSERT_MERGE"
                      ? `<label class="v2-field">Upsert merge key<input id="v2-conn-mk" value="${esc(entry.defaultMergeKey || "id")}" /></label>`
                      : ""
                  }
                </div>
                <button type="button" class="v2-btn v2-btn-primary" id="v2-conn-save" style="margin-top:12px" ${connRestricted ? "disabled" : ""}>2. Save Connection</button>
              </details>
            </section>`
          : `<div>
              <!-- Featured File Upload Actions -->
              <div class="v2-grid-2" style="margin-bottom:16px">
                <button type="button" class="ds-connector-card" data-add-mode="csv" style="padding:16px 18px">
                  <div class="ds-card-top">
                    <span class="ds-logo-box" style="width:42px;height:42px;background:#edf5fc;border-color:#bfdbfe;color:#2272b4">
                      <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/><line x1="9" y1="9" x2="9" y2="21"/></svg>
                    </span>
                    <div class="ds-card-head">
                      <div class="ds-card-name" style="font-size:14.5px">Create or modify table</div>
                      <p class="ds-card-desc" style="margin-top:3px">Upload tabular data files to create a new table or replace an existing one.</p>
                    </div>
                  </div>
                </button>

                <button type="button" class="ds-connector-card" data-add-mode="volume" style="padding:16px 18px">
                  <div class="ds-card-top">
                    <span class="ds-logo-box" style="width:42px;height:42px;background:#ecfdf5;border-color:#a7f3d0;color:#047857">
                      <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                    </span>
                    <div class="ds-card-head">
                      <div class="ds-card-name" style="font-size:14.5px">Upload files to a volume</div>
                      <p class="ds-card-desc" style="margin-top:3px">Store files of any format, such as PDFs, images and CSVs, in a governed Catalog volume.</p>
                    </div>
                  </div>
                </button>
              </div>

              <div class="dl-search-wrap" style="margin-bottom:14px">
                <svg class="dl-search-ico" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7.5"/><line x1="20" y1="20" x2="16.4" y2="16.4"/></svg>
                <input type="search" class="dl-search-input" id="v2-drv-search" value="${esc(driverSearch)}" placeholder="Search ${catalog.length} connectors (PostgreSQL, SAP, Snowflake, Stripe, Salesforce, Google Sheets…)" autocomplete="off" />
              </div>

              <div class="ds-connector-grid">
                ${
                  matchingDrivers.length
                    ? matchingDrivers
                        .map((c) => `<button type="button" class="ds-connector-card" data-pick-drv="${esc(c.driver)}">
                            <div class="ds-card-top">
                              ${renderConnectorLogoHtml(c.driver, c.name, 38)}
                              <div class="ds-card-head">
                                <div class="ds-card-name">${esc(c.name)}</div>
                              </div>
                            </div>
                            <p class="ds-card-desc">${esc(c.description || `Connect and sync data from ${c.name}.`)}</p>
                            <div class="ds-card-foot">
                              <span class="ds-connect-cta">Configure →</span>
                            </div>
                          </button>`)
                        .join("")
                    : `<div class="dl-empty" style="grid-column:1/-1">No connectors match "${esc(driverSearch)}".</div>`
                }
              </div>
            </div>`
      }
    `;

    host.querySelectorAll("[data-add-mode]").forEach((b) => {
      b.addEventListener("click", () => {
        mode = b.dataset.addMode;
        if (mode === "connect") selectedDriver = null;
        paint();
      });
    });

    host.querySelector("#v2-drv-back")?.addEventListener("click", () => {
      selectedDriver = null;
      connTestResult = null;
      paint();
    });

    host.querySelector("#v2-csv-replace")?.addEventListener("change", (e) => {
      replaceDatasetId = e.target.value;
      const existing = (v2.datasets || []).find((d) => d.id === replaceDatasetId);
      if (existing && csvPreview) csvPreview.name = existing.name;
      paint();
    });

    const uploadVolumeFiles = async (fileList) => {
      const files = [...(fileList || [])];
      if (!files.length) return;
      volumeUploading = true;
      paint();
      for (const file of files) {
        try {
          const buf = await file.arrayBuffer();
          const bytes = new Uint8Array(buf);
          let bin = "";
          for (let i = 0; i < bytes.length; i += 0x8000) {
            bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
          }
          const contentBase64 = btoa(bin);
          const mime = file.type || "application/octet-stream";
          const modality = mime.startsWith("image/") ? "IMAGE" : mime.startsWith("audio/") ? "AUDIO_TRANSCRIPT" : "PDF";
          const res = await api("/api/minerva/multimodal/ingest", {
            method: "POST",
            body: JSON.stringify({
              title: file.name,
              modality,
              mimeType: mime,
              contentBase64,
              captionOrTranscript: `Uploaded to Catalog volume (${file.name})`,
              classification: "INTERNAL",
              jurisdiction: "EU-ALL"
            })
          });
          volumeUploads.unshift({
            title: file.name,
            mimeType: mime,
            byteSize: file.size,
            id: res.artifact?.id || ""
          });
        } catch (err) {
          toast(`Failed to upload ${file.name}: ${err.message}`, true);
        }
      }
      volumeUploading = false;
      toast(`Uploaded ${files.length} file${files.length === 1 ? "" : "s"} to Catalog volume.`);
      paint();
    };

    const volDrop = host.querySelector("#v2-vol-drop");
    const volInput = host.querySelector("#v2-vol-file");
    volDrop?.addEventListener("click", () => volInput?.click());
    volDrop?.addEventListener("dragover", (e) => {
      e.preventDefault();
      volDrop.classList.add("drag-over");
    });
    volDrop?.addEventListener("dragleave", () => volDrop.classList.remove("drag-over"));
    volDrop?.addEventListener("drop", (e) => {
      e.preventDefault();
      volDrop.classList.remove("drag-over");
      void uploadVolumeFiles(e.dataTransfer?.files);
    });
    volInput?.addEventListener("change", () => void uploadVolumeFiles(volInput.files));

    host.querySelector("#v2-csv-file")?.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const text = await file.text();
      csvPreview = parseCsvPreview(file.name, text);
      paint();
    });

    host.querySelector("#v2-csv-commit")?.addEventListener("click", async () => {
      if (!csvPreview) return;
      const existing = replaceDatasetId ? (v2.datasets || []).find((d) => d.id === replaceDatasetId) : null;
      const name = existing ? existing.name : host.querySelector("#v2-csv-name")?.value.trim() || csvPreview.name;
      const pk = (host.querySelector("#v2-csv-pk")?.value || "").split(",").map((s) => s.trim()).filter(Boolean);
      try {
        const res = await api("/api/forge/datasets/ingest", {
          method: "POST",
          body: JSON.stringify({
            ...(existing ? { datasetId: existing.id } : {}),
            name,
            connectorType: "CSV_UPLOAD",
            classification: "INTERNAL",
            jurisdiction: "EU-ALL",
            csvText: csvPreview.csvText,
            ...(pk.length ? { primaryKeyColumns: pk } : {})
          })
        });
        await loadCoreWorkspace();
        v2.selectedDatasetId = res.dataset?.id || existing?.id || v2.datasets[0]?.id;
        toast(`${existing ? "Replaced" : "Created"} table '${name}' (${csvPreview.totalRows} rows).`);
        v2.subRoute.data = "catalog";
        void navigate("data");
      } catch (err) {
        toast(err.message, true);
      }
    });

    const drvSearchEl = host.querySelector("#v2-drv-search");
    drvSearchEl?.addEventListener("input", () => {
      driverSearch = drvSearchEl.value.trim().toLowerCase();
      const pos = drvSearchEl.selectionStart;
      paint();
      const next = host.querySelector("#v2-drv-search");
      if (next) {
        next.focus();
        next.setSelectionRange(pos, pos);
      }
    });

    host.querySelectorAll("[data-pick-drv]").forEach((b) => {
      b.addEventListener("click", () => {
        selectedDriver = b.dataset.pickDrv;
        connTestResult = null;
        paint();
      });
    });
    host.querySelector("#v2-conn-wm")?.addEventListener("change", (e) => {
      connWriteMode = e.target.value;
      paint();
    });

    const buildConnPayload = () => {
      const cfg = {};
      host.querySelectorAll("[data-conn-f]").forEach((inp) => {
        const v = inp.value.trim();
        if (v) cfg[inp.dataset.connF] = inp.dataset.connF === "port" ? Number(v) : v;
      });
      return connectorRequest(
        {
          connName: host.querySelector("#v2-conn-name")?.value || `${selectedDriver} Source`,
          connDriver: selectedDriver,
          connDatasetId: host.querySelector("#v2-conn-ds")?.value || `ds-${selectedDriver.toLowerCase()}`,
          connIntervalSec: Number(host.querySelector("#v2-conn-int")?.value || 0),
          connWriteMode,
          connMergeKey: host.querySelector("#v2-conn-mk")?.value || "id"
        },
        cfg,
        ""
      );
    };

    host.querySelector("#v2-conn-test")?.addEventListener("click", async () => {
      try {
        const res = await api("/api/forge/connectors/test", { method: "POST", body: JSON.stringify(buildConnPayload()) });
        connTestResult = JSON.stringify(res, null, 2);
        toast("Connection test succeeded.");
        paint();
      } catch (err) {
        connTestResult = `Connection check failed: ${err.message}`;
        toast(err.message, true);
        paint();
      }
    });

    host.querySelector("#v2-conn-save")?.addEventListener("click", async () => {
      try {
        await api("/api/forge/connectors", { method: "POST", body: JSON.stringify(buildConnPayload()) });
        v2.connectorsPayload = await api("/api/forge/connectors");
        toast("Connection saved.");
        mode = "existing";
        paint();
      } catch (err) {
        toast(err.message, true);
      }
    });

    host.querySelectorAll("[data-view-conn]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const c = connectors.find((x) => x.id === btn.dataset.viewConn);
        if (!c) return;
        const targetDsId = c.datasetId || c.targetDatasetId || "";
        const targetDs = (v2.datasets || []).find((d) => d.id === targetDsId);
        openDrawer({
          eyebrow: `Data Connection · ${c.driver}`,
          title: c.name,
          html: `
            <div class="v2-card v2-card-subtle" style="margin-bottom:12px">
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:12.5px">
                <div><span class="v2-desc">Connection ID:</span> <code>${esc(c.id)}</code></div>
                <div><span class="v2-desc">Driver:</span> <code>${esc(c.driver)}</code></div>
                <div><span class="v2-desc">Target Dataset:</span> <code>${esc(targetDsId || "—")}</code></div>
                <div><span class="v2-desc">Rows Landed:</span> <strong>${targetDs ? Number(targetDs.rowCount || 0).toLocaleString() : "—"}</strong></div>
                <div><span class="v2-desc">Sync Cadence:</span> ${c.pollIntervalSec ? `Every ${c.pollIntervalSec}s` : "Manual"}</div>
                <div><span class="v2-desc">Write Mode:</span> <code>${esc(c.writeMode || "UPSERT_MERGE")}</code></div>
                <div><span class="v2-desc">Last Status:</span> <span class="v2-pill ${c.lastStatus === "ERROR" ? "v2-pill-red" : "v2-pill-green"}">${esc(c.lastStatus || c.status || "READY")}</span></div>
                <div><span class="v2-desc">Last Synced:</span> ${c.lastSyncedAt ? esc(new Date(c.lastSyncedAt).toLocaleString()) : "Never"}</div>
              </div>
              ${c.lastError ? `<div class="v2-banner v2-banner-danger" style="margin-top:10px"><strong>Last Error:</strong> ${esc(c.lastError)}</div>` : ""}
            </div>
            <div class="v2-eyebrow" style="margin-bottom:6px">Sanitized Configuration</div>
            <pre class="v2-nb-pre" style="padding:10px;background:var(--bg-subtle);border:1px solid var(--border);border-radius:6px">${esc(JSON.stringify(c.config || c, null, 2))}</pre>
            <div class="v2-row" style="margin-top:12px">
              ${targetDsId ? `<button type="button" class="v2-btn v2-btn-sm" id="v2-dr-conn-cat">Open Target Table in Catalog →</button>` : ""}
              <button type="button" class="v2-btn v2-btn-primary v2-btn-sm" id="v2-dr-conn-sync" ${connRestricted ? "disabled" : ""}>Sync Now</button>
            </div>
          `,
          onMount: (body) => {
            body.querySelector("#v2-dr-conn-cat")?.addEventListener("click", () => {
              closeDrawer();
              v2.selectedDatasetId = targetDsId;
              v2.subRoute.data = "catalog";
              void renderData(host.closest(".v2-canvas") || document.getElementById("v2-canvas"), navigate);
            });
            body.querySelector("#v2-dr-conn-sync")?.addEventListener("click", async () => {
              try {
                await api(`/api/forge/connectors/${encodeURIComponent(c.id)}/sync`, { method: "POST", body: "{}" });
                await loadCoreWorkspace();
                toast(`Synced '${c.name}'.`);
                closeDrawer();
              } catch (err) {
                toast(err.message, true);
              }
            });
          }
        });
      });
    });

    host.querySelectorAll("[data-edit-conn]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const c = connectors.find((x) => x.id === btn.dataset.editConn);
        if (!c) return;
        openDrawer({
          eyebrow: `Edit Connection · ${c.driver}`,
          title: c.name,
          html: `
            <form id="v2-edit-conn-form" style="display:flex;flex-direction:column;gap:10px">
              <label class="v2-field">Connection Name<input name="name" required value="${esc(c.name)}" /></label>
              <label class="v2-field">Target Dataset ID<input name="datasetId" required value="${esc(c.datasetId || c.targetDatasetId || "")}" /></label>
              <label class="v2-field">Poll Interval (seconds, 0 = Manual)<input name="pollIntervalSec" type="number" min="0" value="${Number(c.pollIntervalSec || 0)}" /></label>
              <label class="v2-field">Write Mode
                <select name="writeMode">
                  ${opt("UPSERT_MERGE", "Upsert / Merge", (c.writeMode || "UPSERT_MERGE") === "UPSERT_MERGE")}
                  ${opt("APPEND_LOG", "Append Only", c.writeMode === "APPEND_LOG")}
                  ${opt("REPLACE_SNAPSHOT", "Replace Snapshot", c.writeMode === "REPLACE_SNAPSHOT")}
                </select>
              </label>
              <label class="v2-field">Config JSON (secrets remain masked unless replaced)<textarea name="configJson" rows="7" style="font-family:monospace;font-size:12px">${esc(JSON.stringify(c.config || {}, null, 2))}</textarea></label>
              <div class="v2-row">
                <button type="submit" class="v2-btn v2-btn-primary">Save Changes</button>
                <button type="button" class="v2-btn" id="v2-edit-conn-cancel">Cancel</button>
              </div>
            </form>
          `,
          onMount: (body) => {
            body.querySelector("#v2-edit-conn-cancel")?.addEventListener("click", () => closeDrawer());
            body.querySelector("#v2-edit-conn-form")?.addEventListener("submit", async (e) => {
              e.preventDefault();
              try {
                const fd = new FormData(e.target);
                const parsedCfg = JSON.parse(String(fd.get("configJson") || "{}"));
                const payload = connectorRequest(
                  {
                    id: c.id,
                    connName: String(fd.get("name") || c.name),
                    connDriver: c.driver,
                    connDatasetId: String(fd.get("datasetId") || c.datasetId),
                    connIntervalSec: Number(fd.get("pollIntervalSec") || 0),
                    connWriteMode: String(fd.get("writeMode") || "UPSERT_MERGE"),
                    connMergeKey: c.mergeKey || "id"
                  },
                  parsedCfg,
                  catalog.find((x) => x.driver === c.driver)
                );
                await api("/api/forge/connectors", { method: "POST", body: JSON.stringify({ ...payload, id: c.id }) });
                v2.connectorsPayload = await api("/api/forge/connectors");
                closeDrawer();
                toast(`Updated connection '${payload.name || c.name}'.`);
                void mountAddDataWizard(host, navigate);
              } catch (err) {
                toast(err.message || "Could not update connection", true);
              }
            });
          }
        });
      });
    });

    host.querySelectorAll("[data-sync-conn]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await api(`/api/forge/connectors/${encodeURIComponent(btn.dataset.syncConn)}/sync`, { method: "POST", body: "{}" });
          await loadCoreWorkspace();
          toast("Connector sync completed.");
        } catch (err) {
          toast(err.message, true);
        }
      });
    });
  }

  paint();
}

/* --- 4C. Governed Write-Back --- */
async function mountWriteBack(host) {
  const res = await api("/api/forge/bi-analytics/writeback").catch(() => ({ records: [] }));
  const restricted = demoRestrictionReason("writeback");
  const isManager = Boolean(v2.bootstrap?.activePersona?.canManageOntology);

  host.innerHTML = `<section class="v2-card">
    <div style="margin-top:${restricted ? "12px" : "0"}">
      <h2 class="v2-h2">Planning &amp; Overrides (${(res.records || []).length})</h2>
      <p class="v2-desc">Editable tables for budgets, quarterly targets, and manual overrides. Submitted changes require approval, keep full version/audit history, and materialize directly into catalog tables for dashboards and SQL.</p>
    </div>
    <form id="v2-wb-form" class="v2-form-grid" style="margin-top:12px">
      <label class="v2-field">Planning table<input name="tableName" required value="fy26_regional_targets" ${restricted ? "disabled" : ""} /></label>
      <label class="v2-field">Entity / Region<input name="entityKey" required placeholder="e.g. DACH" ${restricted ? "disabled" : ""} /></label>
      <label class="v2-field">Period<input name="periodKey" placeholder="2026-Q3" ${restricted ? "disabled" : ""} /></label>
      <label class="v2-field">New value<input name="targetValue" type="number" step="any" placeholder="450000" ${restricted ? "disabled" : ""} /></label>
      <label class="v2-field" style="grid-column:1 / -1">Rationale<input name="commentary" placeholder="Reason for adjustment" ${restricted ? "disabled" : ""} /></label>
      <div><button type="submit" class="v2-btn v2-btn-primary" ${restricted ? "disabled" : ""}>Submit for Approval</button></div>
    </form>

    <div class="table-wrap" style="margin-top:14px"><table>
      <thead><tr><th>Table</th><th>Entity</th><th>Period</th><th>Value</th><th>Status</th><th>Ver</th><th>Author</th><th>Action</th></tr></thead>
      <tbody>${
        (res.records || []).length
          ? res.records
              .map(
                (r) => `<tr>
                  <td><code>${esc(r.tableName)}</code></td>
                  <td><strong>${esc(r.entityKey)}</strong></td>
                  <td>${esc(r.periodKey || "—")}</td>
                  <td>${esc(formatMetricValue(r.targetValue))}</td>
                  <td><span class="v2-pill ${r.status === "APPROVED" ? "v2-pill-green" : "v2-pill-amber"}">${esc(r.status)}</span></td>
                  <td>v${r.version}</td>
                  <td>${esc(r.submittedBy)}</td>
                  <td>${r.status !== "APPROVED" && isManager && !restricted ? `<button type="button" class="v2-btn v2-btn-sm" data-wb-app="${esc(r.id)}">Approve</button>` : "—"}</td>
                </tr>`
              )
              .join("")
          : `<tr><td colspan="8" class="v2-desc">No planning or override entries recorded yet.</td></tr>`
      }</tbody>
    </table></div>
  </section>`;

  host.querySelector("#v2-wb-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target.elements;
    try {
      await api("/api/forge/bi-analytics/writeback", {
        method: "POST",
        body: JSON.stringify({
          tableName: f.tableName.value.trim(),
          entityKey: f.entityKey.value.trim(),
          periodKey: f.periodKey.value.trim(),
          targetValue: f.targetValue.value === "" ? null : Number(f.targetValue.value),
          commentary: f.commentary.value.trim()
        })
      });
      toast("Planning entry submitted for approval.");
      void mountWriteBack(host);
    } catch (err) {
      toast(err.message, true);
    }
  });

  host.querySelectorAll("[data-wb-app]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        await api(`/api/forge/bi-analytics/writeback/${encodeURIComponent(btn.dataset.wbApp)}/approve`, {
          method: "POST",
          body: JSON.stringify({ decision: "APPROVED" })
        });
        toast("Planning entry approved and materialized.");
        void mountWriteBack(host);
      } catch (err) {
        toast(err.message, true);
      }
    });
  });
}

/* --- 4D. Keys, Joins & Row-Level Security --- */
async function mountPolicyAndJoins(host) {
  const [relRes, govRes] = await Promise.all([
    api("/api/forge/semantic/relationships").catch(() => ({ relationships: [] })),
    api("/api/forge/bi-governance/overview").catch(() => ({ rlsPolicies: [] }))
  ]);
  const rels = relRes.relationships || [];
  const rls = govRes.rlsPolicies || [];

  host.innerHTML = `<div class="v2-grid-2">
    <section class="v2-card">
      <h3 class="v2-h2">Semantic Relationships (${rels.length})</h3>
      <p class="v2-desc">Governed table joins reusable across Measures and Reports (moved out of Measure form header).</p>
      <div class="table-wrap" style="margin-top:10px"><table>
        <thead><tr><th>Name</th><th>Join</th><th>Cardinality</th></tr></thead>
        <tbody>${
          rels.length
            ? rels.map((r) => `<tr><td><strong>${esc(r.name)}</strong></td><td><code>${esc(r.join?.sourceField)} → ${esc(r.join?.alias)}.${esc(r.join?.targetField)}</code></td><td>${esc(r.join?.cardinality || "MANY_TO_ONE")}</td></tr>`).join("")
            : `<tr><td colspan="3" class="v2-desc">Default joins active on certified measures.</td></tr>`
        }</tbody>
      </table></div>
    </section>

    <section class="v2-card">
      <h3 class="v2-h2">Row-Level Security Policies (${rls.length})</h3>
      <p class="v2-desc">Active role: <strong>${esc(v2.bootstrap?.activePersona?.name || v2.personaId)}</strong> · Effective clearance: <code>${esc(v2.bootstrap?.activePersona?.maxClassification || "INTERNAL")}</code></p>
      <div class="table-wrap" style="margin-top:10px"><table>
        <thead><tr><th>Dataset</th><th>Role</th><th>Filter Rule</th></tr></thead>
        <tbody>${
          rls.length
            ? rls.map((p) => `<tr><td><code>${esc(p.datasetId)}</code></td><td>${esc(p.personaId)}</td><td><code>${esc(p.columnName)} = ${esc(p.allowedValues?.join(",") || "*")}</code></td></tr>`).join("")
            : `<tr><td colspan="3" class="v2-desc">Jurisdiction &amp; classification ABAC active across datasets.</td></tr>`
        }</tbody>
      </table></div>
    </section>
  </div>`;
}

/* ============================================================================
 * 5. AUTOMATE — Jobs & Reloads (Live Dispatcher Health!) · Workflows · Transforms
 * ========================================================================== */
export async function renderAutomate(canvas, navigate) {
  unmountFlowStudio();
  const sub = v2.subRoute.automate || "jobs";

  if (sub === "jobs") {
    await mountJobsAndPipelines(canvas, navigate, {
      onOpenWorkflows: () => {
        v2.subRoute.automate = "workflows";
        void renderAutomate(canvas, navigate);
      },
      onOpenTransforms: () => {
        v2.subRoute.automate = "transforms";
        void renderAutomate(canvas, navigate);
      }
    });
    return;
  }

  const isFullBleed = sub === "workflows";
  canvas.innerHTML = `<div class="${isFullBleed ? "v2-flow-fullbleed" : "v2-container"}">
    <div class="v2-subnav" ${isFullBleed ? 'style="padding:8px 18px 0;margin:0;background:#ffffff;border-bottom:1px solid #e2e8f0"' : ""}>
      <button type="button" class="v2-subtab" data-auto-sub="jobs">← Jobs &amp; Pipelines</button>
      <button type="button" class="v2-subtab ${sub === "workflows" ? "active" : ""}" data-auto-sub="workflows">Flow Studio</button>
      <button type="button" class="v2-subtab ${sub === "transforms" ? "active" : ""}" data-auto-sub="transforms">SQL Transforms</button>
    </div>
    <div id="v2-auto-body"></div>
  </div>`;

  canvas.querySelectorAll("[data-auto-sub]").forEach((btn) => {
    btn.addEventListener("click", () => {
      v2.subRoute.automate = btn.dataset.autoSub;
      void renderAutomate(canvas, navigate);
    });
  });

  const body = canvas.querySelector("#v2-auto-body");
  if (sub === "workflows") await mountCleanWorkflows(body);
  else await mountCleanTransforms(body);
}

async function mountCleanJobs(host) {
  const data = await api("/api/forge/jobs").catch(() => ({ scheduled: false, jobs: [], runs: [], targets: { datasets: [] } }));
  const jobs = data.jobs || [];
  const runs = data.runs || [];
  const datasets = data.targets?.datasets || v2.datasets || [];
  const notebooks = data.targets?.notebooks || [];
  const restricted = demoRestrictionReason("job_run");

  let showCreate = false;
  let scheduleMode = "MANUAL"; // MANUAL | DAILY | CRON
  let steps = [
    { name: "Refresh Summary View", kind: "SQL_MATERIALIZE", sql: `SELECT * FROM ${(datasets[0]?.id || "raw_sales").replace(/[^a-zA-Z0-9_]/g, "_")}`, outputDatasetId: "ds-curated-refresh", datasetId: datasets[0]?.id || "", retries: 0 }
  ];

  function paint() {
    host.innerHTML = `

      <!-- Honest Dispatcher Health Banner -->
      <div class="v2-banner ${data.scheduled ? "v2-banner-brand" : ""}" style="margin-top:${restricted ? "10px" : "0"}">
        <div>
          <strong>Cron Dispatcher Status:</strong>
          ${
            data.scheduled
              ? "Active · Background worker checks due cron jobs every 15 seconds."
              : "Manual Mode · Automatic background cron scheduling is disabled in this session (start with VERIDIAN_ENABLE_SCHEDULER=true for unattended runs)."
          }
        </div>
        <button type="button" class="v2-btn v2-btn-primary v2-btn-sm" id="v2-job-toggle-create" ${restricted ? "disabled" : ""}>
          ${showCreate ? "Close Builder" : "+ New Scheduled Job"}
        </button>
      </div>

      ${
        showCreate
          ? `<section class="v2-card" style="margin-top:12px">
              <div class="v2-eyebrow">Scheduled Pipeline Builder</div>
              <h3 class="v2-h2" style="margin-bottom:4px">Create Scheduled Pipeline Job</h3>
              <p class="v2-desc" style="margin-bottom:10px">Run SQL table refreshes, connector syncs, and data health checks sequentially on a schedule (Step 2 runs automatically after Step 1 finishes).</p>
              <form id="v2-job-form" style="display:flex;flex-direction:column;gap:12px">
                <div class="v2-form-grid">
                  <label class="v2-field">Job name<input id="v2-j-name" required value="Refresh Curated Dataset" /></label>
                  <label class="v2-field">Trigger schedule
                    <select id="v2-j-sched">
                      ${opt("MANUAL", "Manual (on demand)", scheduleMode === "MANUAL")}
                      ${opt("DAILY", "Weekdays at 06:00 UTC", scheduleMode === "DAILY")}
                      ${opt("CRON", "Custom UTC Cron…", scheduleMode === "CRON")}
                    </select>
                  </label>
                  ${
                    scheduleMode === "CRON"
                      ? `<label class="v2-field">UTC Cron (5-field)<input id="v2-j-cron" value="*/15 * * * *" /></label>`
                      : ""
                  }
                </div>

                <div style="display:flex;flex-direction:column;gap:8px">
                  ${steps
                    .map(
                      (st, idx) => `<div class="v2-card v2-card-subtle">
                        <div class="v2-between" style="margin-bottom:8px">
                          <strong>Step ${idx + 1}${idx > 0 ? ` (runs after Step ${idx})` : ""}</strong>
                          ${idx > 0 ? `<button type="button" class="v2-btn v2-btn-danger v2-btn-sm" data-rm-step="${idx}">Remove</button>` : ""}
                        </div>
                        <div class="v2-form-grid">
                          <label class="v2-field">Step name<input data-st-name="${idx}" value="${esc(st.name)}" /></label>
                          <label class="v2-field">Action
                            <select data-st-kind="${idx}">
                              ${opt("SQL_MATERIALIZE", "Materialize SQL Query", st.kind === "SQL_MATERIALIZE")}
                              ${opt("NOTEBOOK_RUN", "Run Jupyter Notebook (All Cells)", st.kind === "NOTEBOOK_RUN")}
                              ${opt("SLA_CHECK", "Verify Dataset Health SLA", st.kind === "SLA_CHECK")}
                            </select>
                          </label>
                          <label class="v2-field">Retries<input type="number" min="0" max="3" data-st-ret="${idx}" value="${st.retries || 0}" /></label>
                        </div>
                        ${
                          st.kind === "SQL_MATERIALIZE"
                            ? `<label class="v2-field" style="margin-top:8px">SQL Query<input data-st-sql="${idx}" value="${esc(st.sql)}" /></label>`
                            : st.kind === "NOTEBOOK_RUN"
                            ? `<label class="v2-field" style="margin-top:8px">Jupyter Notebook<select data-st-nb="${idx}">${notebooks.map((n) => opt(n.id, n.name, n.id === st.notebookId)).join("")}</select></label>`
                            : `<label class="v2-field" style="margin-top:8px">Dataset<select data-st-ds="${idx}">${datasets.map((d) => opt(d.id, d.name, d.id === st.datasetId)).join("")}</select></label>`
                        }
                      </div>`
                    )
                    .join("")}
                </div>

                <div class="v2-row">
                  <button type="button" class="v2-btn v2-btn-sm" id="v2-j-add-step">+ Add Dependent Step</button>
                  <button type="submit" class="v2-btn v2-btn-primary">Save Job</button>
                </div>
              </form>
            </section>`
          : ""
      }

      <!-- Lead with Active Jobs & Run History! -->
      <section class="v2-card" style="margin-top:12px">
        <h3 class="v2-h2" style="margin-bottom:10px">Configured Scheduled Jobs (${jobs.length})</h3>
        <div class="table-wrap"><table>
          <thead><tr><th>Job</th><th>Steps</th><th>Schedule</th><th>Next Run</th><th>Last Status &amp; Error</th><th>Actions</th></tr></thead>
          <tbody>${
            jobs.length
              ? jobs
                  .map((j) => {
                    const latestRun = runs.find((r) => r.jobId === j.id);
                    const failedTask = latestRun?.taskResults?.find((tr) => tr.status === "FAILED" || tr.error);
                    const errSnippet = failedTask
                      ? `Failed at "${failedTask.name}": ${failedTask.error || failedTask.summary || "Error"}`
                      : latestRun?.errorMessage || "";
                    return `<tr>
                      <td><strong>${esc(j.name)}</strong></td>
                      <td>${(j.tasks || []).map((t) => esc(t.name)).join(" → ")}</td>
                      <td><code>${esc(j.scheduleCron || "Manual")}</code></td>
                      <td>${j.nextRunAt && data.scheduled ? esc(new Date(j.nextRunAt).toLocaleString()) : j.scheduleCron && !data.scheduled ? "Paused (scheduler off)" : "—"}</td>
                      <td>
                        <span class="v2-pill ${j.lastStatus === "SUCCESS" ? "v2-pill-green" : j.lastStatus === "ERROR" || j.lastStatus === "FAILED" ? "v2-pill-red" : ""}">${esc(j.lastStatus || "IDLE")}</span>
                        ${errSnippet ? `<div style="font-size:11px;color:#b91c1c;margin-top:3px;max-width:260px">${esc(errSnippet)}</div>` : ""}
                      </td>
                      <td class="v2-row" style="gap:4px">
                        <button type="button" class="v2-btn v2-btn-sm" data-debug-job="${esc(j.id)}">Debug / Logs</button>
                        <button type="button" class="v2-btn v2-btn-primary v2-btn-sm" data-run-job="${esc(j.id)}" ${restricted ? "disabled" : ""}>Run Now</button>
                        <button type="button" class="v2-btn v2-btn-sm" data-tog-job="${esc(j.id)}" ${restricted ? "disabled" : ""}>${j.enabled ? "Pause" : "Resume"}</button>
                      </td>
                    </tr>`;
                  })
                  .join("")
              : `<tr><td colspan="6" class="v2-desc">No scheduled jobs created yet. Click <strong>+ New Scheduled Job</strong> to automate dataset refreshes and SLA checks.</td></tr>`
          }</tbody>
        </table></div>
      </section>

      <section class="v2-card" style="margin-top:12px">
        <h3 class="v2-h2" style="margin-bottom:10px">Run History &amp; Failure Diagnostics (${runs.length})</h3>
        <div class="table-wrap"><table>
          <thead><tr><th>Job</th><th>Trigger</th><th>Status</th><th>Duration</th><th>What Happened / Error Message</th><th>Started</th><th></th></tr></thead>
          <tbody>${
            runs.length
              ? runs
                  .slice(0, 20)
                  .map((r) => {
                    const failedTask = (r.taskResults || []).find((tr) => tr.status === "FAILED" || tr.error);
                    const detailHtml = failedTask
                      ? `<span style="color:#b91c1c;font-weight:600">✗ ${esc(failedTask.name)}:</span> <span style="color:#b91c1c">${esc(failedTask.error || r.errorMessage || "Task failed")}</span>`
                      : r.errorMessage
                      ? `<span style="color:#b91c1c">${esc(r.errorMessage)}</span>`
                      : (r.taskResults || []).map((tr) => `${esc(tr.name)}: ${esc(tr.summary || tr.status)}`).join(" · ");
                    return `<tr>
                      <td><strong>${esc(r.jobName)}</strong></td>
                      <td><span class="v2-pill ${r.triggerSource === "SCHEDULED_CRON" ? "v2-pill-green" : "v2-pill-blue"}">${esc(r.triggerSource)}</span></td>
                      <td><span class="v2-pill ${r.status === "SUCCESS" ? "v2-pill-green" : r.status === "ERROR" || r.status === "FAILED" ? "v2-pill-red" : "v2-pill-amber"}">${esc(r.status)}</span></td>
                      <td>${r.durationMs}ms</td>
                      <td style="font-size:12px;max-width:340px">${detailHtml}</td>
                      <td>${esc(new Date(r.startedAt).toLocaleString())}</td>
                      <td><button type="button" class="v2-btn v2-btn-sm" data-debug-run="${esc(r.id)}">Inspect</button></td>
                    </tr>`;
                  })
                  .join("")
              : `<tr><td colspan="7" class="v2-desc">No executions recorded yet.</td></tr>`
          }</tbody>
        </table></div>
      </section>
    `;

    const openRunDebugDrawer = (run, job) => {
      if (!run && !job) return;
      const tasks = run?.taskResults || [];
      openDrawer({
        eyebrow: run ? `Run ${run.id} · ${run.triggerSource}` : `Job ${job.id}`,
        title: run ? `${run.jobName} — ${run.status}` : `${job.name} — Diagnostics`,
        html: `
          ${
            run
              ? `
                ${run.errorMessage ? `<div class="v2-banner v2-banner-danger" style="margin-bottom:10px"><strong>Failure Message:</strong> ${esc(run.errorMessage)}</div>` : ""}
                <div class="v2-card v2-card-subtle" style="margin-bottom:12px">
                  <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:12.5px">
                    <div><span class="v2-desc">Status:</span> <span class="v2-pill ${run.status === "SUCCESS" ? "v2-pill-green" : "v2-pill-red"}">${esc(run.status)}</span></div>
                    <div><span class="v2-desc">Duration:</span> <strong>${run.durationMs} ms</strong></div>
                    <div><span class="v2-desc">Triggered By:</span> ${esc(run.triggeredBy || "Scheduler")}</div>
                    <div><span class="v2-desc">Started:</span> ${esc(new Date(run.startedAt).toLocaleString())}</div>
                  </div>
                </div>
                <div class="v2-eyebrow" style="margin-bottom:6px">Per-Step Execution Trace (${tasks.length})</div>
                <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:12px">
                  ${tasks
                    .map(
                      (tr, idx) => `<div class="v2-card v2-card-subtle" style="border-left:3px solid ${tr.status === "SUCCESS" ? "#047857" : "#b91c1c"}">
                        <div class="v2-between" style="margin-bottom:4px">
                          <strong>Step ${idx + 1}: ${esc(tr.name)} <span class="v2-desc">(${esc(tr.kind)})</span></strong>
                          <span class="v2-pill ${tr.status === "SUCCESS" ? "v2-pill-green" : "v2-pill-red"}">${esc(tr.status)} · ${tr.durationMs}ms</span>
                        </div>
                        <div class="v2-desc" style="font-size:12px">Attempts: ${tr.attempts || 1} · ${esc(tr.summary || "")}</div>
                        ${tr.error ? `<div style="margin-top:6px;padding:6px 8px;background:#fef2f2;border:1px solid #fecaca;border-radius:6px;color:#b91c1c;font-family:monospace;font-size:11.5px;white-space:pre-wrap">${esc(tr.error)}</div>` : ""}
                      </div>`
                    )
                    .join("")}
                </div>
                <div class="v2-between" style="margin-bottom:6px">
                  <span class="v2-eyebrow" style="margin:0">Raw Run JSON</span>
                  <button type="button" class="v2-btn v2-btn-sm" id="v2-copy-run-json">Copy Debug JSON</button>
                </div>
                <pre class="v2-nb-pre" style="padding:10px;background:var(--bg-subtle);border:1px solid var(--border);border-radius:6px;max-height:220px">${esc(JSON.stringify(run, null, 2))}</pre>
              `
              : `<p class="v2-desc">No runs recorded for <strong>${esc(job.name)}</strong> yet. Click <strong>Run Now</strong> to execute and inspect its trace.</p>`
          }
        `,
        onMount: (body) => {
          body.querySelector("#v2-copy-run-json")?.addEventListener("click", async () => {
            try {
              await navigator.clipboard.writeText(JSON.stringify(run, null, 2));
              toast("Copied run debug JSON.");
            } catch {}
          });
        }
      });
    };

    host.querySelectorAll("[data-debug-job]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const job = jobs.find((j) => j.id === btn.dataset.debugJob);
        const latestRun = runs.find((r) => r.jobId === btn.dataset.debugJob) || null;
        openRunDebugDrawer(latestRun, job);
      });
    });
    host.querySelectorAll("[data-debug-run]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const run = runs.find((r) => r.id === btn.dataset.debugRun);
        openRunDebugDrawer(run, null);
      });
    });

    host.querySelector("#v2-job-toggle-create")?.addEventListener("click", () => {
      showCreate = !showCreate;
      paint();
    });
    host.querySelector("#v2-j-sched")?.addEventListener("change", (e) => {
      scheduleMode = e.target.value;
      paint();
    });
    host.querySelector("#v2-j-add-step")?.addEventListener("click", () => {
      steps.push({ name: "Verify SLA Health", kind: "SLA_CHECK", datasetId: datasets[0]?.id || "ds-curated-refresh", sql: "", retries: 0 });
      paint();
    });
    host.querySelectorAll("[data-rm-step]").forEach((b) => {
      b.addEventListener("click", () => {
        steps.splice(Number(b.dataset.rmStep), 1);
        paint();
      });
    });
    host.querySelectorAll("[data-st-kind]").forEach((sel) => {
      sel.addEventListener("change", () => {
        steps[Number(sel.dataset.stKind)].kind = sel.value;
        paint();
      });
    });

    host.querySelector("#v2-job-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      steps.forEach((st, i) => {
        st.name = host.querySelector(`[data-st-name="${i}"]`)?.value || st.name;
        st.retries = Number(host.querySelector(`[data-st-ret="${i}"]`)?.value || 0);
        if (st.kind === "SQL_MATERIALIZE") st.sql = host.querySelector(`[data-st-sql="${i}"]`)?.value || st.sql;
        else if (st.kind === "NOTEBOOK_RUN") st.notebookId = host.querySelector(`[data-st-nb="${i}"]`)?.value || st.notebookId || notebooks[0]?.id;
        else st.datasetId = host.querySelector(`[data-st-ds="${i}"]`)?.value || st.datasetId;
      });
      const cron =
        scheduleMode === "DAILY" ? "0 6 * * 1-5" : scheduleMode === "CRON" ? host.querySelector("#v2-j-cron")?.value.trim() || "" : "";
      const tasks = steps.map((st, idx) => ({
        id: `step-${idx + 1}`,
        name: st.name,
        kind: st.kind,
        // Dependencies automatically wired ONLY from Step 2 onward!
        dependsOn: idx > 0 ? [`step-${idx}`] : [],
        retries: st.retries,
        onError: "FAIL_FAST",
        ...(st.kind === "SQL_MATERIALIZE"
          ? { sql: st.sql, outputDatasetId: `ds-job-${Date.now().toString().slice(-5)}`, outputDatasetName: st.name }
          : st.kind === "NOTEBOOK_RUN"
          ? { notebookId: st.notebookId }
          : { datasetId: st.datasetId })
      }));
      try {
        await api("/api/forge/jobs", {
          method: "POST",
          body: JSON.stringify({
            name: host.querySelector("#v2-j-name").value.trim(),
            description: "",
            enabled: Boolean(cron),
            scheduleCron: cron,
            tasks
          })
        });
        toast("Reload job saved.");
        void mountCleanJobs(host);
      } catch (err) {
        toast(err.message, true);
      }
    });

    host.querySelectorAll("[data-run-job]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        btn.disabled = true;
        try {
          const res = await api(`/api/forge/jobs/${encodeURIComponent(btn.dataset.runJob)}/run`, { method: "POST", body: "{}" });
          toast(`Job finished: ${res.run.status} (${res.run.durationMs}ms).`);
          void mountCleanJobs(host);
        } catch (err) {
          btn.disabled = false;
          toast(err.message, true);
        }
      });
    });

    host.querySelectorAll("[data-tog-job]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await api(`/api/forge/jobs/${encodeURIComponent(btn.dataset.togJob)}/toggle`, { method: "POST", body: "{}" });
          void mountCleanJobs(host);
        } catch (err) {
          toast(err.message, true);
        }
      });
    });
  }

  paint();
}

let flowStudio;

export function unmountFlowStudio() {
  flowStudio?.unmount();
  flowStudio = undefined;
}

function demoWorkflowStore(workflows) {
  const storageKey = "veridian.v2.flows." + v2.personaId + "." + (v2.demoData ? "sample" : "shared");
  const drafts = JSON.parse(sessionStorage.getItem(storageKey) || "[]");
  const saved = new Map([...workflows, ...drafts].map(flow => [flow.id, flow]));
  return {
    workflows: [...saved.values()],
    async api(path, options) {
      if (path === "/api/forge/flows" && options.method === "POST") {
        const workflow = JSON.parse(options.body);
        const next = [workflow, ...drafts.filter(flow => flow.id !== workflow.id)];
        sessionStorage.setItem(storageKey, JSON.stringify(next));
        drafts.splice(0, drafts.length, ...next);
        return { workflow };
      }
      if (options.method === "DELETE" && path.startsWith("/api/forge/flows/")) {
        const id = path.slice("/api/forge/flows/".length);
        const next = drafts.filter(flow => flow.id !== id);
        if (next.length === drafts.length || workflows.some(flow => flow.id === id)) {
          throw new Error("Sample workflows are read-only. Use New to create your own.");
        }
        sessionStorage.setItem(storageKey, JSON.stringify(next));
        drafts.splice(0, drafts.length, ...next);
        return {};
      }
      throw new Error("Workflow execution is unavailable in this workspace.");
    }
  };
}

async function mountCleanWorkflows(host) {
  const startNew = v2.newWorkflow;
  v2.newWorkflow = false;
  host.innerHTML = '<p class="v2-desc">Loading Flow Studio…</p>';
  try {
    const [flows, sources] = await Promise.all([
      api("/api/forge/flows"),
      api("/api/forge/connectors").catch(() => ({ connectors: [] }))
    ]);
    if (!host.isConnected) return;
    const demo = v2.demoData || v2.bootstrap?.sharedDemo;
    const store = demo ? demoWorkflowStore(flows.workflows) : { workflows: flows.workflows, api };
    host.innerHTML = `<div id="v2-flow-studio"></div>`;
    flowStudio = window.VeridianFlowStudio.mountVeridianFlowStudio(host.querySelector("#v2-flow-studio"), {
      ...store,
      startNew,
      executionDisabled: Boolean(demo),
      initialWorkflowId: v2.selectedWorkflowId,
      onSelectWorkflow: id => { v2.selectedWorkflowId = id; },
      showToast: toast,
      datasets: v2.datasets,
      objectTypes: v2.bootstrap?.objectTypes || [],
      actionTypes: v2.bootstrap?.actionTypes || [],
      connectors: sources.connectors || []
    });
  } catch (error) {
    host.innerHTML = `<div class="v2-banner v2-banner-danger">Could not load Flow Studio. ${esc(error.message)}</div>`;
  }
}
async function mountCleanTransforms(host) {
  const res = await api("/api/forge/code-transforms").catch(() => ({ transforms: [] }));
  const transforms = res.transforms || [];
  const restricted = demoRestrictionReason("sql_execute");

  const lakehouseTables = v2.datasets || [];
  host.innerHTML = `
    <section class="v2-card" style="margin-bottom:14px">
      <div class="v2-between" style="margin-bottom:10px;align-items:center">
        <div>
          <h3 class="v2-h2">Lakehouse Tables (${lakehouseTables.length})</h3>
          <p class="v2-desc">Governed tables materialized in the SQLite + DuckDB Lakehouse with schema, row count, and lineage details.</p>
        </div>
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>Table</th><th>Storage / Source</th><th>Rows</th><th>Columns</th><th>Classification</th><th>Last Updated</th><th>Actions</th></tr></thead>
        <tbody>${
          lakehouseTables.length
            ? lakehouseTables
                .map(
                  (d) => `<tr>
                    <td><strong>${esc(d.name)}</strong><div class="v2-desc" style="font-size:11px"><code>${esc(d.id)}</code></div></td>
                    <td><code>${esc(d.connectorType || "TABLE")}</code></td>
                    <td>${Number(d.rowCount || 0).toLocaleString()}</td>
                    <td>${(d.schemaColumns || []).length}</td>
                    <td><span class="v2-pill">${esc(d.classification || "INTERNAL")}</span></td>
                    <td>${d.lastIngestedAt ? esc(new Date(d.lastIngestedAt).toLocaleString()) : "—"}</td>
                    <td><button type="button" class="v2-btn v2-btn-sm" data-lh-details="${esc(d.id)}">View Details</button></td>
                  </tr>`
                )
                .join("")
            : `<tr><td colspan="7" class="v2-desc">No Lakehouse tables materialized yet.</td></tr>`
        }</tbody>
      </table></div>
    </section>

    <section class="v2-card">
    <div style="margin-top:${restricted ? "10px" : "0"}">
      <h3 class="v2-h2">Versioned SQL Transforms (${transforms.length})</h3>
      <p class="v2-desc">Materialize curated tables with automatic column-level lineage (separated from Notebooks).</p>
    </div>
    <div style="display:flex;flex-direction:column;gap:10px;margin-top:12px">
      ${
        transforms.length
          ? transforms
              .map(
                (tr) => `<div class="v2-card v2-card-subtle">
                  <div class="v2-between" style="margin-bottom:6px">
                    <strong>${esc(tr.name)} (v${tr.version}) → <code>${esc(tr.outputDatasetId)}</code></strong>
                    <div class="v2-row">
                      <button type="button" class="v2-btn v2-btn-sm" data-tr-run="${esc(tr.id)}" data-dry="true" ${restricted ? "disabled" : ""}>Dry Run</button>
                      <button type="button" class="v2-btn v2-btn-primary v2-btn-sm" data-tr-run="${esc(tr.id)}" data-dry="false" ${restricted ? "disabled" : ""}>Materialize</button>
                    </div>
                  </div>
                  <pre class="v2-code">${esc(tr.code)}</pre>
                </div>`
              )
              .join("")
          : `<p class="v2-desc">No SQL transforms registered yet.</p>`
      }
    </div>
  </section>`;

  host.querySelectorAll("[data-lh-details]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const dsId = btn.dataset.lhDetails;
      const ds = lakehouseTables.find((d) => d.id === dsId);
      if (!ds) return;
      const preview = await api(`/api/forge/bi-catalog/datasets/${encodeURIComponent(dsId)}/preview?limit=10`).catch(() => null);
      const rows = preview?.rows || [];
      const cols = ds.schemaColumns || preview?.columns || [];
      openDrawer({
        eyebrow: `Lakehouse Table · ${ds.connectorType || "TABLE"}`,
        title: ds.name,
        html: `
          <div class="v2-card v2-card-subtle" style="margin-bottom:12px">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:12.5px">
              <div><span class="v2-desc">Table ID:</span> <code>${esc(ds.id)}</code></div>
              <div><span class="v2-desc">Storage / Source:</span> <code>${esc(ds.connectorType || "TABLE")}</code></div>
              <div><span class="v2-desc">Row Count:</span> <strong>${Number(ds.rowCount || 0).toLocaleString()}</strong></div>
              <div><span class="v2-desc">Columns:</span> <strong>${cols.length}</strong></div>
              <div><span class="v2-desc">Classification:</span> ${esc(ds.classification || "INTERNAL")}</div>
              <div><span class="v2-desc">Jurisdiction:</span> ${esc(ds.jurisdiction || "EU-ALL")}</div>
            </div>
          </div>
          <div class="v2-eyebrow" style="margin-bottom:6px">Columns &amp; Sample Values</div>
          <div class="table-wrap" style="margin-bottom:12px"><table>
            <thead><tr><th>Column</th><th>Inferred Type</th><th>Sample Value</th></tr></thead>
            <tbody>${cols
              .map((c) => {
                const v = rows.find((r) => r?.[c] !== null && r?.[c] !== undefined)?.[c];
                const t = typeof v === "number" ? (Number.isInteger(v) ? "BIGINT" : "DOUBLE") : typeof v === "boolean" ? "BOOLEAN" : "VARCHAR";
                return `<tr><td><strong>${esc(c)}</strong></td><td><code>${t}</code></td><td><code>${esc(v ?? "—")}</code></td></tr>`;
              })
              .join("")}</tbody>
          </table></div>
        `
      });
    });
  });

  host.querySelectorAll("[data-tr-run]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        const dryRun = btn.dataset.dry === "true";
        const out = await api(`/api/forge/code-transforms/${encodeURIComponent(btn.dataset.trRun)}/run`, {
          method: "POST",
          body: JSON.stringify({ dryRun })
        });
        toast(`${dryRun ? "Dry-run" : "Materialized"}: ${out.rowCount} rows.`);
      } catch (err) {
        toast(err.message, true);
      }
    });
  });
}

/* ============================================================================
 * 6. INBOX & OPS — Alerts · Subscriptions (Fixed Deep-Link!) · Map & Cases · Reviews
 * ========================================================================== */
export async function renderInbox(canvas, navigate) {
  const validSubs = new Set(["alerts", "schedules", "reviews"]);
  const sub = validSubs.has(v2.subRoute.inbox) ? v2.subRoute.inbox : "alerts";
  v2.subRoute.inbox = sub;
  canvas.innerHTML = `<div class="dl-page">
    <div class="dl-header" style="margin-bottom:8px">
      <h1 class="dl-title">Alerts</h1>
      <div class="dl-header-actions">
        <button type="button" class="dl-btn-primary" id="v2-top-create-alert">Create alert</button>
      </div>
    </div>
    <div class="hm-section-head" style="margin-bottom:14px">
      <div class="hm-tabs">
        <button type="button" class="hm-tab ${sub === "alerts" ? "active" : ""}" data-inb-sub="alerts">Alerts</button>
        <button type="button" class="hm-tab ${sub === "schedules" ? "active" : ""}" data-inb-sub="schedules">Dashboard Schedules</button>
        <button type="button" class="hm-tab ${sub === "reviews" ? "active" : ""}" data-inb-sub="reviews">Action Reviews</button>
      </div>
    </div>
    <div id="v2-inbox-body"></div>
  </div>`;

  canvas.querySelectorAll("[data-inb-sub]").forEach((btn) => {
    btn.addEventListener("click", () => {
      v2.subRoute.inbox = btn.dataset.inbSub;
      void renderInbox(canvas, navigate);
    });
  });

  const body = canvas.querySelector("#v2-inbox-body");
  let openCreateAlert = null;
  canvas.querySelector("#v2-top-create-alert")?.addEventListener("click", () => {
    if (sub !== "alerts") {
      v2.subRoute.inbox = "alerts";
      v2.openNewAlertModal = true;
      void renderInbox(canvas, navigate);
    } else {
      openCreateAlert?.();
    }
  });

  if (sub === "alerts") {
    openCreateAlert = await mountCleanAlerts(body);
    if (v2.openNewAlertModal) {
      v2.openNewAlertModal = false;
      openCreateAlert?.();
    }
  } else if (sub === "schedules") await mountCleanSchedules(body, navigate);
  else await mountActionReviews(body);
}

/* --- 6A. Alerts — Searchable, Filterable Clean Table & Create Alert Form --- */
const ALERT_FAV_KEY = "veridian.v2.favoriteAlerts";
function loadAlertFavs() {
  try {
    return new Set(JSON.parse(localStorage.getItem(ALERT_FAV_KEY) || "[]"));
  } catch {
    return new Set();
  }
}

async function mountCleanAlerts(host) {
  const res = await api("/api/forge/metrics").catch(() => ({ metrics: [], events: [], scheduled: false }));
  v2.metricsPayload = res;
  updateGlobalBadges();

  const metrics = res.metrics || [];
  const events = res.events || [];
  const datasets = v2.datasets || [];
  const dsMap = new Map(datasets.map((d) => [d.id, d.name]));

  let showNew = false;
  let searchQ = "";
  let onlyMine = false;
  let onlyWeek = false;
  let onlyFav = false;
  let statusFilter = ""; // "" | "triggered" | "ok"

  function getFiltered() {
    const favs = loadAlertFavs();
    const q = searchQ.trim().toLowerCase();
    const weekCutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    return metrics.filter((m) => {
      if (q) {
        const hay = `${m.name || ""} ${dsMap.get(m.datasetId) || m.datasetId || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (onlyFav && !favs.has(m.id)) return false;
      if (onlyWeek && m.updatedAt && Date.parse(m.updatedAt) < weekCutoff) return false;
      if (statusFilter === "triggered" && !m.breached) return false;
      if (statusFilter === "ok" && m.breached) return false;
      return true;
    });
  }

  function paint() {
    const favs = loadAlertFavs();
    const filtered = getFiltered();
    const hasFilters = Boolean(searchQ.trim() || onlyMine || onlyWeek || onlyFav || statusFilter);

    host.innerHTML = `
      <div class="dl-search-wrap">
        <svg class="dl-search-ico" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7.5"/><line x1="20" y1="20" x2="16.4" y2="16.4"/></svg>
        <input type="search" class="dl-search-input" id="v2-al-search" value="${esc(searchQ)}" placeholder="Search alerts..." autocomplete="off" />
      </div>

      <div class="dl-filter-row">
        <button type="button" class="dl-pill dl-pill-icon ${hasFilters ? "active" : ""}" id="v2-al-reset" title="Reset filters">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9"><line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/><circle cx="9" cy="6" r="2" fill="#fff"/><circle cx="15" cy="12" r="2" fill="#fff"/><circle cx="10" cy="18" r="2" fill="#fff"/></svg>
        </button>
        <button type="button" class="dl-pill ${onlyMine ? "active" : ""}" id="v2-al-mine">Owned by me</button>
        <button type="button" class="dl-pill ${onlyWeek ? "active" : ""}" id="v2-al-week">Modified this week</button>
        <button type="button" class="dl-pill ${onlyFav ? "active" : ""}" id="v2-al-fav">
          <svg viewBox="0 0 24 24" width="13" height="13" fill="${onlyFav ? "#f59e0b" : "none"}" stroke="${onlyFav ? "#f59e0b" : "#d97706"}" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
          <span>Favorited</span>
        </button>
        <label class="dl-pill dl-pill-select ${statusFilter ? "active" : ""}">
          <select id="v2-al-status" aria-label="Filter by status">
            <option value="" ${statusFilter === "" ? "selected" : ""}>Status</option>
            <option value="triggered" ${statusFilter === "triggered" ? "selected" : ""}>Triggered</option>
            <option value="ok" ${statusFilter === "ok" ? "selected" : ""}>OK</option>
          </select>
        </label>
        ${hasFilters ? `<button type="button" class="db-link-btn" id="v2-al-clear" style="font-size:12px;margin-left:4px">Clear filters</button>` : ""}
      </div>

      <hr class="dl-divider" />

      ${
        showNew
          ? `<section class="v2-card" style="margin-bottom:14px">
              <div class="v2-between" style="margin-bottom:10px">
                <strong class="v2-h2">Create alert</strong>
                <button type="button" class="v2-btn v2-btn-ghost v2-btn-sm" id="v2-al-close-new">✕</button>
              </div>
              <form id="v2-alert-form" class="v2-form-grid">
                <label class="v2-field">Alert name<input name="name" required placeholder="e.g. Late Order Ceiling" /></label>
                <label class="v2-field">Dataset<select name="datasetId">${datasets.map((d) => opt(d.id, d.name)).join("")}</select></label>
                <label class="v2-field">Calculation<select name="operation"><option value="COUNT">Row count</option><option value="SUM">Sum</option><option value="AVG">Average</option></select></label>
                <label class="v2-field">Column (for Sum/Avg)<input name="field" placeholder="e.g. revenue" /></label>
                <label class="v2-field">Alert when<select name="direction"><option value="ABOVE">Above ceiling</option><option value="BELOW">Below floor</option></select></label>
                <label class="v2-field">Threshold<input name="threshold" type="number" step="any" required placeholder="15" /></label>
                <div><button type="submit" class="dl-btn-primary">Save Alert</button></div>
              </form>
            </section>`
          : ""
      }

      ${
        filtered.length === 0
          ? `<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;padding:84px 20px;text-align:center">
              <svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="#94a3b8" stroke-width="1.6"><circle cx="11" cy="11" r="7.5"/><line x1="20" y1="20" x2="16.4" y2="16.4"/></svg>
              <div style="font-size:15px;font-weight:600;color:#475569;margin-top:12px">${metrics.length ? "No results matched your search" : "No alerts configured yet"}</div>
              <div style="font-size:12.5px;color:#64748b;margin-top:4px">${metrics.length ? "Try using a different keyword or adjusting your filters" : "Click Create alert above to monitor table metrics and thresholds."}</div>
            </div>`
          : `<div class="dl-table-wrap">
              <table class="dl-table">
                <thead>
                  <tr>
                    <th style="width:34%">Name</th>
                    <th style="width:20%">Source</th>
                    <th style="width:18%">Observed / Threshold</th>
                    <th style="width:16%">Status</th>
                    <th style="width:12%">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  ${filtered
                    .map((m) => {
                      const unit = m.unit || (/\(%|share|rate/i.test(m.name || "") ? "%" : /eur|revenue/i.test(m.name || "") ? "EUR" : "");
                      const curr = unit === "EUR" ? "EUR" : "";
                      const valTxt = formatMetricValue(m.value, curr, unit);
                      const goalTxt = m.threshold != null ? formatMetricValue(m.threshold, curr, unit) : "—";
                      const isFav = favs.has(m.id);
                      return `<tr class="dl-row">
                        <td><div class="dl-name-cell"><span class="dl-row-name">${esc(m.name)}</span></div></td>
                        <td class="dl-muted">${esc(dsMap.get(m.datasetId) || m.datasetId)}</td>
                        <td class="dl-muted"><strong>${esc(valTxt)}</strong> / ${esc(goalTxt)}</td>
                        <td><span class="v2-pill ${m.breached ? "v2-pill-red" : "v2-pill-green"}">${m.breached ? "Triggered" : "OK"}</span></td>
                        <td>
                          <div style="display:flex;align-items:center;gap:4px">
                            <button type="button" class="dl-act-btn ${isFav ? "starred" : ""}" data-al-fav="${esc(m.id)}" title="Favorite">${isFav ? "★" : "☆"}</button>
                            <button type="button" class="dl-act-btn" data-alert-inspect="${esc(m.id)}">Inspect</button>
                            <button type="button" class="dl-act-btn danger" data-alert-rm="${esc(m.id)}" title="Remove">✕</button>
                          </div>
                        </td>
                      </tr>`;
                    })
                    .join("")}
                </tbody>
              </table>
            </div>`
      }

      ${
        events.length
          ? `<details style="margin-top:18px">
              <summary style="cursor:pointer;font-size:13px;font-weight:600;color:#475569">Recent Alert Events (${events.length})</summary>
              <div class="dl-table-wrap" style="margin-top:8px">
                <table class="dl-table">
                  <thead><tr><th>Time</th><th>Alert</th><th>State</th><th>Observed Value</th><th>Review</th></tr></thead>
                  <tbody>${events
                    .map((ev) => {
                      const m = metrics.find((x) => x.id === ev.metric);
                      const unit = m?.unit || (m?.name?.includes("%") ? "%" : "");
                      return `<tr>
                        <td class="dl-muted">${esc(new Date(ev.occurred).toLocaleString())}</td>
                        <td><strong>${esc(m?.name || ev.metric)}</strong></td>
                        <td><span class="v2-pill ${ev.breached ? "v2-pill-red" : "v2-pill-green"}">${ev.breached ? "Triggered" : "Recovered"}</span></td>
                        <td class="dl-muted">${esc(formatMetricValue(ev.value, unit === "EUR" ? "EUR" : "", unit))}</td>
                        <td>${ev.acknowledged ? "Acknowledged" : `<button type="button" class="v2-btn v2-btn-sm" data-ack-ev="${ev.seq}">Acknowledge</button>`}</td>
                      </tr>`;
                    })
                    .join("")}</tbody>
                </table>
              </div>
            </details>`
          : ""
      }
    `;

    const alSearch = host.querySelector("#v2-al-search");
    alSearch?.addEventListener("input", () => {
      searchQ = alSearch.value;
      const pos = alSearch.selectionStart;
      paint();
      const next = host.querySelector("#v2-al-search");
      if (next) {
        next.focus();
        next.setSelectionRange(pos, pos);
      }
    });
    const resetAll = () => {
      searchQ = "";
      onlyMine = false;
      onlyWeek = false;
      onlyFav = false;
      statusFilter = "";
      paint();
    };
    host.querySelector("#v2-al-reset")?.addEventListener("click", resetAll);
    host.querySelector("#v2-al-clear")?.addEventListener("click", resetAll);
    host.querySelector("#v2-al-mine")?.addEventListener("click", () => { onlyMine = !onlyMine; paint(); });
    host.querySelector("#v2-al-week")?.addEventListener("click", () => { onlyWeek = !onlyWeek; paint(); });
    host.querySelector("#v2-al-fav")?.addEventListener("click", () => { onlyFav = !onlyFav; paint(); });
    host.querySelector("#v2-al-status")?.addEventListener("change", (e) => { statusFilter = e.target.value; paint(); });
    host.querySelector("#v2-al-close-new")?.addEventListener("click", () => { showNew = false; paint(); });
    host.querySelectorAll("[data-al-fav]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const favs = loadAlertFavs();
        const id = btn.dataset.alFav;
        if (favs.has(id)) favs.delete(id);
        else favs.add(id);
        try { localStorage.setItem(ALERT_FAV_KEY, JSON.stringify([...favs])); } catch {}
        paint();
      });
    });

    host.querySelector("#v2-alert-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target));
      fd.threshold = Number(fd.threshold);
      try {
        await api("/api/forge/metrics", { method: "POST", body: JSON.stringify(fd) });
        toast("Alert created.");
        void mountCleanAlerts(host);
      } catch (err) {
        toast(err.message, true);
      }
    });
    host.querySelectorAll("[data-alert-inspect]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = metrics.find((x) => x.id === btn.dataset.alertInspect);
        if (!m) return;
        const lateOnly = /late/i.test(m.name || "");
        void inspectDatasetRecordsInDrawer(
          m.datasetId,
          `${m.name} — Contributing Rows`,
          lateOnly ? (r) => String(r.status || "").toUpperCase() === "LATE" : null
        );
      });
    });
    host.querySelectorAll("[data-alert-rm]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!confirm("Remove this alert?")) return;
        try {
          await api(`/api/forge/metrics/${encodeURIComponent(btn.dataset.alertRm)}`, { method: "DELETE" });
          void mountCleanAlerts(host);
        } catch (err) {
          toast(err.message, true);
        }
      });
    });
    host.querySelectorAll("[data-ack-ev]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await api(`/api/forge/metrics/events/${encodeURIComponent(btn.dataset.ackEv)}/ack`, { method: "POST" });
          void mountCleanAlerts(host);
        } catch (err) {
          toast(err.message, true);
        }
      });
    });
  }

  paint();
  return () => {
    showNew = !showNew;
    paint();
  };
}

/* --- 6B. Report Schedules (Honest Runtime State + Fixed Deep-Link to Clicked Report!) --- */
async function mountCleanSchedules(host, navigate) {
  const payload = await api("/api/forge/report-delivery").catch(() => ({
    scheduled: false,
    destinations: [{ id: "INBOX", name: "Workspace Inbox", type: "INBOX" }],
    subscriptions: [],
    inbox: [],
    deliveries: []
  }));
  const restricted = demoRestrictionReason("subscription_write");
  const publishedReports = (v2.reports || []).filter((r) => r.publishedRevision != null);
  const preselectedRep = v2.subscriptionReportId || publishedReports[0]?.id || "";
  v2.subscriptionReportId = null;
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Berlin";

  host.innerHTML = `
    <div class="v2-banner ${payload.scheduled ? "v2-banner-brand" : ""}" style="margin-top:${restricted ? "10px" : "0"}">
      <span><strong>Delivery Scheduler:</strong> ${payload.scheduled ? "Active" : "Automatic delivery disabled in this session · Manual 'Send now' available on saved schedules."}</span>
    </div>

    <div class="v2-grid-2" style="margin-top:12px">
      <section class="v2-card">
        <h3 class="v2-h2">Subscribe to a Report</h3>
        <p class="v2-desc">Defaults to your private inbox in <strong>${esc(tz)}</strong>.</p>
        <form id="v2-sub-form" style="display:flex;flex-direction:column;gap:10px;margin-top:10px">
          <label class="v2-field">Published report
            <select name="reportId" required ${restricted ? "disabled" : ""}>
              ${publishedReports.map((r) => opt(r.id, r.name, r.id === preselectedRep)).join("")}
            </select>
          </label>
          <div class="v2-grid-2" style="gap:8px">
            <label class="v2-field">Cadence
              <select name="frequency" ${restricted ? "disabled" : ""}>
                <option value="DAILY" selected>Every day</option>
                <option value="WEEKDAYS">Weekdays</option>
                <option value="WEEKLY">Weekly (Mon)</option>
                <option value="MONTHLY">Monthly</option>
              </select>
            </label>
            <label class="v2-field">Local time (${esc(tz)})
              <input type="time" name="time" value="08:00" required ${restricted ? "disabled" : ""} />
            </label>
          </div>
          <details>
            <summary style="cursor:pointer;font-size:12px;color:var(--ink-secondary)">Change destination or timezone</summary>
            <div class="v2-grid-2" style="gap:8px;margin-top:8px">
              <label class="v2-field">Destination
                <select name="destination">${(payload.destinations || []).map((d) => opt(d.id, `${d.name} (${d.type})`)).join("")}</select>
              </label>
              <label class="v2-field">Timezone<input name="timeZone" value="${esc(tz)}" /></label>
            </div>
          </details>
          <div>
            <button type="submit" class="v2-btn v2-btn-primary" ${restricted || !publishedReports.length ? "disabled" : ""}>
              ${payload.scheduled ? "Create Active Schedule" : "Save Schedule"}
            </button>
          </div>
        </form>
      </section>

      <section class="v2-card">
        <h3 class="v2-h2">Delivered Digests &amp; Active Schedules</h3>
        <div class="table-wrap" style="margin-top:10px"><table>
          <thead><tr><th>Report</th><th>Cadence</th><th>State</th><th>Last / Next</th><th></th></tr></thead>
          <tbody>${
            (payload.subscriptions || []).length
              ? payload.subscriptions
                  .map(
                    (s) => `<tr>
                      <td><button type="button" class="v2-btn v2-btn-ghost v2-btn-sm" data-open-sub-rep="${esc(s.reportId)}"><strong>${esc(s.reportName || s.reportId)}</strong> →</button></td>
                      <td>${esc(s.schedule?.frequency || "DAILY")} ${esc(s.schedule?.time || "")}</td>
                      <td><span class="v2-pill ${payload.scheduled && s.enabled ? "v2-pill-green" : "v2-pill-amber"}">${!s.enabled ? "Paused" : payload.scheduled ? "Live" : "Saved (scheduler off)"}</span></td>
                      <td>${s.nextRun ? esc(new Date(s.nextRun).toLocaleDateString()) : "—"}</td>
                      <td><button type="button" class="v2-btn v2-btn-sm" data-run-sub="${esc(s.id)}" ${restricted ? "disabled" : ""}>Send now</button></td>
                    </tr>`
                  )
                  .join("")
              : `<tr><td colspan="5" class="v2-desc">No subscriptions saved yet.</td></tr>`
          }</tbody>
        </table></div>
      </section>
    </div>
  `;

  // Fixed Deep-Link Bug (sets v2.activeReportId properly so Reports opens the exact clicked report!)
  host.querySelectorAll("[data-open-sub-rep]").forEach((btn) => {
    btn.addEventListener("click", () => {
      v2.activeReportId = btn.dataset.openSubRep;
      navigate("reports");
    });
  });

  host.querySelector("#v2-sub-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target.elements;
    try {
      await api("/api/forge/report-delivery/subscriptions", {
        method: "POST",
        body: JSON.stringify({
          reportId: f.reportId.value,
          destination: f.destination?.value || "INBOX",
          filter: null,
          schedule: {
            frequency: f.frequency.value,
            weekday: 1,
            time: f.time.value,
            timeZone: (f.timeZone?.value || tz).trim()
          }
        })
      });
      toast("Subscription saved.");
      void mountCleanSchedules(host, navigate);
    } catch (err) {
      toast(err.message, true);
    }
  });

  host.querySelectorAll("[data-run-sub]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        await api(`/api/forge/report-delivery/subscriptions/${encodeURIComponent(btn.dataset.runSub)}/run`, { method: "POST", body: "{}" });
        toast("Report digest delivered to inbox.");
        void mountCleanSchedules(host, navigate);
      } catch (err) {
        toast(err.message, true);
      }
    });
  });
}

/* --- 6C. Operations, Map & Cases (Valid Site/Supplier Filter Only + Clean Add Layer Disclosure!) --- */
async function mountCleanOperationsMap(host) {
  await ensureObjectsAndProposals();
  const ops = await api("/api/aegis/operations/overview").catch(() => ({ evidence: [], resources: [] }));
  const objects = v2.objects || [];
  const restricted = demoRestrictionReason("admin_mutation");

  // Acceptance Test #13: Filter disruption simulator strictly to valid site/facility/supplier/hub entities — NEVER a person!
  const validSimSites = objects.filter(
    (o) => !/person|employee|user|contact|individual|subject/i.test(o.objectTypeId || "")
  );
  let simResult = null;

  host.innerHTML = `
    <div class="v2-grid-2">
      <section class="v2-card">
        <div class="v2-between" style="margin-bottom:10px">
          <div>
            <h3 class="v2-h2">European Operations &amp; Supply Chain Map</h3>
            <p class="v2-desc">${objects.filter((o) => !Number.isNaN(Number(o.properties?.lat))).length} geo-located sites &amp; suppliers</p>
          </div>
          <details>
            <summary class="v2-btn v2-btn-sm" style="list-style:none">+ Add Map Layer</summary>
            <div class="v2-card v2-card-subtle" style="margin-top:8px;display:flex;flex-direction:column;gap:8px">
              <div class="v2-row">
                <input type="text" id="v2-wkt-in" value="POINT (16.3738 48.2082)" style="width:200px" />
                <button type="button" class="v2-btn v2-btn-sm" id="v2-wkt-btn" ${restricted ? "disabled" : ""}>Add WKT</button>
              </div>
            </div>
          </details>
        </div>
        <div id="v2-ol-map" class="v2-map-canvas"></div>
      </section>

      <section class="v2-card" style="display:flex;flex-direction:column;gap:14px">
        <div>
          <div class="v2-eyebrow">Dependency Impact &amp; Outage Simulator</div>
          <h3 class="v2-h2">Trace Downstream Blast Radius</h3>
          <p class="v2-desc" style="margin-top:4px">
            Pick any operational site, hub, or supplier (${validSimSites.length} eligible) and simulate a partial degradation or full outage.
            Veridian traverses up to <strong>3 hops</strong> across your dependency graph, weighting each link by criticality to show the exact chain of downstream entities affected.
          </p>
          <div style="display:flex;flex-direction:column;gap:8px;margin-top:10px">
            <div class="v2-row" style="gap:8px">
              <select id="v2-sim-target" style="flex:1">
                ${validSimSites.slice(0, 40).map((o) => opt(o.id, `${o.title} (${o.objectTypeId} · ${o.jurisdiction})`)).join("")}
              </select>
              <button type="button" class="v2-btn v2-btn-primary" id="v2-sim-run" ${restricted || !validSimSites.length ? "disabled" : ""}>Run Simulation</button>
            </div>
            <label class="v2-row" style="gap:8px;font-size:12px;color:var(--ink-secondary)">
              <span>Outage Severity:</span>
              <input type="range" id="v2-sim-sev" min="20" max="100" step="5" value="85" style="flex:1" />
              <strong id="v2-sim-sev-val" style="min-width:36px;text-align:right">85%</strong>
            </label>
          </div>
          <div id="v2-sim-out" style="margin-top:12px"></div>
        </div>

        <div style="border-top:1px solid var(--border);padding-top:12px">
          <h3 class="v2-h2" style="margin-bottom:8px">Field Response &amp; Case Teams (${(ops.resources || []).length})</h3>
          <div class="table-wrap"><table>
            <thead><tr><th>Team</th><th>Region</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>${
              (ops.resources || []).length
                ? ops.resources
                    .map(
                      (r) => `<tr>
                        <td><strong>${esc(r.callsign)}</strong><div class="v2-desc">${esc(r.assignedLocation)}</div></td>
                        <td>${esc(r.jurisdiction)}</td>
                        <td><span class="v2-pill ${r.status === "AVAILABLE" ? "v2-pill-green" : "v2-pill-amber"}">${esc(r.status)}</span></td>
                        <td><button type="button" class="v2-btn v2-btn-sm" data-disp-id="${esc(r.id)}" data-disp-next="${r.status === "AVAILABLE" ? "DISPATCHED" : "HANDOFF_COMPLETE"}" ${restricted ? "disabled" : ""}>${r.status === "AVAILABLE" ? "Dispatch" : "Complete"}</button></td>
                      </tr>`
                    )
                    .join("")
                : `<tr><td colspan="4" class="v2-desc">No field teams registered.</td></tr>`
            }</tbody>
          </table></div>
        </div>
      </section>
    </div>
  `;

  // Mount OpenLayers Map
  const mapEl = host.querySelector("#v2-ol-map");
  if (mapEl && window.VeridianOpenLayers) {
    const pts = objects
      .map((o) => ({
        id: o.id,
        title: esc(o.title),
        jurisdiction: esc(o.jurisdiction),
        tier: esc(BIZ_CLASS[o.classification] || o.classification),
        lat: Number(o.properties?.lat),
        lon: Number(o.properties?.lon),
        risk: Number(o.properties?.riskScore ?? 0)
      }))
      .filter((p) => !Number.isNaN(p.lat) && !Number.isNaN(p.lon));
    const mapOpts = v2.brand?.brand?.mapTileUrl
      ? { tileUrl: v2.brand.brand.mapTileUrl, attribution: v2.brand.brand.mapAttribution }
      : undefined;
    window.VeridianOpenLayers.mountOpenLayersMap(mapEl, pts, mapOpts);
  }

  host.querySelector("#v2-sim-sev")?.addEventListener("input", (e) => {
    const lbl = host.querySelector("#v2-sim-sev-val");
    if (lbl) lbl.textContent = `${e.target.value}%`;
  });

  host.querySelector("#v2-sim-run")?.addEventListener("click", async () => {
    const originObjectId = host.querySelector("#v2-sim-target")?.value;
    const disruptionSeverity = Number(host.querySelector("#v2-sim-sev")?.value || 85);
    if (!originObjectId) return;
    const originObj = validSimSites.find((o) => o.id === originObjectId);
    try {
      simResult = await api("/api/aegis/simulate-cascade", {
        method: "POST",
        body: JSON.stringify({ originObjectId, disruptionSeverity })
      });
      const impacted = simResult.impactedNodes || [];
      const criticalCount = impacted.filter((n) => n.impactScore >= 60).length;
      const maxHop = impacted.reduce((m, n) => Math.max(m, Number(n.hopDistance || 0)), 0);
      const byHop = [1, 2, 3]
        .map((h) => ({ hop: h, nodes: impacted.filter((n) => Number(n.hopDistance) === h) }))
        .filter((g) => g.nodes.length > 0);

      const hopTitles = {
        1: "Hop 1 · Direct Dependencies (Immediate Impact)",
        2: "Hop 2 · Secondary Cascade (Downstream Ripple)",
        3: "Hop 3 · Tertiary Impact (Extended Network)"
      };

      const renderChain = (pathArr) =>
        (pathArr || [])
          .map(
            (step, idx) =>
              `<span style="display:inline-flex;align-items:center;padding:1px 7px;border-radius:99px;font-size:11px;font-weight:${idx === 0 || idx === pathArr.length - 1 ? 600 : 500};background:${idx === 0 ? "#fee2e2" : idx === pathArr.length - 1 ? "var(--brand-soft)" : "var(--bg-surface)"};color:${idx === 0 ? "#b91c1c" : idx === pathArr.length - 1 ? "var(--brand)" : "var(--ink-secondary)"};border:1px solid ${idx === 0 ? "#fecaca" : "var(--border)"}">${esc(step)}</span>`
          )
          .join(`<span style="color:var(--ink-faint);font-size:11px;padding:0 3px">→</span>`);

      host.querySelector("#v2-sim-out").innerHTML = `
        <div class="v2-card v2-card-subtle" style="display:flex;flex-direction:column;gap:12px">
          <div class="v2-between" style="align-items:center;flex-wrap:wrap;gap:6px">
            <div>
              <div class="v2-eyebrow" style="margin:0">Blast Radius Summary</div>
              <strong style="font-size:14px">Origin: ${esc(originObj?.title || originObjectId)} (${disruptionSeverity}% outage)</strong>
            </div>
            <span class="v2-pill ${criticalCount > 0 ? "v2-pill-red" : "v2-pill-amber"}">${simResult.totalImpactedCount} impacted · ${criticalCount} critical (≥60%)</span>
          </div>

          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;font-size:12px">
            <div style="background:var(--bg-surface);border:1px solid var(--border);border-radius:6px;padding:6px 8px">
              <div class="v2-desc" style="font-size:10.5px">Cascade Depth</div>
              <strong>${maxHop} hop${maxHop === 1 ? "" : "s"}</strong>
            </div>
            <div style="background:var(--bg-surface);border:1px solid var(--border);border-radius:6px;padding:6px 8px">
              <div class="v2-desc" style="font-size:10.5px">Cross-Border Impact</div>
              <strong>${esc((simResult.crossBorderJurisdictions || []).join(", ") || "Local only")}</strong>
            </div>
            <div style="background:var(--bg-surface);border:1px solid var(--border);border-radius:6px;padding:6px 8px">
              <div class="v2-desc" style="font-size:10.5px">Scoring Model</div>
              <strong>Criticality-weighted</strong>
            </div>
          </div>

          ${
            byHop.length === 0
              ? `<p class="v2-desc">No downstream linked entities were impacted beyond threshold. Add entity links in the Ontology graph to model dependencies.</p>`
              : byHop
                  .map(
                    ({ hop, nodes }) => `
                      <div style="display:flex;flex-direction:column;gap:6px">
                        <div class="v2-eyebrow" style="margin:0">${hopTitles[hop] || `Hop ${hop}`} (${nodes.length})</div>
                        ${nodes
                          .map((n) => {
                            const tone = n.impactScore >= 60 ? "#b91c1c" : n.impactScore >= 35 ? "#d97706" : "#2563eb";
                            const pillCls = n.impactScore >= 60 ? "v2-pill-red" : n.impactScore >= 35 ? "v2-pill-amber" : "";
                            return `<div style="background:var(--bg-surface);border:1px solid var(--border);border-left:3px solid ${tone};border-radius:7px;padding:8px 10px;display:flex;flex-direction:column;gap:6px">
                              <div class="v2-between" style="align-items:center;gap:6px">
                                <div>
                                  <strong>${esc(n.title)}</strong>
                                  <span class="v2-desc" style="font-size:11.5px"> · ${esc(n.objectTypeId || "entity")} · ${esc(n.jurisdiction || "EU")}</span>
                                </div>
                                <span class="v2-pill ${pillCls}">${n.impactScore}% impact</span>
                              </div>
                              <div style="height:5px;background:var(--bg-subtle);border-radius:99px;overflow:hidden">
                                <div style="height:100%;width:${Math.min(100, Math.max(4, n.impactScore))}%;background:${tone};border-radius:99px"></div>
                              </div>
                              <div style="display:flex;flex-wrap:wrap;align-items:center;gap:2px">
                                <span class="v2-desc" style="font-size:10.5px;margin-right:4px">Dependency chain:</span>
                                ${renderChain(n.path && n.path.length ? n.path : [originObj?.title || originObjectId, n.title])}
                              </div>
                            </div>`;
                          })
                          .join("")}
                      </div>
                    `
                  )
                  .join("")
          }

          <div class="v2-desc" style="font-size:11px;border-top:1px solid var(--border);padding-top:6px">
            <strong>How to read this:</strong> Starting from ${disruptionSeverity}% severity at the origin, each hop multiplies impact by the connecting link's criticality weight (reverse links attenuate by 0.72×). Red (≥60%) = immediate operational risk; Amber (35–59%) = degraded capacity; Blue (&lt;35%) = minor ripple.
          </div>
        </div>
      `;
    } catch (err) {
      toast(err.message, true);
    }
  });

  host.querySelector("#v2-wkt-btn")?.addEventListener("click", async () => {
    try {
      const payload = host.querySelector("#v2-wkt-in").value;
      await api("/api/aegis/gis/import", { method: "POST", body: JSON.stringify({ format: "WKT", payload, objectTypeId: "facility" }) });
      await ensureObjectsAndProposals(true);
      toast("Added WKT site layer.");
      void mountCleanOperationsMap(host);
    } catch (err) {
      toast(err.message, true);
    }
  });

  host.querySelectorAll("[data-disp-id]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        await api(`/api/aegis/resources/${encodeURIComponent(btn.dataset.dispId)}/dispatch`, {
          method: "POST",
          body: JSON.stringify({ status: btn.dataset.dispNext, handoffNotes: `Updated in Veridian` })
        });
        toast(`Updated team status to ${btn.dataset.dispNext}.`);
        void mountCleanOperationsMap(host);
      } catch (err) {
        toast(err.message, true);
      }
    });
  });
}

/* --- 6D. Action Reviews (Full Vertical Evidence — Zero Horizontal Scroll!) --- */
async function mountActionReviews(host) {
  await ensureObjectsAndProposals(true);
  updateGlobalBadges();
  const proposals = v2.proposals || [];
  const restricted = demoRestrictionReason("admin_mutation");

  host.innerHTML = `<section class="v2-card">
    <h2 class="v2-h2">EU AI Act Art. 14 Human Approval Queue (${proposals.length})</h2>
    <p class="v2-desc">Every proposed operational mutation shows full actor, target, rationale, and change payload before execution—without horizontal scrolling.</p>
    <div style="display:flex;flex-direction:column;gap:10px;margin-top:14px">
      ${
        proposals.length
          ? proposals
              .map(
                (p) => `<article class="v2-card v2-card-subtle">
                  <div class="v2-between">
                    <div>
                      <strong>${esc(p.actionType || p.title || p.id)}</strong>
                      <div class="v2-desc">Target: <code>${esc(p.targetObjectId || p.resourceRef || "workspace")}</code> · Proposed by: ${esc(p.proposedBy || "AI Agent")}</div>
                    </div>
                    <span class="v2-pill ${p.status === "PENDING_HUMAN_REVIEW" ? "v2-pill-amber" : p.status === "APPROVED" ? "v2-pill-green" : ""}">${esc(p.status)}</span>
                  </div>
                  <p style="margin-top:8px;font-size:13px">${esc(p.rationale || p.summary || "Operational change proposal")}</p>
                  ${p.payload ? `<pre class="v2-code" style="margin-top:8px">${esc(typeof p.payload === "string" ? p.payload : JSON.stringify(p.payload, null, 2))}</pre>` : ""}
                  ${
                    p.status === "PENDING_HUMAN_REVIEW"
                      ? `<div class="v2-row" style="margin-top:10px">
                          <button type="button" class="v2-btn v2-btn-primary v2-btn-sm" data-prop-dec="APPROVE" data-prop-id="${esc(p.id)}" ${restricted ? "disabled" : ""}>Approve &amp; Execute</button>
                          <button type="button" class="v2-btn v2-btn-danger v2-btn-sm" data-prop-dec="REJECT" data-prop-id="${esc(p.id)}" ${restricted ? "disabled" : ""}>Reject</button>
                        </div>`
                      : ""
                  }
                </article>`
              )
              .join("")
          : `<p class="v2-desc">No pending action proposals right now.</p>`
      }
    </div>
  </section>`;

  host.querySelectorAll("[data-prop-dec]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        await api(`/api/minerva/proposals/${encodeURIComponent(btn.dataset.propId)}/decide`, {
          method: "POST",
          body: JSON.stringify({ decision: btn.dataset.propDec, reviewNote: `Reviewed in Veridian` })
        });
        toast(`Proposal ${btn.dataset.propDec === "APPROVE" ? "approved" : "rejected"}.`);
        void mountActionReviews(host);
      } catch (err) {
        toast(err.message, true);
      }
    });
  });
}

/* ============================================================================
 * 7. ADMIN — Split System & AI · People (SCIM) · Privacy (GDPR) · Audit & Releases
 * ========================================================================== */
export async function renderAdmin(canvas) {
  const sub = v2.subRoute.admin || "system";
  canvas.innerHTML = `<div class="v2-container">
    <div class="v2-subnav">
      <button type="button" class="v2-subtab ${sub === "system" ? "active" : ""}" data-adm-sub="system">System, Engines &amp; AI</button>
      <button type="button" class="v2-subtab ${sub === "people" ? "active" : ""}" data-adm-sub="people">People &amp; SCIM</button>
      <button type="button" class="v2-subtab ${sub === "privacy" ? "active" : ""}" data-adm-sub="privacy">Privacy &amp; GDPR</button>
      <button type="button" class="v2-subtab ${sub === "audit" ? "active" : ""}" data-adm-sub="audit">Audit &amp; Releases</button>
    </div>
    <div id="v2-admin-body"></div>
  </div>`;

  canvas.querySelectorAll("[data-adm-sub]").forEach((btn) => {
    btn.addEventListener("click", () => {
      v2.subRoute.admin = btn.dataset.admSub;
      void renderAdmin(canvas);
    });
  });

  const body = canvas.querySelector("#v2-admin-body");
  const restricted = demoRestrictionReason("admin_mutation");

  if (sub === "system") {
    await ensureObjectsAndProposals();
    const [eng, llm] = await Promise.all([
      api("/api/citadel/engines/status").catch(() => null),
      api("/api/veridian/local-llm").catch(() => null)
    ]);
    body.innerHTML = `
      <div class="v2-grid-4">
        <div class="v2-card"><div class="v2-kpi-label">Analytical Engine</div><div class="v2-kpi-num" style="font-size:20px">${eng?.duckdb?.available ? `DuckDB ${esc(eng.duckdb.version)}` : "Embedded SQLite"}</div><div class="v2-desc">Vectorized OLAP + SQLite</div></div>
        <div class="v2-card"><div class="v2-kpi-label">Ontology Objects</div><div class="v2-kpi-num" style="font-size:20px">${(v2.objects || []).length}</div><div class="v2-desc">Governed business entities</div></div>
        <div class="v2-card"><div class="v2-kpi-label">Local AI (Ollama)</div><div class="v2-kpi-num" style="font-size:20px">${llm?.ollamaOnline ? esc(llm.activeConfig?.modelName || "Online") : "Air-Gapped Core"}</div><div class="v2-desc">${llm?.ollamaOnline ? "Zero cloud egress" : "Deterministic fallback"}</div></div>
        <div class="v2-card"><div class="v2-kpi-label">Auth Mode</div><div class="v2-kpi-num" style="font-size:20px">${esc((v2.bootstrap?.authMode || "demo").toUpperCase())}</div><div class="v2-desc">Active role: ${esc(v2.bootstrap?.activePersona?.name || "")}</div></div>
      </div>

      <section class="v2-card" style="margin-top:14px">
        <h3 class="v2-h2">Developer Typed SDKs</h3>
        <p class="v2-desc">Generate typed ontology &amp; semantic client libraries (moved out of Notebooks).</p>
        <div class="v2-row" style="margin-top:10px">
          <button type="button" class="v2-btn v2-btn-sm" data-gen-sdk="typescript">TypeScript SDK</button>
          <button type="button" class="v2-btn v2-btn-sm" data-gen-sdk="python">Python SDK</button>
          <button type="button" class="v2-btn v2-btn-sm" data-gen-sdk="java">Java SDK</button>
        </div>
        <div id="v2-sdk-out" style="margin-top:10px"></div>
      </section>
    `;
    body.querySelectorAll("[data-gen-sdk]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          const code = await api(`/api/forge/sdk/${btn.dataset.genSdk}`);
          body.querySelector("#v2-sdk-out").innerHTML = `<pre class="v2-code">${esc(String(code).slice(0, 2400))}</pre>`;
        } catch (err) {
          toast(err.message, true);
        }
      });
    });
  } else if (sub === "people") {
    const adm = await api("/api/citadel/admin/overview").catch(() => ({ scimUsers: [] }));
    const users = adm?.scimUsers || [];
    body.innerHTML = `<section class="v2-card">
      <h3 class="v2-h2">People &amp; SCIM 2.0 Provisioning (${users.length})</h3>
      <p class="v2-desc">Blank production form with placeholders (never pre-filled with example employee records).</p>
      <form id="v2-scim-form" class="v2-row" style="margin-top:12px">
        <input type="text" id="v2-scim-user" required placeholder="e.g. anna.berger@company.eu" style="max-width:280px" ${restricted ? "disabled" : ""} />
        <button type="submit" class="v2-btn v2-btn-primary" ${restricted ? "disabled" : ""}>Provision User</button>
      </form>
      <div class="table-wrap" style="margin-top:12px"><table>
        <thead><tr><th>Username</th><th>Display Name</th><th>Active</th></tr></thead>
        <tbody>${
          users.length
            ? users.map((u) => `<tr><td><strong>${esc(u.userName)}</strong></td><td>${esc(u.displayName || "—")}</td><td><span class="v2-pill v2-pill-green">ACTIVE</span></td></tr>`).join("")
            : `<tr><td colspan="3" class="v2-desc">No SCIM users provisioned yet.</td></tr>`
        }</tbody>
      </table></div>
    </section>`;
    body.querySelector("#v2-scim-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const userName = body.querySelector("#v2-scim-user").value.trim();
      if (!userName) return;
      try {
        await api("/api/citadel/scim/v2/Users", {
          method: "POST",
          body: JSON.stringify({ userName, displayName: userName, personaId: "persona-analyst" })
        });
        toast(`Provisioned '${userName}'.`);
        void renderAdmin(canvas);
      } catch (err) {
        toast(err.message, true);
      }
    });
  } else if (sub === "privacy") {
    const gdpr = await api("/api/citadel/gdpr/subjects").catch(() => ({ subjects: [] }));
    const subjects = gdpr.subjects || [];
    body.innerHTML = `<section class="v2-card">
      <h3 class="v2-h2">GDPR Subject Access (Art. 15) &amp; Erasure (${subjects.length})</h3>
      <p class="v2-desc">Dedicated privacy workspace isolated from release engineering controls.</p>
      <div class="table-wrap" style="margin-top:12px"><table>
        <thead><tr><th>Subject</th><th>Jurisdiction</th><th>Action</th></tr></thead>
        <tbody>${
          subjects.length
            ? subjects
                .map(
                  (s) => `<tr>
                    <td><strong>${esc(s.label || s.id)}</strong></td>
                    <td>${esc(s.jurisdiction || "EU")}</td>
                    <td><button type="button" class="v2-btn v2-btn-sm" data-dsar="${esc(s.id)}" ${restricted ? "disabled" : ""}>Generate Art. 15 DSAR</button></td>
                  </tr>`
                )
                .join("")
            : `<tr><td colspan="3" class="v2-desc">No data subjects registered in this workspace.</td></tr>`
        }</tbody>
      </table></div>
      <div id="v2-dsar-out" style="margin-top:10px"></div>
    </section>`;
    body.querySelectorAll("[data-dsar]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          const out = await api(`/api/citadel/gdpr/dsar/${encodeURIComponent(btn.dataset.dsar)}`, { method: "POST" });
          body.querySelector("#v2-dsar-out").innerHTML = `<pre class="v2-code">${esc(JSON.stringify(out, null, 2))}</pre>`;
        } catch (err) {
          toast(err.message, true);
        }
      });
    });
  } else {
    const audit = await api("/api/citadel/audit").catch(() => ({ integrity: null, entries: [] }));
    body.innerHTML = `
      <div class="v2-grid-2">
        <section class="v2-card">
          <div class="v2-between">
            <h3 class="v2-h2">SHA-256 Tamper-Evident Audit Ledger</h3>
            <span class="v2-pill ${audit.integrity?.valid ? "v2-pill-green" : ""}">${audit.integrity?.valid ? "Hash Chain Verified ✓" : "Audit Active"}</span>
          </div>
          <div class="table-wrap" style="margin-top:12px;max-height:360px;overflow-y:auto"><table>
            <thead><tr><th>Time</th><th>Actor</th><th>Event</th><th>Summary</th></tr></thead>
            <tbody>${(audit.entries || [])
              .slice(0, 25)
              .map(
                (e) => `<tr>
                  <td>${esc(new Date(e.timestamp || e.createdAt).toLocaleTimeString())}</td>
                  <td>${esc(e.actorName)}</td>
                  <td><code>${esc(e.eventType)}</code></td>
                  <td>${esc(e.summary)}</td>
                </tr>`
              )
              .join("")}</tbody>
          </table></div>
        </section>

        <section class="v2-card">
          <div class="v2-eyebrow">Release Promotion · Environment: ${esc(location.host)}</div>
          <h3 class="v2-h2" style="margin-top:4px">Export or Promote Workspace Bundle</h3>
          <p class="v2-desc">Download a reviewable JSON bundle first. Production imports preview table counts and require explicit confirmation before committing.</p>
          <div class="v2-row" style="margin-top:14px">
            <button type="button" class="v2-btn v2-btn-primary" id="v2-exp-bundle">Download Staging Bundle (.json)</button>
          </div>
          <details style="margin-top:16px">
            <summary style="cursor:pointer;font-size:12.5px;font-weight:600;color:var(--danger)">Consequential action: Import bundle into ${esc(location.host)}</summary>
            <div class="v2-card v2-card-subtle" style="margin-top:8px">
              <input type="file" id="v2-imp-bundle" accept="application/json,.json" ${restricted ? "disabled" : ""} />
              <div id="v2-bundle-preview" style="margin-top:10px"></div>
            </div>
          </details>
        </section>
      </div>
    `;

    body.querySelector("#v2-exp-bundle")?.addEventListener("click", async () => {
      try {
        const bundle = await api("/api/veridian/bundle/export");
        const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        Object.assign(document.createElement("a"), { href: url, download: `veridian-bundle-${new Date().toISOString().slice(0, 10)}.json` }).click();
        URL.revokeObjectURL(url);
        toast("Exported workspace bundle.");
      } catch (err) {
        toast(err.message, true);
      }
    });

    body.querySelector("#v2-imp-bundle")?.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        const counts = Object.entries(parsed.tables || {})
          .filter(([, rows]) => Array.isArray(rows) && rows.length > 0)
          .map(([tbl, rows]) => `${tbl}: ${rows.length} rows`);
        const prev = body.querySelector("#v2-bundle-preview");
        prev.innerHTML = `<div class="v2-banner v2-banner-warn" style="flex-direction:column;align-items:flex-start">
          <strong>Preview of changes to ${esc(location.host)} (${counts.length} non-empty tables):</strong>
          <div class="v2-desc">${esc(counts.join(" · ") || "Empty bundle")}</div>
          <button type="button" class="v2-btn v2-btn-danger v2-btn-sm" id="v2-confirm-bundle">Confirm &amp; Commit Bundle Import</button>
        </div>`;
        prev.querySelector("#v2-confirm-bundle")?.addEventListener("click", async () => {
          await api("/api/veridian/bundle/import", { method: "POST", body: JSON.stringify(parsed) });
          await loadCoreWorkspace();
          toast("Bundle imported and audited.");
          void renderAdmin(canvas);
        });
      } catch (err) {
        toast(err.message, true);
      }
    });
  }
}

/* ============================================================================
 * 8. MY PLAN — Clean Usage · Demo Switch · GUI Switcher · Least-Privilege Keys!
 * ========================================================================== */
const KEY_SCOPES = [
  ["reports:read", "Read & Run Published Dashboards (Recommended baseline)", true],
  ["measures:read", "Read Certified Business Measures", false],
  ["datasets:read", "Read Catalog Datasets", false],
  ["analyst:read", "Query AI Analyst", false],
  ["sql:execute", "Execute Arbitrary SQL (Elevated privilege)", false],
  ["ingest:write", "Ingest / Push Records (Write privilege)", false],
  ["embeds:sign", "Sign External Embed Tokens (Admin privilege)", false]
];

export async function renderPlan(canvas) {
  let data;
  try {
    data = await api("/api/billing/me");
  } catch (err) {
    canvas.innerHTML = `<div class="v2-container"><div class="v2-banner v2-banner-danger">${esc(err.message)}</div></div>`;
    return;
  }

  const sub = data.subscription;
  const keys = data.apiKeys || [];
  const canManage = Boolean(v2.bootstrap?.activePersona?.canManageOntology);
  const pct = sub.monthlyApiQuota > 0 ? Math.min(100, Math.round((sub.apiCallsUsed / sub.monthlyApiQuota) * 100)) : 0;
  let showKeyCreate = false;

  const MODULE_PLAIN_NAMES = {
    FORGE: "BI, Catalog & Connectors",
    AEGIS: "Operations Map & Cases",
    MINERVA: "AI Analyst & Approvals",
    CITADEL: "Governance, SCIM & Audit"
  };

  function paint() {
    canvas.innerHTML = `<div class="v2-container">
      <!-- 1. GUI Comparison Switcher (Requested in My Plan!) & Demo Data Switch -->
      <div class="v2-grid-2">
        <section class="v2-card">
          <div class="v2-between" style="align-items:center">
            <div>
              <div class="v2-eyebrow">GUI Comparison</div>
              <h2 class="v2-h2" style="margin-top:2px">Workspace Interface</h2>
              <p class="v2-desc">You are viewing the default <strong>Veridian interface</strong>. Switch to the Classic 16-tab interface anytime—your selected workspace stays the same.</p>
            </div>
            <a href="/classic" class="v2-btn" id="v2-switch-to-classic" style="white-space:nowrap" onclick="sessionStorage.setItem('veridian.returnToPlan','yes')">
              ← Switch to Classic GUI
            </a>
          </div>
        </section>

        ${
          v2.brand?.demoDataToggle
            ? `<section class="v2-card">
                <div class="v2-between" style="align-items:center">
                  <div>
                    <div class="v2-eyebrow">Sample Environment</div>
                    <h2 class="v2-h2" style="margin-top:2px">Workspace data</h2>
                    <p class="v2-desc">Switch between the sample collection and your workspace.</p>
                  </div>
                  <button type="button" class="v2-btn ${v2.demoData ? "v2-btn-primary" : ""}" id="v2-demo-switch" role="switch" aria-checked="${v2.demoData}" style="white-space:nowrap">
                    ${v2.demoData ? "Use workspace data" : "Use sample data"}
                  </button>
                </div>
              </section>`
            : ""
        }
      </div>

      <!-- 2. Plain-Language Subscription & Usage Summary -->
      <section class="v2-card">
        <div class="v2-between">
          <div>
            <div class="v2-eyebrow">${esc(sub.planTier)} Plan · ${esc(sub.billingStatus)}</div>
            <h2 class="v2-h2" style="margin-top:2px">${esc(sub.companyName)}</h2>
            <p class="v2-desc">Included capabilities: ${esc((sub.allowedModules || []).map((m) => MODULE_PLAIN_NAMES[m] || m).join(" · "))}</p>
          </div>
          <span class="v2-pill v2-pill-green">${esc(formatMetricValue(sub.monthlyPriceEur, "EUR"))} / month</span>
        </div>

        <div class="v2-grid-3" style="margin-top:14px">
          <div class="v2-card v2-card-subtle">
            <div class="v2-kpi-label">Monthly API Calls</div>
            <div class="v2-kpi-num" style="font-size:20px">${esc(formatMetricValue(sub.apiCallsUsed))} <span class="v2-desc">/ ${esc(formatMetricValue(sub.monthlyApiQuota))} (${pct}%)</span></div>
            <div class="v2-meter-track" style="margin-top:6px"><div class="v2-meter-fill" style="width:${pct}%"></div></div>
          </div>
          <div class="v2-card v2-card-subtle">
            <div class="v2-kpi-label">Workspace Seats</div>
            <div class="v2-kpi-num" style="font-size:20px">${esc(formatMetricValue(sub.seatLimit))}</div>
            <div class="v2-desc">Included users</div>
          </div>
          <div class="v2-card v2-card-subtle">
            <div class="v2-kpi-label">Governed Row Capacity</div>
            <div class="v2-kpi-num" style="font-size:20px">${esc(formatMetricValue(sub.rowQuota))}</div>
            <div class="v2-desc">Lakehouse rows</div>
          </div>
        </div>
      </section>

      <!-- 3. API Keys — List Keys First, Create on Demand, Zero Execution Privilege Preselected! -->
      <section class="v2-card">
        <div class="v2-between" style="margin-bottom:12px">
          <div>
            <h2 class="v2-h2">Scoped Workspace API Keys (${keys.length})</h2>
            <p class="v2-desc">Keys start with minimal read-only access—execution and ingestion scopes are never preselected.</p>
          </div>
          ${
            canManage
              ? `<button type="button" class="v2-btn v2-btn-primary" id="v2-toggle-new-key">${showKeyCreate ? "Cancel" : "+ Create API Key"}</button>`
              : ""
          }
        </div>

        ${
          showKeyCreate && canManage
            ? `<form id="v2-key-form" class="v2-card v2-card-subtle" style="margin-bottom:14px;display:flex;flex-direction:column;gap:10px">
                <div class="v2-grid-2">
                  <label class="v2-field">Key label<input name="name" required maxlength="80" placeholder="e.g. Executive Portal Reader" /></label>
                  <label class="v2-field">Expires in (days)<input name="expiresInDays" type="number" min="1" max="365" value="90" /></label>
                </div>
                <div class="v2-field">Select required scopes (least privilege)</div>
                <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:6px">
                  ${KEY_SCOPES.map(
                    ([val, desc, def]) =>
                      `<label style="display:flex;align-items:center;gap:7px;font-size:12.5px"><input type="checkbox" name="scope" value="${esc(val)}" ${def ? "checked" : ""} /> <span>${esc(desc)}</span></label>`
                  ).join("")}
                </div>
                <div><button type="submit" class="v2-btn v2-btn-primary">Generate Key</button></div>
              </form>`
            : ""
        }

        <div id="v2-key-reveal"></div>

        <div class="table-wrap"><table>
          <thead><tr><th>Label</th><th>Key Prefix</th><th>Granted Scopes</th><th>Status</th><th>Last Used</th><th>Action</th></tr></thead>
          <tbody>${
            keys.length
              ? keys
                  .map(
                    (k) => `<tr>
                      <td><strong>${esc(k.name)}</strong></td>
                      <td><code>${esc(k.keyPrefix)}…</code></td>
                      <td>${(k.scopes || []).map((s) => `<span class="v2-pill ${s.includes("execute") || s.includes("write") ? "v2-pill-amber" : "v2-pill-blue"}">${esc(s)}</span>`).join(" ")}</td>
                      <td><span class="v2-pill ${k.active ? "v2-pill-green" : "v2-pill-red"}">${k.active ? "ACTIVE" : "REVOKED"}</span></td>
                      <td>${k.lastUsedAt ? esc(new Date(k.lastUsedAt).toLocaleString()) : "Never"}</td>
                      <td>${k.active && canManage ? `<button type="button" class="v2-btn v2-btn-danger v2-btn-sm" data-rev-key="${esc(k.id)}">Revoke</button>` : "—"}</td>
                    </tr>`
                  )
                  .join("")
              : `<tr><td colspan="6" class="v2-desc">No API keys issued yet.</td></tr>`
          }</tbody>
        </table></div>
      </section>
    </div>`;

    canvas.querySelector("#v2-demo-switch")?.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = "Switching…";
      try {
        await setDemoData(!v2.demoData);
      } catch (err) {
        btn.disabled = false;
        btn.textContent = `${v2.demoData ? "Use workspace data" : "Use sample data"}`;
        toast(err.message, true);
      }
    });

    canvas.querySelector("#v2-toggle-new-key")?.addEventListener("click", () => {
      showKeyCreate = !showKeyCreate;
      paint();
    });

    canvas.querySelector("#v2-key-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const form = e.target;
      const scopes = [...form.querySelectorAll('input[name="scope"]:checked')].map((el) => el.value);
      if (!scopes.length) return toast("Select at least one scope.", true);
      try {
        const res = await api("/api/billing/api-keys", {
          method: "POST",
          body: JSON.stringify({
            name: form.elements.name.value.trim(),
            expiresInDays: Number(form.elements.expiresInDays.value) || 90,
            scopes
          })
        });
        toast("API key generated. Copy it now—shown only once.");
        showKeyCreate = false;
        data = await api("/api/billing/me");
        keys.splice(0, keys.length, ...(data.apiKeys || []));
        paint();
        const rev = canvas.querySelector("#v2-key-reveal");
        if (rev) {
          rev.innerHTML = `<div class="v2-banner v2-banner-brand" style="margin-bottom:12px;flex-direction:column;align-items:flex-start">
            <strong>New API Key (copy now — shown once):</strong>
            <code>${esc(res.rawKey)}</code>
          </div>`;
        }
      } catch (err) {
        toast(err.message, true);
      }
    });

    canvas.querySelectorAll("[data-rev-key]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await api(`/api/billing/api-keys/${encodeURIComponent(btn.dataset.revKey)}`, { method: "DELETE" });
          toast("API key revoked.");
          void renderPlan(canvas);
        } catch (err) {
          toast(err.message, true);
        }
      });
    });
  }

  paint();
}
