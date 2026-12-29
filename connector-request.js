export function connectorRequest(state, config, linkedWorkflowId) {
  const entry = state.connectorCatalog.find(c => c.driver === state.connDriver);
  if (!entry) throw new Error("Choose a supported connector.");
  return {
    name: state.connName.trim(),
    driver: entry.driver,
    targetDatasetId: state.connDatasetId.trim(),
    classification: "INTERNAL",
    jurisdiction: "EU-ALL",
    mergeKeyField: state.connMergeKey?.trim() || entry.defaultMergeKey || "id",
    writeMode: state.connWriteMode || (entry.driver === "ICEBERG" ? "REPLACE_SNAPSHOT" : "UPSERT_MERGE"),
    pollIntervalSec: entry.driver === "INBOUND_WEBHOOK" ? 0 : state.connIntervalSec,
    linkedWorkflowId: linkedWorkflowId || null,
    config
  };
}
