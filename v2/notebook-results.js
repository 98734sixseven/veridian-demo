import { esc } from "./core.js";

export function download(data, type, filename) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([data], { type }));
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

const show = value => value == null ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
function csv(value) {
  let text = show(value);
  if (typeof value === "string" && /^\s*[=+\-@]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

function frameView(host, frame) {
  const rows = frame.rows.filter(row => row && typeof row === "object");
  const cols = (frame.columns || Object.keys(rows[0] || {})).map(String);
  const numbers = cols.filter(k => rows.some(r => Number.isFinite(r[k])));
  const options = keys => keys.map(k => `<option>${esc(k)}</option>`).join("");
  host.innerHTML = `<div class="nb-tools">
    <strong>${esc(frame.label || "Result")}</strong><span data-count></span>
    <input class="v2-input" placeholder="Filter rows" aria-label="Filter rows">
    <select class="v2-input" aria-label="Result view"><option>Table</option>${numbers.length ? "<option>Chart</option>" : ""}<option>JSON</option></select>
    <span hidden><select aria-label="Category">${options(cols)}</select> × <select aria-label="Value">${options(numbers)}</select></span>
    <button class="v2-btn v2-btn-sm">CSV</button></div><div class="nb-grid"></div>`;
  const [view, x, y] = host.querySelectorAll("select");
  x.value = cols.find(k => k !== y.value) || cols[0];
  const grid = host.querySelector(".nb-grid");
  const filter = host.querySelector("input");
  let sort = -1, dir = 1, data;
  function paint() {
    const term = filter.value.toLowerCase();
    data = rows.filter(r => !term || cols.some(k => show(r[k]).toLowerCase().includes(term)));
    if (sort >= 0) data.sort((a,b) => {
      const l = a[cols[sort]], r = b[cols[sort]];
      return dir * (Number.isFinite(l) && Number.isFinite(r) ? l-r : show(l).localeCompare(show(r), undefined, { numeric: true }));
    });
    host.querySelector("[data-count]").textContent = `${data.length} of ${frame.totalRows ?? rows.length} rows · ${cols.length} columns`;
    x.parentElement.hidden = view.value !== "Chart";
    if (view.value === "JSON") {
      grid.innerHTML = `<pre class="v2-nb-pre">${esc(JSON.stringify(data, null, 2))}</pre>`;
    } else if (view.value === "Chart") {
      const points = data.filter(r => Number.isFinite(r[y.value])).slice(0, 40);
      const max = Math.max(...points.map(r => Math.abs(r[y.value])), 1e-10);
      grid.innerHTML = `<div class="v2-nb-chart">${points.map(r => `<div class="v2-nb-bar-row">
        <span class="v2-nb-bar-lbl">${esc(show(r[x.value]))}</span>
        <div class="v2-nb-bar-track"><div class="v2-nb-bar-fill" style="width:${Math.abs(r[y.value])/max*100}%;background:${r[y.value]<0?"var(--danger)":"var(--brand)"}"></div></div>
        <span>${esc(r[y.value])}</span></div>`).join("")}${points.length === 40 ? "First 40 numeric rows" : ""}</div>`;
    } else {
      grid.innerHTML = `<table><thead><tr>${cols.map((k,i) => `<th><button data-sort="${i}">${esc(k)} ${sort===i ? dir===1?"↑":"↓":"↕"}<small>${esc(frame.dtypes?.[k])}</small></button></th>`).join("")}</tr></thead>
        <tbody>${data.map(row => `<tr>${cols.map(k => `<td>${row[k] == null ? "<em>null</em>" : esc(show(row[k]))}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
    }
  }
  grid.onclick = e => {
    const button = e.target.closest("[data-sort]");
    if (!button) return;
    const index = Number(button.dataset.sort);
    dir = index === sort ? -dir : 1;
    sort = index;
    paint();
  };
  filter.oninput = paint;
  for (const select of [view,x,y]) select.onchange = paint;
  host.querySelector("button").onclick = () => download(
    [cols, ...data.map(row => cols.map(k => row[k]))].map(row => row.map(csv).join(",")).join("\r\n"),
    "text/csv;charset=utf-8", "result-preview.csv");
  paint();
}

export function results(host, cell) {
  host.replaceChildren();
  if (cell.language === "MARKDOWN" || (!cell.lastStatus && !cell.lastOutput && !cell.richOutputs?.length)) return;
  let outputs = cell.richOutputs;
  if (!Array.isArray(outputs) || !outputs.length) {
    outputs = [{ kind: "text", text: cell.lastOutput }];
    try {
      const parsed = JSON.parse(cell.lastOutput);
      const rows = parsed.rows || parsed;
      if (Array.isArray(rows) && rows[0] && typeof rows[0] === "object") outputs = [{ rows, kind: "dataframe", totalRows: parsed.rowCount }];
    } catch {}
  }
  const error = cell.lastStatus === "ERROR";
  host.innerHTML = `<details open class="v2-nb-output ${error?"is-error":""}">
    <summary class="v2-nb-out-meta ${error?"err":"ok"}">${error?"Error":"Output"} [${esc(cell.executionCount ?? " ")}] ${cell.lastDurationMs ? " · "+esc(cell.lastDurationMs)+" ms":""}</summary></details>`;
  for (const output of outputs) {
    if (!output) continue;
    const el = document.createElement("div");
    host.firstElementChild.append(el);
    if (output.kind === "dataframe" && Array.isArray(output.rows) && (!output.columns || Array.isArray(output.columns))) frameView(el, output);
    else if (output.kind === "image_png" && /^[a-zA-Z0-9+/=]+$/.test(output.imageBase64)) {
      const img = document.createElement("img");
      img.src = "data:image/png;base64," + output.imageBase64;
      img.alt = output.label || "Notebook figure";
      const link = document.createElement("a");
      link.download = "figure.png";
      link.href = img.src;
      link.append(img);
      el.append(link);
    } else el.innerHTML = `<pre class="v2-nb-pre">${esc(output.text || "(no output)")}</pre>`;
  }
}
