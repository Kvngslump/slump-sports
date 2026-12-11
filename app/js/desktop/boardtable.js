/* Vendored unchanged from slump-desktop app/js/boardtable.js @ b1649d4 by tools/sync-desktop.sh. Edit the desktop copy, then re-sync. */
/* Props table (board): L5 / L10 / L20 / H2H / SZN hit-rate columns colored green→red, opponent
   defense-vs-stat chip, sortable headers and a settings drawer with a live "Show N results" count.
   All numbers come from the feed's game logs, DvP, team defense and tracking; missing ones are "—". */
"use strict";
(function () {
  const { state, idx, esc, num, fmt } = S;
  const NA = "data unavailable";
  const KEY = "slump.tableSettings";
  const COLS = ["L5", "L10", "L20", "H2H", "SZN"];
  const DEF = () => ({ sort: { col: "L10", dir: "desc" }, side: "over", hrWin: "L10", hrMin: 0, hrMax: 100, pace: [1, 30], usage: [0, 50], posRank: [1, 30],
    odds: [-1000, 1000], markets: [], games: [], zone: null, play: null });
  function load() { try { return Object.assign(DEF(), JSON.parse(localStorage.getItem(KEY) || "{}")); } catch { return DEF(); } }
  const T = (S.T = S.T || {});
  T.settings = () => { if (!state.tbl) state.tbl = load(); return state.tbl; };
  T.draft = () => { if (!state.tblDraft) state.tblDraft = JSON.parse(JSON.stringify(T.settings())); return state.tblDraft; };

  const isHit = (v, line, side) => (side === "under" ? v < line : v > line);
  // per-prop hit-rate columns
  T.rates = function (p, side) {
    const pl = S.player(S.playerKeyOf(p));
    const out = {};
    const vals = ((pl && S.statValues(pl, p.stat)) || []).filter((v) => num(v) != null);
    const win = (xs) => { const n = xs.length; const h = xs.filter((v) => isHit(v, p.line, side)).length; return n ? { h, n, rate: h / n } : { h: 0, n: 0, rate: null }; };
    out.L5 = win(vals.slice(-5)); out.L10 = win(vals.slice(-10)); out.L20 = win(vals.slice(-20)); out.SZN = win(vals);
    let h2h = [];
    if (pl && S.R && p.sport === "NBA") {
      h2h = S.R.games(pl).filter((x) => S.R.sameTeam(x.opp, p.opp)).map((x) => S.R.bagVal(x.bag, p.stat)).filter((v) => v != null);
    } else if (pl && Array.isArray(pl.log)) {
      const sv = S.statValues(pl, p.stat) || [];
      h2h = pl.log.map((g, i) => (String(g.opp).toUpperCase() === String(p.opp).toUpperCase() ? sv[i] : null)).filter((v) => num(v) != null);
    }
    out.H2H = win(h2h);
    return (S.shrinkRates ? S.shrinkRates.enrichRates(out) : out);
  };
  T.extras = function (p) {
    const pl = S.player(S.playerKeyOf(p));
    const pos = pl && pl.pos;
    const dvp = p.sport === "NBA" ? S.dvpRank("NBA", pos, p.opp, p.stat) || (S.R && S.dvpRank("NBA", pos, S.R.canon(p.opp), p.stat)) : S.dvpRank(p.sport, pos, p.opp, p.stat);
    const pace = S.R && p.sport === "NBA" ? S.R.teamDefRank(p.opp, "PACE") : null;
    const ts = state.feed && state.feed.tracking_season;
    const usg = ts && ts.players && ts.players[String(p.pk || "")] ? ts.players[p.pk].usg : null;
    return { dvp, pace, usg };
  };
  T.hasStyle = () => !!(state.feed && state.feed.style && state.feed.style.teams && Object.keys(state.feed.style.teams).length);

  T.rows = function (props, cfg) {
    const c = cfg || T.settings();
    const side = c.side;
    let rows = props.filter((p) => p.line != null && p.sides && p.sides[side]).map((p) => ({ p, s: p.sides[side], r: T.rates(p, side), x: T.extras(p) }));
    rows = rows.filter(({ p, s, r, x }) => {
      if (c.markets.length && !c.markets.includes(p.stat)) return false;
      if (c.games.length && !c.games.includes(p.game)) return false;
      const w = r[c.hrWin];
      if (c.hrMin > 0 || c.hrMax < 100) { if (!w || w.rate == null) return false; const pc = w.rate * 100; if (pc < c.hrMin || pc > c.hrMax) return false; }
      if ((c.pace[0] > 1 || c.pace[1] < 30) && (x.pace == null || x.pace < c.pace[0] || x.pace > c.pace[1])) return false;
      if ((c.usage[0] > 0 || c.usage[1] < 50) && (x.usg == null || x.usg < c.usage[0] || x.usg > c.usage[1])) return false;
      if ((c.posRank[0] > 1 || c.posRank[1] < 30) && (!x.dvp || x.dvp.rank < c.posRank[0] || x.dvp.rank > c.posRank[1])) return false;
      if ((c.odds[0] > -1000 || c.odds[1] < 1000) && (num(s.price) == null || s.price < c.odds[0] || s.price > c.odds[1])) return false;
      return true;
    });
    const key = c.sort.col, dir = c.sort.dir === "asc" ? 1 : -1;
    const val = (row) => {
      if (COLS.includes(key)) { const w = row.r[key]; return S.shrinkRates && w.shrunk != null ? w.shrunk : w.rate; }
      if (key === "chance") return num(row.s.prob) == null ? null : S.guard(row.s.prob);
      if (key === "line") return row.p.line;
      if (key === "odds") return num(row.s.price);
      if (key === "player") return row.p.player;
      if (key === "dvp") return row.x.dvp ? row.x.dvp.rank : null;
      if (key === "quick") { const q = S.quickProj(row.p); return q ? q.value : null; }
      return null;
    };
    rows.sort((a, b) => {
      const va = val(a), vb = val(b);
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      if (typeof va === "string") return dir * va.localeCompare(vb);
      if (va === vb && COLS.includes(key)) return b.r[key].n - a.r[key].n;   // bigger sample first on ties
      return dir * (va - vb);
    });
    return rows;
  };

  // green (high) → red (low) through a neutral middle; theme colors only
  T.cellColor = function (rate) {
    if (rate == null) return "";
    const g = [34, 197, 94], r = [239, 68, 68], m = [30, 41, 59];
    const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
    const c = rate >= 0.5 ? mix(m, g, (rate - 0.5) * 2) : mix(m, r, (0.5 - rate) * 2);
    return `background:rgba(${c[0]},${c[1]},${c[2]},.55)`;
  };
  const pc = (w) => {
    if (!(w && w.rate != null)) return "—";
    if (S.shrinkRates && w.shrunk != null) return `${Math.round(w.shrunk * 100)}% shrunk`;
    return `${Math.round(w.rate * 100)}%`;
  };

  function head(c) {
    const th = (k, l) => `<th><button class="tbl-sort ${c.sort.col === k ? "on" : ""}" data-tbl-sort="${k}">${l}${c.sort.col === k ? (c.sort.dir === "asc" ? " ↑" : " ↓") : ""}</button></th>`;
    return `<tr>${th("player", "Player")}${th("dvp", "Opp D")}${th("line", "Line")}${th("quick", `<span title="${esc(S.QUICK_TIP)}">Quick proj</span>`)}${th("odds", "Price")}${th("chance", "Chance <small>unproven</small>")}${COLS.map((k) => th(k, k)).join("")}</tr>`;
  }
  function row({ p, s, r, x }, side) {
    const dvp = x.dvp ? `<span class="tbl-chip ${{ "rank-good": "good", "rank-bad": "bad" }[S.rankClass(x.dvp.rank, x.dvp.n, side)] || ""}" title="Opponent rank ${x.dvp.rank} of ${x.dvp.n} vs ${esc(S.statShort(p.stat))} (1 allows the least)">${esc(S.statShort(p.stat))} #${x.dvp.rank}</span>` : `<span class="dim small">—</span>`;
    const cell = (k) => {
      const w = r[k];
      const col = T.cellColor(w.shrunk != null ? w.shrunk : w.rate);
      const raw = (k !== "SZN" && w.shrunk != null && w.n) ? `<small>${Math.round(w.rate * 100)}% raw (${w.h}/${w.n})</small>` : (k === "H2H" || k === "SZN" ? `<small>${w.n ? `${w.h}/${w.n}` : "0 g"}</small>` : "");
      return `<td class="tbl-hr" style="${col}" title="${S.shrinkRates && w.shrunk != null ? S.esc(S.shrinkRates.label(w)) : ""}"><b>${pc(w)}</b>${raw}</td>`;
    };
    return `<tr><td><button class="link-btn tbl-player" data-open-prop="${esc(p.id)}" data-side="${side}"><b>${esc(p.player)}</b></button><div class="dim small">${esc(p.team)} vs ${esc(p.opp)} · ${S.sideLabel(side)} ${esc(p.line)} ${esc(S.statShort(p.stat))}</div></td>
      <td>${dvp}</td><td>${esc(p.line)}</td><td>${S.quickCell(p, { label: false })}</td><td>${num(s.price) == null ? "—" : `${s.price > 0 ? "+" : ""}${Math.round(s.price)}`}</td><td>${num(s.prob) == null ? "—" : S.pct(S.guard(s.prob), 0)}</td>${COLS.map(cell).join("")}</tr>`;
  }

  function drawer(props) {
    const d = T.draft();
    const n = T.rows(props, d).length;
    const markets = [...new Set(props.map((p) => p.stat))].sort();
    const games = [...new Set(props.map((p) => p.game).filter(Boolean))].sort();
    const rng = (id, label, lo, hi, v, ok, why, step = 1) => ok
      ? `<div class="tbl-rng"><label>${label}</label><input type="number" class="rs-in" data-tbl-rng="${id}" data-end="0" min="${lo}" max="${hi}" step="${step}" value="${v[0]}" /> – <input type="number" class="rs-in" data-tbl-rng="${id}" data-end="1" min="${lo}" max="${hi}" step="${step}" value="${v[1]}" /></div>`
      : `<div class="tbl-rng disabled"><label>${label}</label><small>${esc(why || NA)}</small></div>`;
    const anyPace = props.some((p) => T.extras(p).pace != null), anyUsg = props.some((p) => T.extras(p).usg != null), anyDvp = props.some((p) => T.extras(p).dvp);
    const sortOpts = [["L5", "L5"], ["L10", "L10"], ["L20", "L20"], ["H2H", "H2H"], ["SZN", "Season"], ["chance", "Chance"], ["odds", "Price"], ["line", "Line"]];
    return `<div class="tbl-drawer"><div class="panel-head"><div class="panel-title">Table settings</div><button class="mini-btn" data-tbl-close="1">×</button></div>
      <h4>Sort</h4><div class="tbl-sorts"><div><small>Best to worst</small>${sortOpts.map(([k, l]) => `<button class="quick-chip ${d.sort.col === k && d.sort.dir === "desc" ? "on" : ""}" data-tbl-dsort="${k}:desc">↑ ${l}</button>`).join("")}</div>
        <div><small>Worst to best</small>${sortOpts.map(([k, l]) => `<button class="quick-chip ${d.sort.col === k && d.sort.dir === "asc" ? "on" : ""}" data-tbl-dsort="${k}:asc">↓ ${l}</button>`).join("")}</div></div>
      <h4>Over / Under</h4><div class="rs-chips">${["over", "under"].map((k) => `<button class="quick-chip ${d.side === k ? "on" : ""}" data-tbl-side="${k}">${S.sideLabel(k)}</button>`).join("")}</div>
      <h4>Hit rate</h4><div class="rs-chips">${COLS.map((k) => `<button class="quick-chip ${d.hrWin === k ? "on" : ""}" data-tbl-win="${k}">${k}</button>`).join("")}</div>
      ${rng("hr", "Hit % range", 0, 100, [d.hrMin, d.hrMax], true, "", 5)}
      <h4>Advanced</h4>
      ${rng("pace", "Opp pace rank (1 = slowest)", 1, 30, d.pace, anyPace, "data unavailable — no team pace in the feed")}
      ${rng("usage", "Usage % (season, stats.nba.com)", 0, 50, d.usage, anyUsg, "data unavailable — no tracking usage in the feed")}
      ${rng("posRank", "Opp position rank (1 = toughest)", 1, 30, d.posRank, anyDvp, "data unavailable — no DvP table")}
      ${rng("zone", "Zone score", 0, 100, [0, 100], false, T.hasStyle() ? "data unavailable — zone score not computed" : "data unavailable — needs the desktop NBA.com shot-zone pull")}
      ${rng("play", "Play-type score", 0, 100, [0, 100], false, T.hasStyle() ? "data unavailable — play-type score not computed" : "data unavailable — needs the desktop NBA.com play-type pull")}
      <h4>Odds (price on this side)</h4>${rng("odds", "American odds", -1000, 1000, d.odds, props.some((p) => p.sides && Object.values(p.sides).some((s) => s && num(s.price) != null)), "data unavailable", 5)}
      <h4>Markets</h4><div class="rs-chips">${markets.map((m) => `<button class="quick-chip ${d.markets.includes(m) ? "on" : ""}" data-tbl-market="${esc(m)}">${esc(S.statShort(m))}</button>`).join("")}</div>
      <h4>Games</h4><div class="rs-chips">${games.map((g) => `<button class="quick-chip ${d.games.includes(g) ? "on" : ""}" data-tbl-game="${esc(g)}">${esc(g)}</button>`).join("")}</div>
      <div class="tbl-foot"><button class="mini-btn" data-tbl-reset="1">Reset all</button><button class="mini-btn" data-tbl-save="1">Save filters</button>
        <button class="btn-blue" data-tbl-apply="1" id="tbl-show">Show ${n} results</button></div></div>`;
  }

  S.renderBoardTable = function (props) {
    const c = T.settings();
    const rows = T.rows(props, c);
    return `<div class="tbl-wrap ${state.tblOpen ? "open" : ""}"><div class="tbl-bar"><span class="dim small">${rows.length} of ${props.length} props · ${S.sideLabel(c.side)} · hit-rate colors green (high) to red (low)</span>
        <button class="mini-btn" data-tbl-open="1">⚙ Settings</button></div>
      <div class="tbl-scroll"><table class="props-table"><thead>${head(c)}</thead><tbody>${rows.slice(0, 400).map((x) => row(x, c.side)).join("")}</tbody></table>
      ${rows.length ? "" : S.emptyState("No props match these settings", "Reset the table settings to see more.")}</div>
      ${state.tblOpen ? drawer(props) : ""}</div>`;
  };

  S.uiHandlers = S.uiHandlers || [];
  S.uiHandlers.push(function (type, t) {
    const d = (t && t.dataset) || {};
    const live = () => { const props = (state.feed.props || []).filter((p) => p.sport === state.sport); const b = document.getElementById("tbl-show"); if (b) b.textContent = `Show ${T.rows(props, T.draft()).length} results`; };
    const rer = () => { S.render(); return true; };
    if (type === "click") {
      if (d.tblSort) { const c = T.settings(); c.sort = { col: d.tblSort, dir: c.sort.col === d.tblSort && c.sort.dir === "desc" ? "asc" : "desc" }; state.tblDraft = null; return rer(); }
      if (d.tblOpen) { state.tblOpen = true; state.tblDraft = null; return rer(); }
      if (d.tblClose) { state.tblOpen = false; state.tblDraft = null; return rer(); }
      if (d.tblDsort) { const [col, dir] = d.tblDsort.split(":"); T.draft().sort = { col, dir }; return rer(); }
      if (d.tblSide) { T.draft().side = d.tblSide; return rer(); }
      if (d.tblWin) { T.draft().hrWin = d.tblWin; return rer(); }
      if (d.tblMarket) { const m = T.draft().markets; const i = m.indexOf(d.tblMarket); i >= 0 ? m.splice(i, 1) : m.push(d.tblMarket); return rer(); }
      if (d.tblGame) { const m = T.draft().games; const i = m.indexOf(d.tblGame); i >= 0 ? m.splice(i, 1) : m.push(d.tblGame); return rer(); }
      if (d.tblReset) { state.tblDraft = DEF(); return rer(); }
      if (d.tblSave) { state.tbl = JSON.parse(JSON.stringify(T.draft())); localStorage.setItem(KEY, JSON.stringify(state.tbl)); return rer(); }
      if (d.tblApply) { state.tbl = JSON.parse(JSON.stringify(T.draft())); state.tblOpen = false; state.tblDraft = null; return rer(); }
      return false;
    }
    if ((type === "change" || type === "input") && d.tblRng) {
      const dr = T.draft(); const v = Number(t.value); if (!Number.isFinite(v)) return true;
      const end = Number(d.end);
      if (d.tblRng === "hr") { if (end) dr.hrMax = v; else dr.hrMin = v; }
      else if (Array.isArray(dr[d.tblRng])) dr[d.tblRng][end] = v;
      if (type === "change") return rer();
      live(); return true;
    }
    return false;
  });
})();
