import { esc } from "./state.js";

const PALETTE = [
  "#0f766e", "#2563eb", "#0891b2", "#7c3aed", "#d97706",
  "#dc2626", "#059669", "#4f46e5", "#ea580c", "#0284c7"
];

export function formatNumber(value, currency = "") {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "—";
  const num = Number(value);
  if (currency) {
    try {
      return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 2 }).format(num);
    } catch {}
  }
  return new Intl.NumberFormat(undefined, { maximumSignificantDigits: 12 }).format(num);
}

export function exportCsv(filename, rows) {
  const cell = (value) => {
    let text = value === null || value === undefined ? "" : String(value);
    if (/^[\s\uFEFF]*[=+\-@\t\r]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  };
  const blob = new Blob(["\uFEFF" + rows.map((row) => row.map(cell).join(",")).join("\r\n")], {
    type: "text/csv;charset=utf-8"
  });
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement("a"), { href: url, download: filename });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadChartPng(container, filename = "veridian-chart.png") {
  const canvas = container.querySelector("canvas");
  if (!canvas) return false;
  const link = Object.assign(document.createElement("a"), {
    href: canvas.toDataURL("image/png"),
    download: filename
  });
  link.click();
  return true;
}

function calendarTime(label, grain) {
  if (!label) return NaN;
  if (grain === "HOUR") return Date.parse(label.replace(" ", "T") + "Z");
  if (grain === "YEAR") return Date.parse(label.replace(/^FY/, "") + "-01-01T00:00:00Z");
  if (grain === "QUARTER") {
    const m = label.match(/(\d{4})-Q([1-4])/);
    if (m) return Date.parse(`${m[1]}-${String((Number(m[2]) - 1) * 3 + 1).padStart(2, "0")}-01T00:00:00Z`);
  }
  if (grain === "MONTH") return Date.parse(label + "-01T00:00:00Z");
  if (grain === "WEEK") {
    const m = label.match(/(\d{4})-W(\d{2})/);
    if (m) return Date.UTC(Number(m[1]), 0, 1 + (Number(m[2]) - 1) * 7);
  }
  return Date.parse(label.slice(0, 10) + "T00:00:00Z");
}

function nextPeriod(label, grain) {
  const start = calendarTime(label, grain);
  if (!Number.isFinite(start)) return "";
  const date = new Date(start);
  if (grain === "YEAR") return String(date.getUTCFullYear() + 1);
  if (grain === "MONTH") {
    date.setUTCMonth(date.getUTCMonth() + 1);
    return date.toISOString().slice(0, 7);
  }
  date.setUTCDate(date.getUTCDate() + (grain === "WEEK" ? 7 : grain === "QUARTER" ? 92 : 1));
  return date.toISOString().slice(0, 10);
}

function attachCanvasTooltip(canvas, getPoints) {
  let tip = canvas.parentElement?.querySelector(".chart-tooltip");
  if (!tip && canvas.parentElement) {
    canvas.parentElement.style.position = "relative";
    tip = document.createElement("div");
    tip.className = "chart-tooltip hidden";
    canvas.parentElement.appendChild(tip);
  }
  if (!tip) return;
  canvas.onmousemove = (e) => {
    const rect = canvas.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const my = ((e.clientY - rect.top) / rect.height) * canvas.height;
    const pts = getPoints();
    let best = null,
      bestDist = 28;
    for (const p of pts) {
      const d = Math.hypot(p.x - mx, p.y - my);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    if (!best) {
      tip.classList.add("hidden");
      return;
    }
    tip.textContent = best.text;
    tip.classList.remove("hidden");
    tip.style.left = Math.min(rect.width - 170, Math.max(8, e.clientX - rect.left + 12)) + "px";
    tip.style.top = Math.max(4, e.clientY - rect.top - 28) + "px";
  };
  canvas.onmouseleave = () => tip.classList.add("hidden");
}

function renderMarkdownHtml(md) {
  return esc(md || "")
    .replace(/^### (.+)$/gm, "<h4>$1</h4>")
    .replace(/^## (.+)$/gm, "<h3>$1</h3>")
    .replace(/^# (.+)$/gm, "<h2>$1</h2>")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/^- (.+)$/gm, "• $1")
    .replace(/\n/g, "<br>");
}

function drawSparklineSvg(points) {
  const valid = (points || []).filter((p) => p.value !== null && Number.isFinite(p.value));
  if (valid.length < 2) return "";
  const w = 130, h = 30;
  const vals = valid.map((p) => p.value);
  const min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1;
  const coords = valid
    .map((p, i) => `${((i / (valid.length - 1)) * (w - 4) + 2).toFixed(1)},${(h - 4 - ((p.value - min) / span) * (h - 8)).toFixed(1)}`)
    .join(" ");
  return `<svg class="kpi-sparkline" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-label="Trend sparkline">
    <polyline fill="none" stroke="#0f766e" stroke-width="2" points="${coords}"/>
  </svg>`;
}

function drawLineOrAreaChart(canvas, tile, filled = false) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  const groups = (tile.data?.groups || []).filter((g) => g.label !== null && g.value !== null);
  const forecastPts = tile.forecast?.points || [];
  const anomalyMap = new Map((tile.anomalies || []).map((a) => [a.label, a]));

  if (!groups.length) {
    ctx.fillStyle = "#64748b";
    ctx.font = "13px sans-serif";
    ctx.fillText("No calendar observations.", 20, 40);
    return;
  }

  const allSeries = [
    ...groups.map((g, idx) => ({
      idx,
      label: g.label,
      t: calendarTime(g.label, tile.view?.grain || "MONTH"),
      value: g.value,
      isForecast: false
    })),
    ...forecastPts.map((f, idx) => ({
      idx: groups.length + idx,
      label: f.period,
      t: calendarTime(f.period, tile.view?.grain || "MONTH"),
      value: f.forecast,
      lower95: f.lower95,
      upper95: f.upper95,
      lower80: f.lower80,
      upper80: f.upper80,
      isForecast: true
    }))
  ];

  const useCalendarX = allSeries.every((p) => Number.isFinite(p.t));
  const xs = allSeries.map((p, i) => (useCalendarX ? p.t : i));
  const vals = [
    ...allSeries.map((p) => p.value),
    ...forecastPts.flatMap((f) => [f.lower95 ?? f.lower80, f.upper95 ?? f.upper80]),
    ...(tile.targetValue != null ? [tile.targetValue] : [])
  ].filter((v) => v != null && Number.isFinite(v));

  const minX = Math.min(...xs), maxX = Math.max(...xs);
  let minY = Math.min(...vals), maxY = Math.max(...vals);
  if (minY === maxY) {
    minY -= Math.abs(minY) * 0.1 || 1;
    maxY += Math.abs(maxY) * 0.1 || 1;
  }

  const pad = { l: 58, r: 22, t: 18, b: 32 };
  const plotW = W - pad.l - pad.r;
  const plotH = H - pad.t - pad.b;
  const xPos = (i) => pad.l + (maxX === minX ? plotW / 2 : ((xs[i] - minX) / (maxX - minX)) * plotW);
  const yPos = (v) => pad.t + plotH - ((v - minY) / (maxY - minY)) * plotH;

  // Grid lines
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 1;
  ctx.fillStyle = "#64748b";
  ctx.font = "11px sans-serif";
  for (let i = 0; i <= 4; i++) {
    const val = minY + ((maxY - minY) * i) / 4;
    const py = yPos(val);
    ctx.beginPath();
    ctx.moveTo(pad.l, py);
    ctx.lineTo(W - pad.r, py);
    ctx.stroke();
    ctx.fillText(formatNumber(Number(val.toPrecision(4))), 6, py + 4);
  }

  // Target reference line
  if (tile.targetValue != null && Number.isFinite(tile.targetValue)) {
    const ty = yPos(tile.targetValue);
    ctx.save();
    ctx.strokeStyle = "#d97706";
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(pad.l, ty);
    ctx.lineTo(W - pad.r, ty);
    ctx.stroke();
    ctx.fillStyle = "#b45309";
    ctx.fillText("Target " + formatNumber(tile.targetValue), pad.l + 6, ty - 5);
    ctx.restore();
  }

  // Forecast prediction band
  if (forecastPts.length > 0 && groups.length > 0) {
    const startIdx = groups.length;
    ctx.save();
    ctx.fillStyle = "rgba(37, 99, 235, 0.14)";
    ctx.beginPath();
    ctx.moveTo(xPos(startIdx - 1), yPos(groups[groups.length - 1].value));
    for (let k = 0; k < forecastPts.length; k++) {
      ctx.lineTo(xPos(startIdx + k), yPos(forecastPts[k].upper95 ?? forecastPts[k].upper80));
    }
    for (let k = forecastPts.length - 1; k >= 0; k--) {
      ctx.lineTo(xPos(startIdx + k), yPos(forecastPts[k].lower95 ?? forecastPts[k].lower80));
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Filled area under primary series
  if (filled && groups.length >= 2) {
    ctx.save();
    ctx.fillStyle = "rgba(15, 118, 110, 0.15)";
    ctx.beginPath();
    ctx.moveTo(xPos(0), pad.t + plotH);
    for (let i = 0; i < groups.length; i++) ctx.lineTo(xPos(i), yPos(groups[i].value));
    ctx.lineTo(xPos(groups.length - 1), pad.t + plotH);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Actual line (respecting missing calendar gaps)
  ctx.strokeStyle = "#0f766e";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  let penDown = false;
  for (let i = 0; i < groups.length; i++) {
    const px = xPos(i), py = yPos(groups[i].value);
    const contiguous =
      i === 0 ||
      !useCalendarX ||
      nextPeriod(groups[i - 1].label, tile.view?.grain || "MONTH") === groups[i].label ||
      groups.length <= 2;
    if (!penDown || !contiguous) {
      ctx.moveTo(px, py);
      penDown = true;
    } else {
      ctx.lineTo(px, py);
    }
  }
  ctx.stroke();

  // Forecast dashed line
  if (forecastPts.length > 0 && groups.length > 0) {
    ctx.save();
    ctx.strokeStyle = "#2563eb";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(xPos(groups.length - 1), yPos(groups[groups.length - 1].value));
    for (let k = 0; k < forecastPts.length; k++) {
      ctx.lineTo(xPos(groups.length + k), yPos(forecastPts[k].forecast));
    }
    ctx.stroke();
    ctx.restore();
  }

  // Points + Anomaly highlights + Tooltip hits
  const hitPoints = [];
  for (let i = 0; i < allSeries.length; i++) {
    const p = allSeries[i];
    const px = xPos(i), py = yPos(p.value);
    const anom = !p.isForecast ? anomalyMap.get(p.label) : null;
    ctx.fillStyle = anom ? "#dc2626" : p.isForecast ? "#2563eb" : "#0f766e";
    ctx.beginPath();
    ctx.arc(px, py, anom ? 5.5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    hitPoints.push({
      x: px,
      y: py,
      text: `${p.label}: ${formatNumber(p.value, tile.currency)}${tile.unit ? " " + tile.unit : ""}${p.isForecast ? " (Forecast)" : ""}${anom ? ` · Anomaly z=${anom.zScore}` : ""}`
    });
  }

  // X-axis labels
  ctx.fillStyle = "#475569";
  ctx.font = "10.5px sans-serif";
  const step = Math.max(1, Math.ceil(allSeries.length / 7));
  for (let i = 0; i < allSeries.length; i += step) {
    ctx.fillText(allSeries[i].label, Math.max(pad.l, xPos(i) - 24), H - 10);
  }

  attachCanvasTooltip(canvas, () => hitPoints);
}

function drawDonutOrPie(canvas, tile, donut = true) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  const groups = (tile.data?.groups || []).filter((g) => g.value !== null && g.value > 0).slice(0, 12);
  const total = groups.reduce((s, g) => s + g.value, 0);
  if (!total) {
    ctx.fillStyle = "#64748b";
    ctx.fillText("No positive values to chart.", 20, 40);
    return;
  }
  const cx = Math.min(W * 0.36, 170), cy = H / 2, r = Math.min(cx - 18, cy - 18);
  let angle = -Math.PI / 2;
  const hits = [];

  groups.forEach((g, idx) => {
    const slice = (g.value / total) * Math.PI * 2;
    ctx.fillStyle = PALETTE[idx % PALETTE.length];
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, angle, angle + slice);
    ctx.closePath();
    ctx.fill();
    const mid = angle + slice / 2;
    hits.push({
      x: cx + Math.cos(mid) * r * 0.68,
      y: cy + Math.sin(mid) * r * 0.68,
      text: `${g.label ?? "(Missing)"}: ${formatNumber(g.value, tile.currency)} (${((g.value / total) * 100).toFixed(1)}%)`
    });
    angle += slice;
  });

  if (donut) {
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.56, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 14px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(formatNumber(total, tile.currency), cx, cy + 5);
    ctx.textAlign = "left";
  }

  // Right-side legend
  const lx = cx + r + 26;
  ctx.font = "11.5px sans-serif";
  groups.slice(0, 9).forEach((g, idx) => {
    const ly = 24 + idx * 20;
    ctx.fillStyle = PALETTE[idx % PALETTE.length];
    ctx.fillRect(lx, ly - 9, 10, 10);
    ctx.fillStyle = "#0f172a";
    ctx.fillText(`${String(g.label ?? "(Missing)").slice(0, 18)} (${((g.value / total) * 100).toFixed(1)}%)`, lx + 16, ly);
  });

  attachCanvasTooltip(canvas, () => hits);
}

function drawWaterfallChart(canvas, tile) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  const groups = (tile.data?.groups || []).filter((g) => g.value !== null).slice(0, 15);
  if (!groups.length) return;

  let running = 0;
  const bars = groups.map((g) => {
    const start = running;
    running += g.value;
    return { label: g.label ?? "(Missing)", start, end: running, delta: g.value, isTotal: false };
  });
  bars.push({ label: "Total", start: 0, end: running, delta: running, isTotal: true });

  const allY = bars.flatMap((b) => [b.start, b.end, 0]);
  const minY = Math.min(...allY), maxY = Math.max(...allY), span = maxY - minY || 1;
  const pad = { l: 54, r: 16, t: 20, b: 36 };
  const plotW = W - pad.l - pad.r, plotH = H - pad.t - pad.b;
  const yPos = (v) => pad.t + plotH - ((v - minY) / span) * plotH;
  const slotW = plotW / bars.length;
  const barW = Math.max(12, slotW * 0.62);
  const hits = [];

  // Zero line
  ctx.strokeStyle = "#94a3b8";
  ctx.beginPath();
  ctx.moveTo(pad.l, yPos(0));
  ctx.lineTo(W - pad.r, yPos(0));
  ctx.stroke();

  bars.forEach((b, i) => {
    const x = pad.l + i * slotW + (slotW - barW) / 2;
    const y1 = yPos(Math.max(b.start, b.end));
    const y2 = yPos(Math.min(b.start, b.end));
    ctx.fillStyle = b.isTotal ? "#0f766e" : b.delta >= 0 ? "#16a34a" : "#dc2626";
    ctx.fillRect(x, y1, barW, Math.max(2, y2 - y1));
    ctx.fillStyle = "#334155";
    ctx.font = "10px sans-serif";
    ctx.fillText(b.label.slice(0, 10), x, H - 14);
    hits.push({
      x: x + barW / 2,
      y: (y1 + y2) / 2,
      text: `${b.label}: ${b.delta >= 0 && !b.isTotal ? "+" : ""}${formatNumber(b.delta, tile.currency)} (Running: ${formatNumber(b.end, tile.currency)})`
    });
  });
  attachCanvasTooltip(canvas, () => hits);
}

function drawColumnOrComboChart(canvas, tile, isCombo = false) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  const groups = (tile.data?.groups || []).filter((g) => g.value !== null).slice(0, 20);
  if (!groups.length) return;

  const vals = groups.map((g) => g.value);
  const minY = Math.min(0, ...vals), maxY = Math.max(0, ...vals), span = maxY - minY || 1;
  const pad = { l: 54, r: isCombo ? 54 : 18, t: 18, b: 36 };
  const plotW = W - pad.l - pad.r, plotH = H - pad.t - pad.b;
  const yPos = (v) => pad.t + plotH - ((v - minY) / span) * plotH;
  const slotW = plotW / groups.length;
  const barW = Math.max(10, slotW * 0.62);
  const hits = [];

  groups.forEach((g, i) => {
    const x = pad.l + i * slotW + (slotW - barW) / 2;
    const y0 = yPos(0), yv = yPos(g.value);
    ctx.fillStyle = "#0f766e";
    ctx.fillRect(x, Math.min(y0, yv), barW, Math.max(2, Math.abs(yv - y0)));
    ctx.fillStyle = "#475569";
    ctx.font = "10px sans-serif";
    ctx.fillText(String(g.label ?? "").slice(0, 9), x, H - 14);
    hits.push({ x: x + barW / 2, y: yv, text: `${g.label ?? "(Missing)"}: ${formatNumber(g.value, tile.currency)}` });
  });

  if (isCombo && tile.secondaryData?.groups?.length) {
    const secMap = new Map(tile.secondaryData.groups.map((g) => [g.label, g.value]));
    const secVals = groups.map((g) => secMap.get(g.label)).filter((v) => v != null);
    if (secVals.length) {
      const sMin = Math.min(...secVals), sMax = Math.max(...secVals), sSpan = sMax - sMin || 1;
      const syPos = (v) => pad.t + plotH - ((v - sMin) / sSpan) * plotH;
      ctx.strokeStyle = "#2563eb";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      let started = false;
      groups.forEach((g, i) => {
        const sv = secMap.get(g.label);
        if (sv == null) return;
        const cx = pad.l + i * slotW + slotW / 2;
        const cy = syPos(sv);
        if (!started) { ctx.moveTo(cx, cy); started = true; } else ctx.lineTo(cx, cy);
        hits.push({ x: cx, y: cy, text: `${g.label} (${tile.secondaryData.measureName}): ${formatNumber(sv)}` });
      });
      ctx.stroke();
    }
  }
  attachCanvasTooltip(canvas, () => hits);
}

function drawMultiSeriesBarChart(canvas, tile, mode = "STACKED") {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  const mat = tile.data?.matrix;
  if (!mat || !mat.rows.length) {
    drawColumnOrComboChart(canvas, tile, false);
    return;
  }
  const rows = mat.rows.slice(0, 16);
  const seriesCols = mat.columns.slice(0, 10);
  const pad = { l: 54, r: 16, t: 26, b: 34 };
  const plotW = W - pad.l - pad.r, plotH = H - pad.t - pad.b;

  let maxY = 1;
  if (mode === "STACKED_100") {
    maxY = 100;
  } else if (mode === "STACKED") {
    maxY = Math.max(1, ...rows.map((r) => r.cells.reduce((s, c) => s + Math.max(0, c.value || 0), 0)));
  } else {
    maxY = Math.max(1, ...rows.flatMap((r) => r.cells.map((c) => Math.max(0, c.value || 0))));
  }

  const slotW = plotW / rows.length;
  const hits = [];

  // Legend
  ctx.font = "10.5px sans-serif";
  seriesCols.forEach((col, sIdx) => {
    const lx = pad.l + sIdx * 90;
    if (lx < W - 70) {
      ctx.fillStyle = PALETTE[sIdx % PALETTE.length];
      ctx.fillRect(lx, 6, 9, 9);
      ctx.fillStyle = "#334155";
      ctx.fillText(String(col ?? "(Missing)").slice(0, 11), lx + 13, 14);
    }
  });

  rows.forEach((r, rIdx) => {
    const baseX = pad.l + rIdx * slotW;
    const rowSum = r.cells.reduce((s, c) => s + Math.max(0, c.value || 0), 0) || 1;
    let stackY = pad.t + plotH;

    seriesCols.forEach((col, sIdx) => {
      const cell = r.cells[sIdx];
      const raw = Math.max(0, cell?.value || 0);
      const val = mode === "STACKED_100" ? (raw / rowSum) * 100 : raw;
      const barH = (val / maxY) * plotH;
      ctx.fillStyle = PALETTE[sIdx % PALETTE.length];

      if (mode === "GROUPED") {
        const subW = Math.max(4, (slotW * 0.78) / seriesCols.length);
        const x = baseX + slotW * 0.11 + sIdx * subW;
        const y = pad.t + plotH - barH;
        ctx.fillRect(x, y, subW - 1, Math.max(1, barH));
        hits.push({ x: x + subW / 2, y, text: `${r.label} · ${col}: ${formatNumber(raw, tile.currency)}` });
      } else {
        const bw = Math.max(12, slotW * 0.62);
        const x = baseX + (slotW - bw) / 2;
        stackY -= barH;
        ctx.fillRect(x, stackY, bw, Math.max(1, barH));
        hits.push({
          x: x + bw / 2,
          y: stackY + barH / 2,
          text: `${r.label} · ${col}: ${formatNumber(raw, tile.currency)}${mode === "STACKED_100" ? ` (${val.toFixed(1)}%)` : ""}`
        });
      }
    });

    ctx.fillStyle = "#475569";
    ctx.font = "10px sans-serif";
    ctx.fillText(String(r.label ?? "").slice(0, 10), baseX + 6, H - 12);
  });

  attachCanvasTooltip(canvas, () => hits);
}

function drawScatterChart(canvas, tile) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  const groups = (tile.data?.groups || []).filter((g) => g.value !== null);
  if (!groups.length) return;
  const secMap = new Map((tile.secondaryData?.groups || []).map((g) => [g.label, g.value]));

  const pts = groups.map((g) => ({
    label: g.label ?? "(Missing)",
    x: secMap.has(g.label) ? Number(secMap.get(g.label) ?? 0) : g.rows,
    y: g.value,
    r: Math.max(5, Math.min(18, Math.sqrt(g.rows) * 2.2))
  }));
  const minX = Math.min(...pts.map((p) => p.x)), maxX = Math.max(...pts.map((p) => p.x));
  const minY = Math.min(...pts.map((p) => p.y)), maxY = Math.max(...pts.map((p) => p.y));
  const pad = { l: 54, r: 22, t: 18, b: 32 };
  const plotW = W - pad.l - pad.r, plotH = H - pad.t - pad.b;
  const xPos = (v) => pad.l + (maxX === minX ? plotW / 2 : ((v - minX) / (maxX - minX)) * plotW);
  const yPos = (v) => pad.t + plotH - (maxY === minY ? plotH / 2 : ((v - minY) / (maxY - minY)) * plotH);
  const hits = [];

  pts.forEach((p, idx) => {
    const px = xPos(p.x), py = yPos(p.y);
    ctx.fillStyle = PALETTE[idx % PALETTE.length] + "bb";
    ctx.beginPath();
    ctx.arc(px, py, p.r, 0, Math.PI * 2);
    ctx.fill();
    hits.push({ x: px, y: py, text: `${p.label}: X=${formatNumber(p.x)}, Y=${formatNumber(p.y, tile.currency)}` });
  });
  attachCanvasTooltip(canvas, () => hits);
}

function drawGaugeSvg(value, target, unit, currency) {
  const num = value == null ? 0 : Number(value);
  const max = target && target > 0 ? target * 1.25 : Math.max(100, num * 1.25 || 100);
  const pct = Math.max(0, Math.min(1, num / max));
  const angle = -Math.PI + pct * Math.PI;
  const r = 74, cx = 100, cy = 92;
  const x = cx + Math.cos(angle) * r;
  const y = cy + Math.sin(angle) * r;
  const color = target != null ? (num >= target ? "#059669" : num >= target * 0.75 ? "#d97706" : "#dc2626") : "#0f766e";
  return `<div class="gauge-wrap">
    <svg viewBox="0 0 200 115" width="210" height="120">
      <path d="M 26 92 A 74 74 0 0 1 174 92" fill="none" stroke="#e2e8f0" stroke-width="14" stroke-linecap="round"/>
      <path d="M 26 92 A 74 74 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)}" fill="none" stroke="${color}" stroke-width="14" stroke-linecap="round"/>
      <text x="100" y="84" text-anchor="middle" font-size="19" font-weight="700" fill="#0f172a">${esc(formatNumber(value, currency))}</text>
      <text x="100" y="102" text-anchor="middle" font-size="11" fill="#64748b">${esc(target != null ? `Target: ${formatNumber(target, currency)} ${unit || ""}` : unit || "")}</text>
    </svg>
  </div>`;
}

function renderPivotTable(container, tile, actions) {
  const mat = tile.data?.matrix;
  if (!mat || !mat.rows.length) {
    container.innerHTML = `<p class="card-desc">Add a Secondary Group / Pivot Column to render a 2D Pivot Matrix. Showing 1D summary below.</p>`;
    return false;
  }
  const allVals = mat.rows.flatMap((r) => r.cells.map((c) => c.value)).filter((v) => v != null);
  const minV = allVals.length ? Math.min(...allVals) : 0;
  const maxV = allVals.length ? Math.max(...allVals) : 1;
  const span = maxV - minV || 1;
  const isHeat = tile.chart === "HEATMAP" || tile.conditionalFormat === "HEAT";

  const cellStyle = (v) => {
    if (!isHeat || v == null) return "";
    const ratio = Math.max(0, Math.min(1, (v - minV) / span));
    return `background:rgba(15,118,110,${(0.08 + ratio * 0.45).toFixed(2)});font-weight:${ratio > 0.6 ? "700" : "500"}`;
  };

  container.innerHTML = `<div class="table-wrap pivot-table-wrap"><table class="pivot-table">
    <thead><tr>
      <th>${esc(mat.rowField)} \\ ${esc(mat.colField)}</th>
      ${mat.columns.map((c) => `<th>${esc(c ?? "(Missing)")}</th>`).join("")}
      <th>Row Total</th>
    </tr></thead>
    <tbody>
      ${mat.rows
        .map(
          (r) => `<tr>
            <td><strong>${esc(r.label ?? "(Missing)")}</strong></td>
            ${r.cells
              .map(
                (cell) => `<td style="${cellStyle(cell.value)}" ${tile.drillable && cell.rows > 0 ? `class="pivot-drill-cell" data-r="${esc(r.label ?? "")}" data-c="${esc(cell.col ?? "")}" title="Click to inspect ${cell.rows} rows"` : ""}>${esc(formatNumber(cell.value, tile.currency))}</td>`
              )
              .join("")}
            <td class="pivot-total-cell"><strong>${esc(formatNumber(r.total, tile.currency))}</strong></td>
          </tr>`
        )
        .join("")}
    </tbody>
    <tfoot><tr class="pivot-grand-row">
      <td><strong>Column Total</strong></td>
      ${mat.columnTotals.map((c) => `<td><strong>${esc(formatNumber(c.value, tile.currency))}</strong></td>`).join("")}
      <td><strong>${esc(formatNumber(tile.data.value, tile.currency))}</strong></td>
    </tr></tfoot>
  </table></div>`;

  container.querySelectorAll(".pivot-drill-cell").forEach((td) => {
    td.onclick = () =>
      actions.drill?.({
        kind: "GROUP",
        label: td.dataset.r === "" ? null : td.dataset.r,
        secondaryLabel: td.dataset.c === "" ? null : td.dataset.c
      });
  });
  return true;
}

export function mountTileChart(container, tile, actions) {
  if (tile.chart === "MARKDOWN") {
    container.innerHTML = `<div class="markdown-tile">${renderMarkdownHtml(tile.markdown || tile.title)}</div>`;
    return;
  }
  if (tile.chart === "GAUGE") {
    container.innerHTML = drawGaugeSvg(tile.data?.value, tile.targetValue, tile.unit, tile.currency);
    return;
  }
  if (tile.chart === "KPI") {
    const val = tile.data?.value;
    const base = tile.baselineData?.value;
    let deltaHtml = "";
    if (val != null && base != null) {
      const diff = val - base;
      const pct = base === 0 ? null : (diff / Math.abs(base)) * 100;
      const cls = diff >= 0 ? "pill-green" : "pill-red";
      deltaHtml = `<span class="pill ${cls}">${diff >= 0 ? "▲ +" : "▼ "}${formatNumber(diff, tile.currency)}${pct !== null ? ` (${pct >= 0 ? "+" : ""}${pct.toFixed(1)}%)` : ""}</span>`;
    }
    let targetHtml = "";
    if (tile.targetValue != null && val != null && tile.targetValue > 0) {
      const pct = Math.min(100, Math.max(0, (val / tile.targetValue) * 100));
      targetHtml = `<div class="target-bar-wrap"><div class="target-bar-meta"><span>Goal: ${esc(formatNumber(tile.targetValue, tile.currency))}</span><span>${pct.toFixed(0)}%</span></div><div class="report-bar-track"><div class="report-bar-fill" style="width:${pct}%"></div></div></div>`;
    }
    const sparkHtml = tile.sparkline?.length ? drawSparklineSvg(tile.sparkline) : "";
    container.innerHTML = `<div class="kpi-enhanced-extras">${deltaHtml}${sparkHtml}</div>${targetHtml}`;
    return;
  }

  const groups = tile.data?.groups || [];
  if ((tile.chart === "PIVOT" || tile.chart === "HEATMAP") && tile.data?.matrix) {
    if (renderPivotTable(container, tile, actions)) return;
  }

  if (!groups.length) {
    container.innerHTML = `<p class="card-desc">No grouped observations.</p>`;
    return;
  }

  if (tile.chart === "FUNNEL") {
    const sorted = [...groups].filter((g) => g.value != null && g.value > 0).sort((a, b) => b.value - a.value).slice(0, 10);
    const top = sorted[0]?.value || 1;
    container.innerHTML = `<div class="funnel-list">${sorted
      .map((g, i) => {
        const pct = (g.value / top) * 100;
        const stepConv = i > 0 && sorted[i - 1].value ? ((g.value / sorted[i - 1].value) * 100).toFixed(1) + "% conv" : "100%";
        return `<div class="funnel-step">
          <div class="funnel-bar" style="width:${Math.max(18, pct)}%;background:${PALETTE[i % PALETTE.length]}">
            <span>${esc(g.label ?? "(Missing)")}</span><strong>${esc(formatNumber(g.value, tile.currency))}</strong>
          </div>
          <span class="card-desc">${esc(stepConv)}</span>
        </div>`;
      })
      .join("")}</div>`;
    return;
  }

  if (tile.chart === "TREEMAP") {
    const valid = [...groups].filter((g) => g.value != null && g.value > 0).sort((a, b) => b.value - a.value).slice(0, 18);
    const total = valid.reduce((s, g) => s + g.value, 0) || 1;
    container.innerHTML = `<div class="treemap-grid">${valid
      .map((g, i) => {
        const share = (g.value / total) * 100;
        return `<button type="button" class="treemap-cell" data-drill-group="${i}" style="flex:${Math.max(8, Math.round(share * 10))} 1 ${Math.max(90, Math.round(share * 3))}px;background:${PALETTE[i % PALETTE.length]}">
          <strong>${esc(g.label ?? "(Missing)")}</strong>
          <span>${esc(formatNumber(g.value, tile.currency))} (${share.toFixed(1)}%)</span>
        </button>`;
      })
      .join("")}</div>`;
    container.querySelectorAll("[data-drill-group]").forEach((btn) => {
      const g = valid[Number(btn.dataset.drillGroup)];
      btn.onclick = () => actions.drill?.({ kind: "GROUP", label: g.label });
    });
    return;
  }

  if (tile.chart === "MAP") {
    const valid = [...groups].filter((g) => g.value != null).sort((a, b) => b.value - a.value).slice(0, 20);
    const maxV = Math.max(1, ...valid.map((g) => Math.abs(g.value)));
    container.innerHTML = `<div class="geo-choropleth-grid">${valid
      .map((g, i) => {
        const intensity = Math.min(1, Math.abs(g.value) / maxV);
        return `<button type="button" class="geo-region-card" data-drill-group="${i}" style="border-left:5px solid rgba(15,118,110,${(0.25 + intensity * 0.75).toFixed(2)})">
          <div class="kpi-label">${esc(g.label ?? "(Unassigned)")}</div>
          <div style="font-size:16px;font-weight:700">${esc(formatNumber(g.value, tile.currency))} ${esc(tile.unit || "")}</div>
          <div class="card-desc">${g.rows} records</div>
        </button>`;
      })
      .join("")}</div>`;
    container.querySelectorAll("[data-drill-group]").forEach((btn) => {
      const g = valid[Number(btn.dataset.drillGroup)];
      btn.onclick = () => actions.drill?.({ kind: "GROUP", label: g.label });
    });
    return;
  }

  // Canvas-based visual charts + synchronized paginated drill table below
  let visualHtml = "";
  if (["LINE", "AREA", "PIE", "DONUT", "WATERFALL", "COLUMN", "COMBO", "STACKED_BAR", "STACKED_100", "GROUPED_BAR", "SCATTER"].includes(tile.chart)) {
    const extraCls = tile.chart === "LINE" || tile.chart === "AREA" ? "report-line" : "report-canvas-chart";
    visualHtml = `<div class="chart-canvas-wrap"><canvas class="${extraCls}" width="640" height="230"></canvas></div>`;
  } else if (tile.chart === "BAR") {
    const max = Math.max(...groups.map((g) => Math.abs(g.value ?? 0)), 1);
    visualHtml = `<div class="report-bars">${groups
      .slice(0, 20)
      .map(
        (g, idx) => `<div class="report-bar-row">
          <button type="button" class="report-bar-label" data-bar-idx="${idx}">${esc(g.label ?? "(Missing)")}</button>
          <div class="report-bar-track"><div class="report-bar-fill" style="width:${Math.max(2, (Math.abs(g.value ?? 0) / max) * 100)}%"></div></div>
          <span class="report-bar-val">${esc(formatNumber(g.value, tile.currency))}</span>
        </div>`
      )
      .join("")}</div>`;
  }

  // Paginated category table (with print-friendly full table preserved for test-browser.mjs!)
  let page = 0;
  const pageSize = 25;
  const tableHost = document.createElement("div");
  const printRows = groups
    .map(
      (g) =>
        `<tr><td>${esc(g.label ?? "(Missing)")}</td><td>${esc(formatNumber(g.value, tile.currency))}</td><td>${g.rows}</td></tr>`
    )
    .join("");

  container.innerHTML = `${visualHtml}<div class="report-table-host"></div>
    <table class="report-print-table"><thead><tr><th>${esc(tile.view?.group || "Category")}</th><th>Value</th><th>Rows</th></tr></thead><tbody>${printRows}</tbody></table>`;

  const host = container.querySelector(".report-table-host");
  const canvas = container.querySelector("canvas");
  if (canvas) {
    if (tile.chart === "LINE") drawLineOrAreaChart(canvas, tile, false);
    else if (tile.chart === "AREA") drawLineOrAreaChart(canvas, tile, true);
    else if (tile.chart === "PIE") drawDonutOrPie(canvas, tile, false);
    else if (tile.chart === "DONUT") drawDonutOrPie(canvas, tile, true);
    else if (tile.chart === "WATERFALL") drawWaterfallChart(canvas, tile);
    else if (tile.chart === "COLUMN") drawColumnOrComboChart(canvas, tile, false);
    else if (tile.chart === "COMBO") drawColumnOrComboChart(canvas, tile, true);
    else if (tile.chart === "STACKED_BAR") drawMultiSeriesBarChart(canvas, tile, "STACKED");
    else if (tile.chart === "STACKED_100") drawMultiSeriesBarChart(canvas, tile, "STACKED_100");
    else if (tile.chart === "GROUPED_BAR") drawMultiSeriesBarChart(canvas, tile, "GROUPED");
    else if (tile.chart === "SCATTER") drawScatterChart(canvas, tile);
  }

  container.querySelectorAll("[data-bar-idx]").forEach((btn) => {
    const g = groups[Number(btn.dataset.barIdx)];
    btn.onclick = () => {
      if (tile.filterField && tile.filterField === tile.view?.group && g.label !== null && actions.filter) {
        actions.filter(g.label);
      } else if (tile.drillable && actions.drill) {
        actions.drill({ kind: "GROUP", label: g.label });
      }
    };
  });

  function drawTable() {
    const slice = groups.slice(page * pageSize, (page + 1) * pageSize);
    host.innerHTML = `<div class="table-wrap report-group-table"><table>
      <thead><tr><th>${esc(tile.view?.group || "Category")}</th><th>Value</th><th>Rows</th>${tile.drillable || tile.filterField ? "<th></th>" : ""}</tr></thead>
      <tbody>${slice
        .map((g, idx) => {
          const absIdx = page * pageSize + idx;
          return `<tr>
            <td>${esc(g.label ?? "(Missing)")}</td>
            <td><strong>${esc(formatNumber(g.value, tile.currency))}</strong></td>
            <td>${g.rows}</td>
            ${
              tile.drillable || tile.filterField
                ? `<td class="split-bar">${tile.filterField && tile.filterField === tile.view?.group && g.label !== null ? `<button type="button" class="btn-secondary" data-filter-group="${absIdx}">Filter</button>` : ""}${tile.drillable ? `<button type="button" class="btn-secondary" data-drill-group="${absIdx}">Records</button>` : ""}</td>`
                : ""
            }
          </tr>`;
        })
        .join("")}</tbody></table></div>
      ${
        groups.length > pageSize
          ? `<div class="split-bar"><span class="card-desc">${page * pageSize + 1}–${Math.min((page + 1) * pageSize, groups.length)} of ${groups.length}</span><div>
              <button type="button" class="btn-secondary" data-p="-1" ${page === 0 ? "disabled" : ""}>Prev</button>
              <button type="button" class="btn-secondary" data-p="1" ${(page + 1) * pageSize >= groups.length ? "disabled" : ""}>Next</button>
            </div></div>`
          : ""
      }`;

    host.querySelectorAll("[data-p]").forEach((b) => (b.onclick = () => { page += Number(b.dataset.p); drawTable(); }));
    host.querySelectorAll("[data-drill-group]").forEach((b) => {
      const g = groups[Number(b.dataset.drillGroup)];
      b.onclick = () => actions.drill?.({ kind: "GROUP", label: g.label });
    });
    host.querySelectorAll("[data-filter-group]").forEach((b) => {
      const g = groups[Number(b.dataset.filterGroup)];
      b.onclick = () => actions.filter?.(g.label);
    });
  }

  drawTable();
}
