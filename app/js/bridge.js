/* Runs the desktop renderer's Research (filters + alt-line slider) and Board table modules on the phone.
   The modules in js/desktop/ are the desktop files unchanged; this file feeds them the phone's feed,
   sends their re-renders to the phone app, and shows their panels as bottom sheets. Nothing is computed here. */
"use strict";
(function () {
  const S = window.S;
  if (!S) return;
  S.persist = function () { /* the phone keeps its own state; never write the desktop's slump.ui */ };
  S.emptyState = (title, body) => `<div class="empty"><b>${S.esc(title)}</b>${S.esc(body)}</div>`;
  const ui = { rsSheet: false, tblView: (() => { try { return localStorage.getItem("slump.boardView") === "table"; } catch { return false; } })() };
  let fed = null;
  function sync(feed) {
    if (!feed) return false;
    if (feed !== fed) { S.state.feed = feed; S.buildIndex(); fed = feed; }
    return true;
  }
  function app() { return window.SlumpApp; }
  // Desktop modules call S.render(); re-render the phone and keep the field being typed in focused.
  S.render = function () {
    const a = document.activeElement;
    const id = a && a.id, sel = a && typeof a.selectionStart === "number" ? a.selectionStart : null;
    app().render();
    if (id) { const el = document.getElementById(id); if (el && el !== document.activeElement) { el.focus(); if (sel != null && el.setSelectionRange) try { el.setSelectionRange(sel, sel); } catch { /* number inputs */ } } }
  };
  // A stat tab with its own posted line opens that prop in Prop Lab (desktop opens it on the prop page).
  S.openProp = function (id, side) {
    if (window.Lab) window.Lab.open(id, side || S.state.side);
    const a = app(); if (a.state.screen !== "lab") a.go("lab"); else a.render();
  };

  function research(feed, p, side) {
    if (!sync(feed)) return "";
    S.state.propId = p.id; S.state.side = side || "over";
    const st = S.R.state();
    const n = Object.keys(st.rf || {}).length + Object.values(st.split || {}).filter(Boolean).length + (st.wo || []).length;
    const body = S.researchBody(p).replace(/on this computer/g, "on this phone");
    return `<div class="dk ${ui.rsSheet ? "rs-open" : ""}">
      <div class="rs-bar"><button type="button" class="primary" data-rs-sheet="1">Filters${n ? ` (${n})` : ""}</button>
        ${n ? `<button type="button" class="ghost" data-rs-clear="1">Clear</button>` : ""}</div>
      ${body}
      ${ui.rsSheet ? `<div class="sheet-bg" data-rs-sheet="0"></div><button type="button" class="primary rs-done" data-rs-sheet="0">Show ${S.R._last ? S.R._last.shown.length : 0} games</button>` : ""}
    </div>`;
  }

  function boardTable(feed, sport) {
    if (!sync(feed)) return "";
    S.state.sport = sport;
    const props = (feed.props || []).filter((p) => p.sport === sport);
    return `<div class="dk ${S.state.tblOpen ? "tbl-open" : ""}">${S.renderBoardTable(props)}${S.state.tblOpen ? `<div class="sheet-bg" data-tbl-close="1"></div>` : ""}</div>`;
  }

  function setView(table) { ui.tblView = !!table; try { localStorage.setItem("slump.boardView", table ? "table" : "cards"); } catch { /* optional */ } }

  // Route the desktop modules' data-rs-* / data-tbl-* events before the phone's own click handler.
  const owns = (el) => el && el.dataset && Object.keys(el.dataset).some((k) => /^(rs|tbl)[A-Z]/.test(k));
  function target(e) { let el = e.target; while (el && el !== document.body) { if (owns(el)) return el; el = el.parentElement; } return null; }
  for (const type of ["click", "input", "change", "keydown", "blur"]) {
    document.addEventListener(type, (e) => {
      const t = target(e);
      if (!t) return;
      if (type === "click" && t.dataset.rsSheet != null) { ui.rsSheet = t.dataset.rsSheet === "1"; e.stopPropagation(); e.preventDefault(); S.render(); return; }
      if (type === "click" && t.dataset.openProp) return;
      if (type === "click" && t.dataset.tblOpen) setView(true);
      if (S.uiEvent(type, t, e)) { e.stopPropagation(); if (type === "click") e.preventDefault(); }
    }, true);
  }
  // Board table rows open the prop in Prop Lab (NBA) or the player page.
  document.addEventListener("click", (e) => {
    const t = e.target.closest && e.target.closest(".dk [data-open-prop]");
    if (!t) return;
    e.stopPropagation(); e.preventDefault();
    const p = S.idx.props[t.dataset.openProp];
    if (!p) return;
    if (p.sport === "NBA" && window.Lab) { S.state.tblOpen = false; S.openProp(p.id, t.dataset.side); }
    else app().go("player", S.playerKeyOf(p));
  }, true);

  // Sheets never outlive their screen.
  window.addEventListener("hashchange", () => { ui.rsSheet = false; S.state.tblOpen = false; S.state.tblDraft = null; });

  window.Bridge = { research, boardTable, sync, ui, setView };
})();
