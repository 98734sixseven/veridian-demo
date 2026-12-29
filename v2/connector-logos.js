// Veridian Studio v2 — Complete Company Brand Logo Registry for All Connectors
import { esc } from "./core.js";

/**
 * Multi-tier brand logo resolver:
 * 1. Crisp inline SVG for flagship enterprise brands (zero external dependency)
 * 2. Official Simple Icons SVG (cdn.simpleicons.org)
 * 3. Automatic fallback to official company domain high-res logo (google s2 favicons sz=64)
 * 4. Offline color-coded monogram fallback
 */
const BRAND_MAP = [
  // Databases, Warehouses & Lakehouse
  { match: /postgres|postgis/i, slug: "postgresql", domain: "postgresql.org", color: "#336791", abbr: "PG" },
  { match: /mysql/i, slug: "mysql", domain: "mysql.com", color: "#4479A1", abbr: "My" },
  { match: /mariadb/i, slug: "mariadb", domain: "mariadb.org", color: "#003545", abbr: "MD" },
  { match: /oracle|eloqua/i, domain: "oracle.com", color: "#F80000", abbr: "OR", svg: `<svg viewBox="0 0 24 24" width="24" height="24"><rect x="2" y="7" width="20" height="10" rx="5" fill="none" stroke="#F80000" stroke-width="2.6"/></svg>` },
  { match: /snowflake/i, slug: "snowflake", domain: "snowflake.com", color: "#29B5E8", abbr: "SF" },
  { match: /bigquery/i, slug: "googlebigquery", domain: "cloud.google.com", color: "#4285F4", abbr: "BQ" },
  { match: /clickhouse/i, slug: "clickhouse", domain: "clickhouse.com", color: "#F59E0B", abbr: "CH" },
  { match: /duckdb/i, slug: "duckdb", domain: "duckdb.org", color: "#EAB308", abbr: "DK" },
  { match: /sqlite/i, slug: "sqlite", domain: "sqlite.org", color: "#003B57", abbr: "SL" },
  { match: /mongo/i, slug: "mongodb", domain: "mongodb.com", color: "#47A248", abbr: "MG" },
  { match: /redis/i, slug: "redis", domain: "redis.io", color: "#DC382D", abbr: "RD" },
  { match: /elastic/i, slug: "elasticsearch", domain: "elastic.co", color: "#005571", abbr: "ES" },
  { match: /teradata/i, slug: "teradata", domain: "teradata.com", color: "#F37440", abbr: "TD" },
  { match: /questdb/i, domain: "questdb.io", color: "#D14671", abbr: "QD" },
  { match: /delta_sharing|delta/i, domain: "delta.io", color: "#00ADD8", abbr: "Δ" },

  // Cloud & Ecosystem Suites (AWS, Microsoft, Google, Apple, SAP, Salesforce, Adobe)
  { match: /amazon|redshift|aws|s3|dynamodb|athena/i, domain: "aws.amazon.com", color: "#FF9900", abbr: "AWS", svg: `<svg viewBox="0 0 24 24" width="23" height="23" fill="none"><path d="M4 15.5c4.5 3.2 11.5 3.2 16 0" stroke="#FF9900" stroke-width="2.2" stroke-linecap="round"/><path d="M18 14.5l2.5.8-.9 2.4" stroke="#FF9900" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><text x="12" y="12" text-anchor="middle" font-size="7.5" font-weight="800" fill="#232F3E" font-family="Inter,sans-serif">AWS</text></svg>` },
  { match: /mssql|sql_server|synapse|azure|entra|m365|dynamics|outlook|teams|microsoft|purview|sharepoint|powerbi/i, domain: "microsoft.com", color: "#0078D4", abbr: "MS", svg: `<svg viewBox="0 0 24 24" width="21" height="21"><rect x="2" y="2" width="9" height="9" fill="#F25022"/><rect x="13" y="2" width="9" height="9" fill="#7FBA00"/><rect x="2" y="13" width="9" height="9" fill="#00A4EF"/><rect x="13" y="13" width="9" height="9" fill="#FFB900"/></svg>` },
  { match: /sap|successfactors|s4hana/i, domain: "sap.com", color: "#0FAAFF", abbr: "SAP", svg: `<svg viewBox="0 0 24 24" width="24" height="24"><polygon points="2,6 22,6 16,18 2,18" fill="#0FAAFF"/><text x="9.5" y="14.6" text-anchor="middle" font-size="7.5" font-weight="800" fill="#fff" font-family="Inter,sans-serif">SAP</text></svg>` },
  { match: /salesforce/i, domain: "salesforce.com", color: "#00A1E0", abbr: "SF", svg: `<svg viewBox="0 0 24 24" width="24" height="24"><path d="M6.5 18h10.8a4.2 4.2 0 0 0 .8-8.3A5.5 5.5 0 0 0 7.6 8.2 4.4 4.4 0 0 0 6.5 18z" fill="#00A1E0"/></svg>` },
  { match: /adobe|magento/i, domain: "adobe.com", color: "#FA0F00", abbr: "AD", svg: `<svg viewBox="0 0 24 24" width="21" height="21"><polygon points="3,4 10,4 3,20" fill="#FA0F00"/><polygon points="21,4 14,4 21,20" fill="#FA0F00"/><polygon points="12,10 16,20 13,20 11.7,16.5 9.2,16.5" fill="#FA0F00"/></svg>` },
  { match: /apple/i, slug: "apple", domain: "apple.com", color: "#111827", abbr: "AP" },
  { match: /google_sheets/i, slug: "googlesheets", domain: "sheets.google.com", color: "#34A853", abbr: "GS" },
  { match: /google_drive/i, slug: "googledrive", domain: "drive.google.com", color: "#4285F4", abbr: "GD" },
  { match: /gmail/i, slug: "gmail", domain: "mail.google.com", color: "#EA4335", abbr: "GM" },
  { match: /google_analytics/i, slug: "googleanalytics", domain: "analytics.google.com", color: "#E37400", abbr: "GA" },
  { match: /google_ads/i, slug: "googleads", domain: "ads.google.com", color: "#4285F4", abbr: "AD" },
  { match: /google_search/i, slug: "googlesearchconsole", domain: "search.google.com", color: "#458CF5", abbr: "SC" },
  { match: /google_business|google_marketing|google_workspace|google_cloud|gcs/i, slug: "google", domain: "google.com", color: "#4285F4", abbr: "G" },

  // AI & Developer Platforms
  { match: /openai/i, domain: "openai.com", color: "#10A37F", abbr: "AI", svg: `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="#10A37F" stroke-width="1.9"><circle cx="12" cy="12" r="8"/><path d="M12 4v16M5.1 8l13.8 8M18.9 8L5.1 16"/></svg>` },
  { match: /anthropic/i, slug: "anthropic", domain: "anthropic.com", color: "#D97757", abbr: "AN" },
  { match: /anysphere|cursor/i, domain: "cursor.com", color: "#0F172A", abbr: "CU" },
  { match: /github/i, slug: "github", domain: "github.com", color: "#181717", abbr: "GH" },
  { match: /gitlab/i, slug: "gitlab", domain: "gitlab.com", color: "#FC6D26", abbr: "GL" },
  { match: /linear/i, slug: "linear", domain: "linear.app", color: "#5E6AD2", abbr: "LN" },
  { match: /jira/i, slug: "jira", domain: "atlassian.com", color: "#0052CC", abbr: "JR" },
  { match: /confluence|atlassian/i, slug: "confluence", domain: "atlassian.com", color: "#172B4D", abbr: "CF" },
  { match: /pagerduty/i, slug: "pagerduty", domain: "pagerduty.com", color: "#06AC38", abbr: "PD" },
  { match: /rootly/i, domain: "rootly.com", color: "#5B21B6", abbr: "RT" },
  { match: /cribl/i, domain: "cribl.io", color: "#00A98F", abbr: "CR" },
  { match: /celigo/i, domain: "celigo.com", color: "#0066FF", abbr: "CL" },
  { match: /collibra/i, domain: "collibra.com", color: "#00A79D", abbr: "CB" },
  { match: /palantir/i, slug: "palantir", domain: "palantir.com", color: "#101113", abbr: "PL" },

  // CRM, ERP, HR & Finance
  { match: /workday/i, domain: "workday.com", color: "#005CB9", abbr: "WD", svg: `<svg viewBox="0 0 24 24" width="22" height="22" fill="none"><path d="M5 10a7 7 0 0 1 14 0" stroke="#F68D2E" stroke-width="2.6" stroke-linecap="round"/><path d="M6 13l2 6 4-4 4 4 2-6" stroke="#005CB9" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>` },
  { match: /hubspot/i, slug: "hubspot", domain: "hubspot.com", color: "#FF7A59", abbr: "HS" },
  { match: /servicenow/i, domain: "servicenow.com", color: "#293E40", abbr: "SN", svg: `<svg viewBox="0 0 24 24" width="22" height="22"><circle cx="12" cy="12" r="9" fill="#293E40"/><circle cx="12" cy="12" r="4.5" fill="#81B5A1"/></svg>` },
  { match: /zoho/i, slug: "zoho", domain: "zoho.com", color: "#E42527", abbr: "ZH" },
  { match: /zendesk/i, slug: "zendesk", domain: "zendesk.com", color: "#03363D", abbr: "ZD" },
  { match: /bamboohr/i, domain: "bamboohr.com", color: "#73C41D", abbr: "BH" },
  { match: /netsuite/i, domain: "netsuite.com", color: "#12558A", abbr: "NS" },
  { match: /exact_online/i, domain: "exact.com", color: "#E60000", abbr: "EX" },
  { match: /anaplan/i, domain: "anaplan.com", color: "#0B2265", abbr: "AP" },
  { match: /workiva/i, domain: "workiva.com", color: "#2ECC71", abbr: "WK" },
  { match: /onestream/i, domain: "onestream.com", color: "#0055A5", abbr: "OS" },
  { match: /zip_procurement/i, domain: "ziphq.com", color: "#111827", abbr: "ZP" },
  { match: /stripe/i, slug: "stripe", domain: "stripe.com", color: "#635BFF", abbr: "ST" },
  { match: /shopify/i, slug: "shopify", domain: "shopify.com", color: "#7AB55C", abbr: "SH" },
  { match: /woocommerce/i, slug: "woocommerce", domain: "woocommerce.com", color: "#96588A", abbr: "WC" },
  { match: /quickbooks/i, slug: "quickbooks", domain: "quickbooks.intuit.com", color: "#2CA01C", abbr: "QB" },
  { match: /xero/i, slug: "xero", domain: "xero.com", color: "#13B5EA", abbr: "XR" },
  { match: /paypal/i, slug: "paypal", domain: "paypal.com", color: "#003087", abbr: "PP" },
  { match: /braintree/i, slug: "braintree", domain: "braintreepayments.com", color: "#000000", abbr: "BT" },
  { match: /square/i, slug: "square", domain: "squareup.com", color: "#000000", abbr: "SQ" },

  // Productivity, Content & Collaboration
  { match: /slack/i, domain: "slack.com", color: "#4A154B", abbr: "SL", svg: `<svg viewBox="0 0 24 24" width="21" height="21"><rect x="3" y="9" width="6" height="3" rx="1.5" fill="#36C5F0"/><rect x="9" y="3" width="3" height="6" rx="1.5" fill="#2EB67D"/><rect x="15" y="12" width="6" height="3" rx="1.5" fill="#ECB22E"/><rect x="12" y="15" width="3" height="6" rx="1.5" fill="#E01E5A"/></svg>` },
  { match: /notion/i, slug: "notion", domain: "notion.so", color: "#000000", abbr: "NT" },
  { match: /asana/i, slug: "asana", domain: "asana.com", color: "#F06A6A", abbr: "AS" },
  { match: /monday/i, domain: "monday.com", color: "#FF3D57", abbr: "MN" },
  { match: /smartsheet/i, domain: "smartsheet.com", color: "#0073EA", abbr: "SS" },
  { match: /aha\b/i, domain: "aha.io", color: "#0073CF", abbr: "AH" },
  { match: /productboard/i, domain: "productboard.com", color: "#FFCE00", abbr: "PB" },
  { match: /clockify/i, slug: "clockify", domain: "clockify.me", color: "#03A9F4", abbr: "CK" },
  { match: /actitime/i, domain: "actitime.com", color: "#2563EB", abbr: "AT" },
  { match: /teamdesk/i, domain: "teamdesk.net", color: "#0D9488", abbr: "TD" },
  { match: /aircall/i, domain: "aircall.io", color: "#00B388", abbr: "AC" },
  { match: /contentful/i, slug: "contentful", domain: "contentful.com", color: "#2478CC", abbr: "CT" },
  { match: /wordpress/i, slug: "wordpress", domain: "wordpress.org", color: "#21759B", abbr: "WP" },
  { match: /youtube/i, slug: "youtube", domain: "youtube.com", color: "#FF0000", abbr: "YT" },
  { match: /vimeo/i, slug: "vimeo", domain: "vimeo.com", color: "#1AB7EA", abbr: "VM" },
  { match: /typeform/i, slug: "typeform", domain: "typeform.com", color: "#262627", abbr: "TF" },
  { match: /box/i, slug: "box", domain: "box.com", color: "#0061D5", abbr: "BX" },

  // Marketing, Ads & Product Analytics
  { match: /meta|facebook|instagram/i, slug: "meta", domain: "meta.com", color: "#0467DF", abbr: "MT" },
  { match: /linkedin/i, domain: "linkedin.com", color: "#0A66C2", abbr: "in", svg: `<svg viewBox="0 0 24 24" width="21" height="21"><rect x="2" y="2" width="20" height="20" rx="4" fill="#0A66C2"/><text x="12" y="16.5" text-anchor="middle" font-size="13" font-weight="800" fill="#fff" font-family="Inter,sans-serif">in</text></svg>` },
  { match: /tiktok/i, slug: "tiktok", domain: "tiktok.com", color: "#000000", abbr: "TT" },
  { match: /reddit/i, slug: "reddit", domain: "reddit.com", color: "#FF4500", abbr: "RD" },
  { match: /pinterest/i, slug: "pinterest", domain: "pinterest.com", color: "#BD081C", abbr: "PN" },
  { match: /snapchat/i, slug: "snapchat", domain: "snapchat.com", color: "#FACC15", abbr: "SC" },
  { match: /spotify/i, slug: "spotify", domain: "spotify.com", color: "#1DB954", abbr: "SP" },
  { match: /taboola/i, domain: "taboola.com", color: "#004B8D", abbr: "TB" },
  { match: /criteo/i, domain: "criteo.com", color: "#F48120", abbr: "CR" },
  { match: /klaviyo/i, domain: "klaviyo.com", color: "#111827", abbr: "KL" },
  { match: /activecampaign/i, domain: "activecampaign.com", color: "#356AE6", abbr: "AC" },
  { match: /brevo/i, slug: "brevo", domain: "brevo.com", color: "#0B996E", abbr: "BR" },
  { match: /mailchimp/i, slug: "mailchimp", domain: "mailchimp.com", color: "#FFE01B", abbr: "MC" },
  { match: /mailgun/i, slug: "mailgun", domain: "mailgun.com", color: "#F06B66", abbr: "MG" },
  { match: /sendgrid/i, domain: "sendgrid.com", color: "#1A82E2", abbr: "SG" },
  { match: /twilio/i, domain: "twilio.com", color: "#F22F46", abbr: "TW" },
  { match: /marketo/i, domain: "marketo.com", color: "#5C4C9F", abbr: "MK" },
  { match: /mixpanel/i, slug: "mixpanel", domain: "mixpanel.com", color: "#7856FF", abbr: "MP" },
  { match: /amplitude/i, domain: "amplitude.com", color: "#1E61F0", abbr: "AM" },
  { match: /pendo/i, slug: "pendo", domain: "pendo.io", color: "#EC2059", abbr: "PN" },
  { match: /appsflyer/i, domain: "appsflyer.com", color: "#00C3FF", abbr: "AF" },
  { match: /appfigures/i, domain: "appfigures.com", color: "#16A34A", abbr: "AF" },
  { match: /surveymonkey/i, slug: "surveymonkey", domain: "surveymonkey.com", color: "#00BF6F", abbr: "SM" },
  { match: /qualtrics/i, domain: "qualtrics.com", color: "#00B4EF", abbr: "QT" },

  // Security, Industrial, Life Sciences & Streaming
  { match: /okta/i, slug: "okta", domain: "okta.com", color: "#007DC1", abbr: "OK" },
  { match: /crowdstrike/i, domain: "crowdstrike.com", color: "#E01F26", abbr: "CS" },
  { match: /sentinelone/i, slug: "sentinelone", domain: "sentinelone.com", color: "#6B0AEA", abbr: "S1" },
  { match: /onepassword|1password/i, slug: "1password", domain: "1password.com", color: "#0094F5", abbr: "1P" },
  { match: /wiz/i, domain: "wiz.io", color: "#0054FF", abbr: "WZ" },
  { match: /akamai/i, slug: "akamai", domain: "akamai.com", color: "#0096D6", abbr: "AK" },
  { match: /netskope/i, domain: "netskope.com", color: "#00A9CE", abbr: "NS" },
  { match: /strac/i, domain: "strac.io", color: "#2563EB", abbr: "ST" },
  { match: /verkada/i, domain: "verkada.com", color: "#111827", abbr: "VK" },
  { match: /cloudflare/i, slug: "cloudflare", domain: "cloudflare.com", color: "#F38020", abbr: "CF" },
  { match: /datadog/i, slug: "datadog", domain: "datadoghq.com", color: "#632CA6", abbr: "DD" },
  { match: /veeva/i, domain: "veeva.com", color: "#F68B1F", abbr: "VV" },
  { match: /remberg/i, domain: "remberg.de", color: "#0F766E", abbr: "RB" },
  { match: /osi_pi/i, domain: "aveva.com", color: "#4C1D95", abbr: "PI" },
  { match: /osdu|adme/i, domain: "osduforum.org", color: "#0369A1", abbr: "OS" },
  { match: /fhir|hl7|dicom/i, color: "#DC2626", abbr: "HL7", svg: `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="#DC2626" stroke-width="2.4" stroke-linecap="round"><path d="M12 4v16M4 12h16"/></svg>` },
  { match: /kafka/i, slug: "apachekafka", domain: "kafka.apache.org", color: "#231F20", abbr: "KF" },
  { match: /mqtt/i, slug: "mqtt", domain: "mqtt.org", color: "#660066", abbr: "MQ" },
  { match: /rabbitmq|amqp/i, slug: "rabbitmq", domain: "rabbitmq.com", color: "#FF6600", abbr: "RM" },
  { match: /sftp|ftp|http|rest|webhook|graphql|odata|custom_api|csv|json/i, color: "#047857", abbr: "API", svg: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#047857" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>` }
];

export function resolveConnectorBrand(driver = "", name = "") {
  const hay = `${driver} ${name}`;
  for (const entry of BRAND_MAP) {
    if (entry.match.test(hay)) return entry;
  }
  const letters = (name || driver || "DS")
    .replace(/[^A-Za-z0-9 ]/g, " ")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("") || "DS";
  return { color: "#334155", abbr: letters };
}

export function renderConnectorLogoHtml(driver, name, size = 36) {
  const b = resolveConnectorBrand(driver, name);
  const hex = (b.color || "#334155").replace("#", "");
  const imgSize = Math.round(size * 0.62);

  if (b.svg) {
    return `<span class="ds-logo-box" style="width:${size}px;height:${size}px" title="${esc(name || driver)}">${b.svg}</span>`;
  }

  const primarySrc = b.slug
    ? `https://cdn.simpleicons.org/${encodeURIComponent(b.slug)}/${encodeURIComponent(hex)}`
    : b.domain
    ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(b.domain)}&sz=64`
    : "";

  const fallbackSrc =
    b.slug && b.domain
      ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(b.domain)}&sz=64`
      : "";

  if (primarySrc) {
    const onErr = fallbackSrc
      ? `if(!this.dataset.fb){this.dataset.fb='1';this.src='${fallbackSrc}';}else{this.style.display='none';this.nextElementSibling.style.display='flex';}`
      : `this.style.display='none';this.nextElementSibling.style.display='flex';`;
    return `<span class="ds-logo-box" style="width:${size}px;height:${size}px" title="${esc(name || driver)}">
      <img src="${primarySrc}" alt="${esc(name || driver)}" width="${imgSize}" height="${imgSize}" style="object-fit:contain;border-radius:3px" loading="lazy" onerror="${onErr}" />
      <span class="ds-logo-fallback" style="display:none;background:${esc(b.color)}18;color:${esc(b.color)}">${esc(b.abbr)}</span>
    </span>`;
  }

  return `<span class="ds-logo-box" style="width:${size}px;height:${size}px;background:${esc(b.color)}14;color:${esc(b.color)};font-weight:700;font-size:${Math.round(size * 0.34)}px" title="${esc(name || driver)}">${esc(b.abbr)}</span>`;
}
