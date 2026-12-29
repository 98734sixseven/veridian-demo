// Veridian Studio v2 — Dashboards Library & Samples Gallery
import { api, esc, toast, v2 } from "./core.js";

const FAV_KEY = "veridian.v2.favoriteDashboards";

export function getFavoriteDashboardIds() {
  try {
    return new Set(JSON.parse(localStorage.getItem(FAV_KEY) || "[]"));
  } catch {
    return new Set();
  }
}

export function toggleFavoriteDashboard(id) {
  const favs = getFavoriteDashboardIds();
  if (favs.has(id)) favs.delete(id);
  else favs.add(id);
  try {
    localStorage.setItem(FAV_KEY, JSON.stringify([...favs]));
  } catch {}
  return favs.has(id);
}

function relativeTime(iso) {
  if (!iso) return "—";
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "—";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} minute${diffMin === 1 ? "" : "s"} ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} hour${diffHr === 1 ? "" : "s"} ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay} day${diffDay === 1 ? "" : "s"} ago`;
  const diffMo = Math.floor(diffDay / 30);
  return `${diffMo} month${diffMo === 1 ? "" : "s"} ago`;
}

const SAMPLE_TEMPLATES = [
  {
    id: "executive",
    name: "Executive KPI & Performance Hub",
    domain: "Executive",
    desc: "Hero banner, 3 top-line KPI scorecards, category breakdown chart, and inline executive notes.",
    accent: "#1d4ed8",
    blocks: ["HERO", "KPI", "KPI", "KPI", "BAR", "MARKDOWN"]
  },
  {
    id: "landing",
    name: "No-Code Operations Portal",
    domain: "Operations",
    desc: "Website-style portal with banner CTA, visual media block, and live interactive chart.",
    accent: "#047857",
    blocks: ["HERO", "IMAGE", "DONUT"]
  },
  {
    id: "starter",
    name: "Blank Starter Canvas",
    domain: "General",
    desc: "Clean starting layout with inline text, visualization placeholder, and image dropzone.",
    accent: "#2272b4",
    blocks: ["MARKDOWN", "BAR", "IMAGE"]
  }
];

export function renderDashboardsLibrary(container, ctx) {
  const {
    reports = [],
    onOpenDashboard,
    onEditDashboard,
    onCreateDashboard,
    onCreateFromTemplate,
    onImportJson,
    onDeleteDashboard
  } = ctx;

  let query = "";
  let domain = "";
  let onlyMine = false;
  let onlyWeek = false;
  let onlyFav = false;
  let onlyCertified = false;
  let onlyPopular = false;
  let sortBy = "relevance"; // relevance | modified | name | status
  let viewMode = "list"; // list | grid
  let createMenuOpen = false;
  let galleryOpen = false;

  const domains = [...new Set(reports.map((r) => (r.collection || "").trim()).filter(Boolean))].sort();

  function getFiltered() {
    const favs = getFavoriteDashboardIds();
    const weekCutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const q = query.trim().toLowerCase();

    let list = reports.filter((r) => {
      if (q) {
        const hay = `${r.name || ""} ${r.owner || ""} ${r.description || ""} ${(r.tags || []).join(" ")} ${r.collection || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (domain && (r.collection || "") !== domain) return false;
      if (onlyMine && !r.mine) return false;
      if (onlyWeek && (!r.savedAt || Date.parse(r.savedAt) < weekCutoff)) return false;
      if (onlyFav && !favs.has(r.id)) return false;
      if (onlyCertified && r.certification !== "CERTIFIED" && r.publishedRevision == null) return false;
      return true;
    });

    list = [...list];
    if (onlyPopular) {
      list.sort((a, b) => (b.charts?.length || 0) - (a.charts?.length || 0));
    } else if (sortBy === "modified") {
      list.sort((a, b) => (Date.parse(b.savedAt || 0) || 0) - (Date.parse(a.savedAt || 0) || 0));
    } else if (sortBy === "name") {
      list.sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
    } else if (sortBy === "status") {
      list.sort((a, b) => Number(b.publishedRevision != null) - Number(a.publishedRevision != null));
    }
    return list;
  }

  function paint() {
    const favs = getFavoriteDashboardIds();
    const filtered = getFiltered();
    const hasFilters = Boolean(query.trim() || domain || onlyMine || onlyWeek || onlyFav || onlyCertified || onlyPopular);

    container.innerHTML = `<div class="dl-page">
      <!-- Top Header -->
      <div class="dl-header">
        <h1 class="dl-title">Dashboards</h1>
        <div class="dl-header-actions">
          <button type="button" class="dl-btn-secondary" id="dl-samples-btn">View samples gallery</button>
          <div class="dl-split-wrap">
            <button type="button" class="dl-btn-primary dl-split-main" id="dl-create-btn">Create dashboard</button>
            <button type="button" class="dl-btn-primary dl-split-caret" id="dl-create-caret" aria-haspopup="menu" aria-expanded="${createMenuOpen}" title="More creation options">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4"><polyline points="6 9 12 15 18 9"/></svg>
            </button>
            ${
              createMenuOpen
                ? `<div class="dl-dropdown" role="menu">
                    <button type="button" role="menuitem" id="dl-menu-blank">Blank dashboard</button>
                    <button type="button" role="menuitem" id="dl-menu-tpl">Start from template gallery…</button>
                    <button type="button" role="menuitem" id="dl-menu-import">Import dashboard JSON…</button>
                  </div>`
                : ""
            }
          </div>
          <input type="file" accept="application/json,.json" class="hidden" id="dl-import-input" />
        </div>
      </div>

      <!-- Full-Width Rounded Search Bar -->
      <div class="dl-search-wrap">
        <svg class="dl-search-ico" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7.5"/><line x1="20" y1="20" x2="16.4" y2="16.4"/></svg>
        <input type="search" class="dl-search-input" id="dl-search" value="${esc(query)}" placeholder="Search dashboards..." autocomplete="off" />
      </div>

      <!-- Filter Pill Bar -->
      <div class="dl-filter-row">
        <button type="button" class="dl-pill dl-pill-icon ${hasFilters ? "active" : ""}" id="dl-reset-filters" title="${hasFilters ? "Clear all filters" : "Filters"}">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9"><line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/><circle cx="9" cy="6" r="2" fill="#fff"/><circle cx="15" cy="12" r="2" fill="#fff"/><circle cx="10" cy="18" r="2" fill="#fff"/></svg>
        </button>

        <label class="dl-pill dl-pill-select ${domain ? "active" : ""}">
          <select id="dl-domain-sel" aria-label="Filter by domain">
            <option value="">Domain</option>
            ${domains.map((d) => `<option value="${esc(d)}" ${domain === d ? "selected" : ""}>${esc(d)}</option>`).join("")}
          </select>
        </label>

        <button type="button" class="dl-pill ${onlyMine ? "active" : ""}" id="dl-f-mine">Owned by me</button>
        <button type="button" class="dl-pill ${onlyWeek ? "active" : ""}" id="dl-f-week">Modified this week</button>
        <button type="button" class="dl-pill ${onlyFav ? "active" : ""}" id="dl-f-fav">
          <svg viewBox="0 0 24 24" width="13" height="13" fill="${onlyFav ? "#f59e0b" : "none"}" stroke="${onlyFav ? "#f59e0b" : "#d97706"}" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
          <span>Favorited</span>
        </button>
        <button type="button" class="dl-pill ${onlyCertified ? "active" : ""}" id="dl-f-cert">
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="#2272b4" stroke-width="2"><path d="M12 2l2.4 2.4 3.4-.5.9 3.3 3 1.7-1.1 3.2 1.1 3.2-3 1.7-.9 3.3-3.4-.5L12 22l-2.4-2.4-3.4.5-.9-3.3-3-1.7 1.1-3.2-1.1-3.2 3-1.7.9-3.3 3.4.5z"/><polyline points="9 12 11 14 15 10"/></svg>
          <span>Certified</span>
        </button>
        <button type="button" class="dl-pill ${onlyPopular ? "active" : ""}" id="dl-f-pop">
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="#dc2626" stroke-width="2"><path d="M12 2c.5 3.5-2 5.5-2 8.5a4 4 0 0 0 8 0c0-3-2-5-2-5s-.5 2-2 2c-.5-2 0-4.5-2-5.5z"/><path d="M8.5 14.5A4.5 4.5 0 1 0 17 14"/></svg>
          <span>Popular</span>
        </button>

        ${hasFilters ? `<button type="button" class="db-link-btn" id="dl-clear-all" style="font-size:12px;margin-left:4px">Clear filters</button>` : ""}
      </div>

      <hr class="dl-divider" />

      <!-- Subheader: All dashboards | Sort | List/Grid -->
      <div class="dl-subhead">
        <div class="dl-subhead-title">${hasFilters ? `Filtered dashboards (${filtered.length})` : "All dashboards"}</div>
        <div class="dl-subhead-controls">
          <select class="dl-inline-select" id="dl-sort" aria-label="Sort dashboards">
            <option value="relevance" ${sortBy === "relevance" ? "selected" : ""}>Relevance</option>
            <option value="modified" ${sortBy === "modified" ? "selected" : ""}>Recently modified</option>
            <option value="name" ${sortBy === "name" ? "selected" : ""}>Name (A–Z)</option>
            <option value="status" ${sortBy === "status" ? "selected" : ""}>Published first</option>
          </select>
          <select class="dl-inline-select" id="dl-view" aria-label="View mode">
            <option value="list" ${viewMode === "list" ? "selected" : ""}>☰ List</option>
            <option value="grid" ${viewMode === "grid" ? "selected" : ""}>⊞ Grid</option>
          </select>
        </div>
      </div>

      <!-- Dashboards List or Grid -->
      ${
        filtered.length === 0
          ? `<div class="dl-empty">
              <div style="font-size:15px;font-weight:600;color:#0f172a">${reports.length ? "No dashboards match your filters" : "No dashboards yet"}</div>
              <p class="v2-desc" style="margin:6px auto 14px;max-width:400px">${reports.length ? "Try clearing your search or filter pills." : "Create your first interactive no-code dashboard or start from the samples gallery."}</p>
              <div style="display:flex;gap:8px;justify-content:center">
                ${hasFilters ? `<button type="button" class="dl-btn-secondary" id="dl-empty-clear">Clear filters</button>` : ""}
                <button type="button" class="dl-btn-primary" id="dl-empty-create">Create dashboard</button>
              </div>
            </div>`
          : viewMode === "list"
          ? `<div class="dl-table-wrap">
              <table class="dl-table">
                <thead>
                  <tr>
                    <th style="width:42%">Name</th>
                    <th style="width:18%">Modified</th>
                    <th style="width:22%">Owner</th>
                    <th style="width:18%">Tags</th>
                  </tr>
                </thead>
                <tbody>
                  ${filtered
                    .map((r) => {
                      const isFav = favs.has(r.id);
                      const isCert = r.certification === "CERTIFIED" || r.publishedRevision != null;
                      const tags = Array.isArray(r.tags) ? r.tags : [];
                      return `<tr class="dl-row" data-open-id="${esc(r.id)}">
                        <td>
                          <div class="dl-name-cell">
                            <span class="dl-dash-ico" aria-hidden="true">
                              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="12" y1="3" x2="12" y2="21"/></svg>
                            </span>
                            <span class="dl-row-name">${esc(r.name)}</span>
                            <span class="dl-bars-ico" title="${(r.charts || []).length} widgets" aria-hidden="true">
                              <svg viewBox="0 0 16 14" width="14" height="12" fill="currentColor"><rect x="1" y="9" width="2.5" height="4" rx="0.5" opacity="0.45"/><rect x="5" y="6" width="2.5" height="7" rx="0.5" opacity="0.65"/><rect x="9" y="2" width="2.5" height="11" rx="0.5" opacity="0.85"/></svg>
                            </span>
                            ${isCert ? `<span class="dl-badge-cert" title="Published / Certified">Published</span>` : `<span class="dl-badge-draft">Draft</span>`}
                          </div>
                        </td>
                        <td class="dl-muted">${esc(relativeTime(r.savedAt))}</td>
                        <td>
                          <div class="dl-owner-cell">
                            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#64748b" stroke-width="1.9"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                            <span>${esc(r.owner || "Workspace Owner")}</span>
                          </div>
                        </td>
                        <td>
                          <div class="dl-tags-cell">
                            <span>${tags.length ? tags.map((t) => `<span class="dl-tag">${esc(t)}</span>`).join("") : "-"}</span>
                            <span class="dl-row-actions">
                              <button type="button" class="dl-act-btn ${isFav ? "starred" : ""}" data-fav-id="${esc(r.id)}" title="${isFav ? "Remove favorite" : "Favorite"}">${isFav ? "★" : "☆"}</button>
                              ${r.editable ? `<button type="button" class="dl-act-btn" data-edit-id="${esc(r.id)}" title="Edit in Dashboard Builder">Edit</button>` : ""}
                              ${r.editable ? `<button type="button" class="dl-act-btn danger" data-del-id="${esc(r.id)}" title="Archive dashboard">✕</button>` : ""}
                            </span>
                          </div>
                        </td>
                      </tr>`;
                    })
                    .join("")}
                </tbody>
              </table>
            </div>`
          : `<div class="dl-grid">
              ${filtered
                .map((r) => {
                  const isFav = favs.has(r.id);
                  const isCert = r.certification === "CERTIFIED" || r.publishedRevision != null;
                  const tiles = (r.charts || []).slice(0, 4);
                  return `<article class="dl-card" data-open-id="${esc(r.id)}">
                    <div class="dl-card-preview">
                      ${
                        tiles.length
                          ? tiles.map((c) => `<div class="dl-mini-tile">${esc(c)}</div>`).join("")
                          : `<div class="dl-mini-tile" style="grid-column:span 2">Empty canvas</div>`
                      }
                    </div>
                    <div class="dl-card-body">
                      <div class="v2-between" style="align-items:flex-start;gap:6px">
                        <strong style="font-size:13.5px;color:#0f172a">${esc(r.name)}</strong>
                        <button type="button" class="dl-act-btn ${isFav ? "starred" : ""}" data-fav-id="${esc(r.id)}">${isFav ? "★" : "☆"}</button>
                      </div>
                      <div class="v2-desc" style="font-size:11.5px;margin-top:4px">${esc(relativeTime(r.savedAt))} · ${esc(r.owner || "Owner")}</div>
                      <div class="v2-between" style="margin-top:10px;align-items:center">
                        ${isCert ? `<span class="dl-badge-cert">Published</span>` : `<span class="dl-badge-draft">Draft</span>`}
                        ${r.editable ? `<button type="button" class="dl-act-btn" data-edit-id="${esc(r.id)}">Edit in Builder</button>` : ""}
                      </div>
                    </div>
                  </article>`;
                })
                .join("")}
            </div>`
      }

      <!-- Samples Gallery Modal -->
      ${
        galleryOpen
          ? `<div class="dl-modal-backdrop" id="dl-gallery-backdrop">
              <div class="dl-modal" role="dialog" aria-label="Dashboard samples gallery">
                <div class="v2-between" style="align-items:center;margin-bottom:14px">
                  <div>
                    <h2 style="font-size:17px;font-weight:700;color:#0f172a">Samples Gallery</h2>
                    <p class="v2-desc">Launch a ready-made no-code layout in the Dashboard Builder.</p>
                  </div>
                  <button type="button" class="dl-act-btn" id="dl-gallery-close" style="font-size:15px">✕</button>
                </div>
                <div class="dl-gallery-grid">
                  ${SAMPLE_TEMPLATES.map(
                    (tpl) => `<div class="dl-gallery-card">
                      <div class="dl-gallery-thumb" style="border-top:3px solid ${tpl.accent}">
                        ${tpl.blocks.map((b) => `<span class="dl-mini-tile">${esc(b)}</span>`).join("")}
                      </div>
                      <div style="padding:12px;display:flex;flex-direction:column;gap:6px;flex:1">
                        <span class="dl-tag" style="align-self:flex-start">${esc(tpl.domain)}</span>
                        <strong style="font-size:13.5px">${esc(tpl.name)}</strong>
                        <p class="v2-desc" style="font-size:12px;flex:1">${esc(tpl.desc)}</p>
                        <button type="button" class="dl-btn-primary" data-use-tpl="${esc(tpl.id)}" style="justify-content:center;margin-top:6px">Use template</button>
                      </div>
                    </div>`
                  ).join("")}
                </div>
              </div>
            </div>`
          : ""
      }
    </div>`;

    bind();
  }

  function bind() {
    container.querySelector("#dl-create-btn")?.addEventListener("click", () => {
      createMenuOpen = false;
      onCreateDashboard?.();
    });
    container.querySelector("#dl-create-caret")?.addEventListener("click", (e) => {
      e.stopPropagation();
      createMenuOpen = !createMenuOpen;
      paint();
    });
    container.querySelector("#dl-menu-blank")?.addEventListener("click", () => {
      createMenuOpen = false;
      onCreateDashboard?.();
    });
    container.querySelector("#dl-menu-tpl")?.addEventListener("click", () => {
      createMenuOpen = false;
      galleryOpen = true;
      paint();
    });
    container.querySelector("#dl-menu-import")?.addEventListener("click", () => {
      createMenuOpen = false;
      container.querySelector("#dl-import-input")?.click();
    });
    container.querySelector("#dl-import-input")?.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        await onImportJson?.(parsed);
      } catch (err) {
        toast(err.message || "Invalid dashboard JSON file.", true);
      }
    });

    container.querySelector("#dl-samples-btn")?.addEventListener("click", () => {
      galleryOpen = true;
      paint();
    });
    container.querySelector("#dl-gallery-close")?.addEventListener("click", () => {
      galleryOpen = false;
      paint();
    });
    container.querySelector("#dl-gallery-backdrop")?.addEventListener("click", (e) => {
      if (e.target.id === "dl-gallery-backdrop") {
        galleryOpen = false;
        paint();
      }
    });
    container.querySelectorAll("[data-use-tpl]").forEach((btn) => {
      btn.addEventListener("click", () => {
        galleryOpen = false;
        onCreateFromTemplate?.(btn.dataset.useTpl);
      });
    });

    // Search & Filters
    const searchEl = container.querySelector("#dl-search");
    searchEl?.addEventListener("input", () => {
      query = searchEl.value;
      const pos = searchEl.selectionStart;
      paint();
      const next = container.querySelector("#dl-search");
      if (next) {
        next.focus();
        next.setSelectionRange(pos, pos);
      }
    });

    container.querySelector("#dl-domain-sel")?.addEventListener("change", (e) => {
      domain = e.target.value;
      paint();
    });
    container.querySelector("#dl-f-mine")?.addEventListener("click", () => {
      onlyMine = !onlyMine;
      paint();
    });
    container.querySelector("#dl-f-week")?.addEventListener("click", () => {
      onlyWeek = !onlyWeek;
      paint();
    });
    container.querySelector("#dl-f-fav")?.addEventListener("click", () => {
      onlyFav = !onlyFav;
      paint();
    });
    container.querySelector("#dl-f-cert")?.addEventListener("click", () => {
      onlyCertified = !onlyCertified;
      paint();
    });
    container.querySelector("#dl-f-pop")?.addEventListener("click", () => {
      onlyPopular = !onlyPopular;
      paint();
    });

    const resetAll = () => {
      query = "";
      domain = "";
      onlyMine = false;
      onlyWeek = false;
      onlyFav = false;
      onlyCertified = false;
      onlyPopular = false;
      paint();
    };
    container.querySelector("#dl-reset-filters")?.addEventListener("click", resetAll);
    container.querySelector("#dl-clear-all")?.addEventListener("click", resetAll);
    container.querySelector("#dl-empty-clear")?.addEventListener("click", resetAll);
    container.querySelector("#dl-empty-create")?.addEventListener("click", () => onCreateDashboard?.());

    container.querySelector("#dl-sort")?.addEventListener("change", (e) => {
      sortBy = e.target.value;
      paint();
    });
    container.querySelector("#dl-view")?.addEventListener("change", (e) => {
      viewMode = e.target.value;
      paint();
    });

    // Row & card actions
    container.querySelectorAll("[data-open-id]").forEach((el) => {
      el.addEventListener("click", (e) => {
        if (e.target.closest("[data-fav-id],[data-edit-id],[data-del-id]")) return;
        const id = el.dataset.openId;
        const rep = reports.find((r) => r.id === id);
        if (rep && rep.publishedRevision == null && rep.editable) {
          onEditDashboard?.(id);
        } else {
          onOpenDashboard?.(id);
        }
      });
    });

    container.querySelectorAll("[data-fav-id]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleFavoriteDashboard(btn.dataset.favId);
        paint();
      });
    });

    container.querySelectorAll("[data-edit-id]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        onEditDashboard?.(btn.dataset.editId);
      });
    });

    container.querySelectorAll("[data-del-id]").forEach((btn) => {
      btn.addEventListener("click", async (e) => {
        e.stopPropagation();
        const id = btn.dataset.delId;
        const rep = reports.find((r) => r.id === id);
        if (!confirm(`Archive "${rep?.name || "this dashboard"}"?`)) return;
        try {
          await api(`/api/forge/reports/${encodeURIComponent(id)}`, { method: "DELETE" });
          toast("Dashboard archived.");
          await onDeleteDashboard?.(id);
        } catch (err) {
          toast(err.message, true);
        }
      });
    });
  }

  paint();
}
