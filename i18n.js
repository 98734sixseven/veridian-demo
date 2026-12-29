/**
 * Veridian Enterprise Edition — Bilingual UI Dictionary (English & Deutsch)
 */
const DICT = {
  en: {
    nav: {
      overview: "Executive Overview",
      catalog: "Catalog, RLS & Write-Back",
      sqllab: "SQL Lab (DuckDB v2)",
      analysis: "Analysis & Formulas",
      analyst: "AI Analyst",
      reports: "Dashboards & Reports",
      delivery: "Subscriptions & Inbox",
      metrics: "Metrics & Alerts",
      connectors: "Connectors & CSV Upload",
      jobs: "Jobs & Reloads",
      datahub: "Notebooks, Transforms & SDKs",
      apps: "Workflows & App Builder",
      operations: "Operations, Map & Cases",
      copilot: "Copilot AI, RAG & Agents",
      control: "Control, GDPR & Fleet IT",
      plan: "My Plan & API Keys"
    },
    tabs: {
      overview: ["Executive Overview", "Unified European operations, live data pipelines, and governed BI"],
      catalog: ["Data Catalog, Governance & Write-Back", "Column profiling, PII masking, Row-Level Security, BI lineage, SLAs & write-back tables"],
      sqllab: ["SQL Lab (DuckDB v2)", "Parameterized analytical SQL, query history, Excel export, materialized views & live federation"],
      analysis: ["Semantic Studio & Formulas", "Governed measures, formulas, multi-hop joins, relative/fiscal calendars & 2D pivots"],
      analyst: ["AI Analyst", "Natural-language KPI comparisons, root-cause drivers, forecasts & record drill-through"],
      reports: ["Dashboards & Reports", "Multi-page 12-column dashboards, 20+ visualizations, XLSX/PDF export & signed embeds"],
      delivery: ["Subscriptions & Inbox", "Hourly, daily, weekly & monthly report schedules with Email, Slack, Teams & Webhooks"],
      metrics: ["Metrics & Alerts", "Proactive KPI threshold monitors with snooze, revision tracking & channel routing"],
      connectors: ["Data Sources & Connectors", "Connect 166+ warehouses, ERPs, SaaS APIs, security logs, healthcare feeds, or custom REST/GraphQL"],
      jobs: ["Jobs & Reloads", "Schedule and monitor chained data reloads, transforms, workflows, and SLAs"],
      datahub: ["Notebooks, Transforms & SDKs", "Collaborative SQL/Python notebooks, versioned transforms, SLAs & SDKs"],
      apps: ["Workflows & App Builder", "Visual workflow automation and internal business apps"],
      operations: ["Operations, Map & Cases", "Live European site & supply chain map, business directory, and incident cases"],
      copilot: ["Copilot AI, RAG & Agents", "Grounded business AI assistant, PDF/image OCR semantic search, and approval queue"],
      control: ["Control, GDPR & Fleet IT", "Access policies, secrets vault, GDPR erasure, staging bundles & fleet orchestration"],
      plan: ["My Plan & API Keys", "View your active Veridian EU Cloud subscription, API usage, and tenant API keys"]
    },
    ui: {
      activeRole: "Active Role",
      refreshData: "Refresh",
      sovereignBadge: "Veridian EU Cloud • Managed SaaS",
      roleDirector: "VP of Operations",
      roleAnalyst: "Supply Chain Analyst",
      roleDpo: "Data Protection Officer",
      roleContractor: "External Partner",
      askBtn: "Ask Data AI",
      mapOntologyTitle: "Map Imported Dataset to Business Entities (Ontology)",
      mapOntologyDesc: "Turn any uploaded CSV or synced connector dataset into searchable business records & map pins",
      mapOntologyBtn: "Map Dataset to Business Model",
      bundleTitle: "Staging → Production Promotion Bundle",
      bundleDesc: "Export all BI measures, dashboards, RLS policies, connectors, workflows & apps as a portable JSON bundle",
      promoteTitle: "Staging → Production Promotion Bundle",
      promoteDesc: "Export all BI measures, dashboards, RLS policies, connectors, workflows & apps as a portable JSON bundle",
      exportBundleBtn: "Download Staging Bundle (.json)",
      importBundleBtn: "Import Production Bundle (.json)",
      mapTileTitle: "Operations Map Tile Provider",
      mapTileDesc: "Default uses OpenStreetMap. Point to your company's self-hosted EU tile server for air-gapped deployments.",
      saveTileBtn: "Save Map Config",
      saveMapBtn: "Save Map Config"
    }
  },
  de: {
    nav: {
      overview: "Executive Übersicht",
      catalog: "Katalog, RLS & Write-Back",
      sqllab: "SQL-Labor (DuckDB v2)",
      analysis: "Analyse & Formeln",
      analyst: "KI-Analyst",
      reports: "Dashboards & Berichte",
      delivery: "Abonnements & Postfach",
      metrics: "Kennzahlen & Alarme",
      connectors: "Datenquellen & CSV-Upload",
      jobs: "Jobs & Reloads",
      datahub: "Notebooks, Transforms & SDKs",
      apps: "Workflows & App-Builder",
      operations: "Betrieb, Karte & Fälle",
      copilot: "Copilot KI, RAG & Agenten",
      control: "Steuerung, DSGVO & Flotten-IT",
      plan: "Mein Tarif & API-Keys"
    },
    tabs: {
      overview: ["Executive Übersicht", "Einheitlicher europäischer Betrieb, Live-Datenpipelines und souveräne BI"],
      catalog: ["Datenkatalog, Governance & Write-Back", "Spalten-Profiling, PII-Maskierung, Row-Level Security, BI-Lineage, SLAs & Write-Back"],
      sqllab: ["SQL-Labor (DuckDB v2)", "Parametrisiertes analytisches SQL, Verlauf, Excel-Export, Views & Föderation"],
      analysis: ["Semantik-Studio & Formeln", "Gesteuerte Kennzahlen, Formeln, Multi-Hop-Joins, relative/Fiskalkalender & Pivots"],
      analyst: ["KI-Analyst", "Natürlichsprachliche KPI-Vergleiche, Treiberanalyse, Prognosen & Belegprüfung"],
      reports: ["Dashboards & Berichte", "Mehrseitige 12-Spalten-Dashboards, 20+ Diagramme, XLSX/PDF-Export & Embeds"],
      delivery: ["Abonnements & Postfach", "Stündliche, tägliche, wöchentliche & monatliche Berichtsverteilung per E-Mail, Slack & Teams"],
      metrics: ["Kennzahlen & Alarme", "Proaktive KPI-Schwellenwerte mit Schlummerfunktion & Kanal-Routing"],
      connectors: ["Datenquellen & Konnektoren", "Verbinden Sie 166+ Warehouses, ERP-, SaaS-, Security- & Healthcare-Systeme oder laden Sie CSVs hoch"],
      jobs: ["Jobs & Reloads", "Verkettete Daten-Reloads, Transforms, Workflows & SLAs per Cron planen und überwachen"],
      datahub: ["Notebooks, Transforms & SDKs", "Kollaborative SQL/Python-Notebooks, versionierte Transforms, SLAs & SDKs"],
      apps: ["Workflows & App-Builder", "Visuelle Workflow-Automatisierung und interne Business-Apps"],
      operations: ["Betrieb, Karte & Fälle", "Europäische Standort- und Lieferkettenkarte, Geschäftsverzeichnis und Vorfälle"],
      copilot: ["Copilot KI, RAG & Agenten", "Unternehmens-KI-Assistent, PDF/Bild-OCR-Suche und Genehmigungs-Warteschlange"],
      control: ["Steuerung, DSGVO & Flotten-IT", "Zugriffsrichtlinien, Tresor, DSGVO-Löschung, Promotion-Bundles & Flotten-IT"],
      plan: ["Mein Tarif & API-Keys", "Aktueller Veridian EU Cloud Tarif, API-Kontingent und Workspace-API-Schlüssel"]
    },
    ui: {
      activeRole: "Aktive Rolle",
      refreshData: "Aktualisieren",
      sovereignBadge: "Veridian EU Cloud • Managed SaaS",
      roleDirector: "VP Operations",
      roleAnalyst: "Supply-Chain-Analyst",
      roleDpo: "Datenschutzbeauftragter",
      roleContractor: "Externer Partner",
      askBtn: "Daten-KI fragen",
      mapOntologyTitle: "Importierten Datensatz auf Geschäftsobjekte abbilden (Ontologie)",
      mapOntologyDesc: "Verwandeln Sie hochgeladene CSVs oder Konnektor-Daten in durchsuchbare Geschäftsobjekte & Kartenpunkte",
      mapOntologyBtn: "Datensatz auf Geschäftsmodell abbilden",
      bundleTitle: "Staging → Produktion Promotion-Bundle",
      bundleDesc: "Exportieren Sie alle BI-Kennzahlen, Berichte, RLS-Regeln, Konnektoren & Workflows als JSON-Bundle",
      promoteTitle: "Staging → Produktion Promotion-Bundle",
      promoteDesc: "Exportieren Sie alle BI-Kennzahlen, Berichte, RLS-Regeln, Konnektoren & Workflows als JSON-Bundle",
      exportBundleBtn: "Staging-Bundle herunterladen (.json)",
      importBundleBtn: "Produktions-Bundle importieren (.json)",
      mapTileTitle: "Kartenkachel-Server (Operations Map)",
      mapTileDesc: "Standardmäßig OpenStreetMap. Für Air-Gapped-Betriebe eigenen EU-Kachelserver angeben.",
      saveTileBtn: "Kartenkonfiguration speichern",
      saveMapBtn: "Kartenkonfiguration speichern"
    }
  }
};

let currentLang = localStorage.getItem("veridian_lang") === "de" ? "de" : "en";

export function getLang() {
  return currentLang;
}

export function setLang(lang) {
  currentLang = lang === "de" ? "de" : "en";
  localStorage.setItem("veridian_lang", currentLang);
}

export function t(section, key) {
  return DICT[currentLang]?.[section]?.[key] ?? DICT.en?.[section]?.[key] ?? key;
}
