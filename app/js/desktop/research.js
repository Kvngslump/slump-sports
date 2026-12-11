/* Vendored unchanged from slump-desktop app/js/research.js @ b1649d4 by tools/sync-desktop.sh. Edit the desktop copy, then re-sync. */
/* Research tab (NBA prop page): stat strip, timeframe cards, alt-line slider, full filter catalog,
   splits, W/O players, saved filter sets, defense panel and season averages.
   Every number is computed from the feed (box scores, tracking, team defense, DvP, style).
   A filter whose data is missing is shown disabled with "data unavailable". Nothing is invented. */
"use strict";
(function () {
  const { state, idx, esc, num, fmt } = S;
  const NA = "data unavailable";
  const R = (S.R = S.R || {});
  S.uiHandlers = S.uiHandlers || [];
  S.uiEvent = function (type, t, e) {
    for (const h of S.uiHandlers) if (h(type, t, e)) return true;
    return false;
  };

  // ---------------------------------------------------------------- stats
  R.TABS = ["PTS", "REB", "AST", "3PM", "PRA", "PR", "PA", "RA", "STL", "BLK", "STOCKS", "TO", "FGA", "FGM", "3PA", "FTA", "FTM", "DD", "TD"];
  R.LABEL = { PTS: "PTS", REB: "REB", AST: "AST", "3PM": "3PM", PRA: "PRA", PR: "PR", PA: "PA", RA: "RA", STL: "STL", BLK: "BLK",
    STOCKS: "STL+BLK", TO: "TO", FGA: "FGA", FGM: "FGM", "3PA": "3PA", FTA: "FTA", FTM: "FTM", DD: "Dbl-Dbl", TD: "Trp-Dbl" };
  const PARTS = { PR: ["PTS", "REB"], PA: ["PTS", "AST"], RA: ["REB", "AST"], PRA: ["PTS", "REB", "AST"], STOCKS: ["STL", "BLK"] };
  R.PARTS = PARTS;
  function bagVal(bag, code) {
    if (!bag) return null;
    if (code === "3PA") return num(bag["3PA"]) != null ? bag["3PA"] : num(bag.FG3A) != null ? bag.FG3A : null;
    if (code === "DD" || code === "TD") {
      const xs = ["PTS", "REB", "AST"].map((c) => bag[c]);
      if (xs.some((v) => num(v) == null)) return null;
      const n = xs.filter((v) => v >= 10).length;
      return n >= (code === "DD" ? 2 : 3) ? 1 : 0;
    }
    if (PARTS[code]) return PARTS[code].every((c) => num(bag[c]) != null) ? PARTS[code].reduce((a, c) => a + bag[c], 0) : null;
    return num(bag[code]) != null ? bag[code] : null;
  }
  R.bagVal = bagVal;
  const pctOf = (m, a) => (num(m) != null && num(a) != null && a > 0 ? (100 * m) / a : null);

  const CANON = { NYK: "NY", GSW: "GS", SAS: "SA", NOP: "NO", UTA: "UTAH", WAS: "WSH", PHO: "PHX" };
  const canon = (t) => { const u = String(t || "").toUpperCase(); return CANON[u] || u; };
  R.canon = canon;
  function tget(obj, team) {
    if (!obj || !team) return null;
    const c = canon(team);
    if (obj[team]) return obj[team];
    if (obj[c]) return obj[c];
    for (const [a, b] of Object.entries(CANON)) if (b === c && obj[a]) return obj[a];
    return null;
  }
  R.tget = tget;
  R.sameTeam = (a, b) => !!a && !!b && canon(a) === canon(b);

  function seasonLabel(d) {
    const dt = new Date(`${String(d).slice(0, 10)}T12:00:00`);
    if (isNaN(dt)) return null;
    const y = dt.getMonth() >= 8 ? dt.getFullYear() : dt.getFullYear() - 1;
    return `${y}-${String(y + 1).slice(-2)}`;
  }
  R.seasonLabel = seasonLabel;

  // All of a player's real games (multi-season when the feed has them), oldest first.
  const cache = new WeakMap();
  R.games = function (pl) {
    if (!pl) return [];
    if (cache.has(pl)) return cache.get(pl);
    const cur = {};
    (pl.log || []).forEach((g) => { if (g.gid) cur[g.gid] = g; });
    const src = Array.isArray(pl.h2h_log) && pl.h2h_log.length ? pl.h2h_log : null;
    const out = [];
    const seen = new Set();
    const mk = (r, i) => {
      const c = r.gid && cur[r.gid];
      const bag = Object.assign({}, r.s && typeof r.s === "object" ? r.s : r, c && c.s ? c.s : {});
      const d = String(r.d || r.date || "").slice(0, 10);
      const dt = new Date(`${d}T12:00:00`);
      return {
        i, gid: r.gid || null, d, szn: r.season_label || r.season || r.szn || seasonLabel(d), opp: r.opp, team: r.team,
        home: r.home === true || r.home === 1 || r.home === "1", min: num(r.min) != null ? r.min : num(r.minutes) != null ? r.minutes : bag.MIN,
        bag, res: r.res || (c && c.res) || null, mg: num(r.mg) != null ? r.mg : c && num(c.mg) != null ? c.mg : null,
        tot: num(r.tot) != null ? r.tot : num(r.gt) != null ? r.gt : c && num(c.gt) != null ? c.gt : null,
        rest: num(r.rest) != null ? r.rest : c && num(c.rest) != null ? c.rest : null, st: r.st || (c && c.st) || null,
        rch: num(r.rch) != null ? r.rch : c && num(c.rch) != null ? c.rch : null,
        pa: num(r.pa) != null ? r.pa : c && num(c.pa) != null ? c.pa : null,
        usg: num(r.usg) != null ? r.usg : c && num(c.usg) != null ? c.usg : null,
        dow: isNaN(dt) ? null : dt.getDay(),
      };
    };
    if (src) src.forEach((r, i) => { const x = mk(r, i); out.push(x); seen.add(x.gid || x.d); });
    (pl.log || []).forEach((r) => { if (!seen.has(r.gid || r.d)) { out.push(mk(r, -1)); seen.add(r.gid || r.d); } });
    out.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
    cache.set(pl, out);
    return out;
  };
  R.curSeason = (games) => games.reduce((m, x) => (x.szn && x.szn > m ? x.szn : m), "");

  // ---------------------------------------------------------------- ranks attached to a game
  const feed = () => state.feed || {};
  function teamDefRank(team, key) {
    const td = feed().team_def;
    const row = td && tget(td.teams, team);
    return row && row.rk && num(row.rk[key]) != null ? row.rk[key] : null;
  }
  R.teamDefRank = teamDefRank;
  function styleRank(team, pt) {
    const st = feed().style;
    const row = st && tget(st.teams, team);
    const r = row && row.play && row.play[pt];
    return r && num(r.rank) != null ? r.rank : null;
  }
  let cornerCache = null;
  function zoneRank(team, zone) {
    const st = feed().style;
    if (!st || !st.teams) return null;
    if (zone === "Corner 3") {
      if (!cornerCache || cornerCache.src !== st) {
        const vals = [];
        for (const [t, e] of Object.entries(st.teams)) {
          const l = e.zones && e.zones["Left Corner 3"], r = e.zones && e.zones["Right Corner 3"];
          if (l && r && num(l.fga) != null && num(r.fga) != null && l.fga + r.fga > 0) vals.push([t, (l.fgm + r.fgm) / (l.fga + r.fga)]);
        }
        vals.sort((a, b) => a[1] - b[1]);
        const rk = {}; vals.forEach(([t], i) => { rk[t] = i + 1; });
        cornerCache = { src: st, rk };
      }
      const row = tget(cornerCache.rk, team);
      return num(row) != null ? row : null;
    }
    const row = tget(st.teams, team);
    const z = row && row.zones && row.zones[zone];
    return z && num(z.rank) != null ? z.rank : null;
  }
  function posRank(pos, team, code) {
    if (code === "FG%" || code === "FT%") {
      const P = String(pos || "").toUpperCase()[0];
      const t = feed().pos_pct && feed().pos_pct[P];
      const row = t && tget(t, team);
      return row && row.rk && num(row.rk[code]) != null ? row.rk[code] : null;
    }
    let r = S.dvpRank("NBA", pos, team, code);
    if (!r) { for (const a of [canon(team), ...Object.keys(CANON).filter((k) => CANON[k] === canon(team))]) { r = S.dvpRank("NBA", pos, a, code); if (r) break; } }
    return r ? r.rank : null;
  }
  R.posRank = posRank;

  // ---------------------------------------------------------------- filter catalog (every stat)
  const RANK_NOTE = "Opponent's current-season rank, 1 = toughest";
  const STYLE_NA = "data unavailable — play-type / shot-zone data comes from the desktop app's NBA.com pull, which has not uploaded yet";
  const TRACK_NA = "data unavailable — stats.nba.com per-game tracking is saved for this season's tracked dates only";
  const PT = { trans: ["Transition", "Transition"], iso: ["Isolation", "Isolation"], spot: ["Spot Up", "Spotup"], pnrb: ["PnR Ball", "PRBallHandler"], pnrr: ["PnR Roll", "PRRollman"] };
  const ZN = { ab3: ["Above Break 3", "Above the Break 3"], c3: ["Corner 3", "Corner 3"], rim: ["Restricted Area", "Restricted Area"], mid: ["Mid-Range", "Mid-Range"] };
  const POS = ["PTS", "REB", "AST", "STL", "BLK", "3PM", "TO", "PRA", "PR", "PA", "RA", "STOCKS", "FG%", "FT%"];
  const F = [];
  const add = (group, id, label, val, extra) => F.push(Object.assign({ group, id, label, val, kind: "range" }, extra || {}));
  add("Basic Stats", "min", "Minutes", (x) => num(x.min));
  add("Basic Stats", "fga", "FGA", (x) => bagVal(x.bag, "FGA"));
  add("Basic Stats", "tpa", "3PA", (x) => bagVal(x.bag, "3PA"), { na: "data unavailable — 3PA is not in the older-season box files" });
  add("Basic Stats", "fta", "FTA", (x) => bagVal(x.bag, "FTA"));
  add("Basic Stats", "pra", "PRA", (x) => bagVal(x.bag, "PRA"));
  add("Basic Stats", "pr", "PR", (x) => bagVal(x.bag, "PR"));
  add("Basic Stats", "pac", "PA", (x) => bagVal(x.bag, "PA"));
  add("Basic Stats", "rac", "RA", (x) => bagVal(x.bag, "RA"));
  add("Basic Stats", "rch", "REB Chances", (x) => num(x.rch), { na: TRACK_NA });
  add("Basic Stats", "pot", "Potential AST", (x) => num(x.pa), { na: TRACK_NA });
  add("Game Context", "mg", "Margin (final)", (x) => num(x.mg));
  add("Game Context", "tot", "Game Total (final)", (x) => num(x.tot));
  add("Game Context", "pace", "Opp Pace Rank", (x) => teamDefRank(x.opp, "PACE"), { rank: true, note: "1 = slowest (box-score possessions)" });
  add("Game Context", "rest", "Days of Rest", (x) => num(x.rest), { note: "0 = back-to-back" });
  add("Game Context", "date", "Game Date", (x) => x.d || null, { kind: "date" });
  add("Game Context", "dow", "Day of Week", (x) => x.dow, { kind: "dow" });
  add("Opponent Defense Ranks", "defrtg", "Overall DEF Rating", (x) => teamDefRank(x.opp, "DEFRTG"), { rank: true, note: "points allowed per 100 possessions, box scores" });
  for (const [id, [label, pt]] of Object.entries(PT)) add("Opponent Defense Ranks", id, label, (x) => styleRank(x.opp, pt), { rank: true, na: STYLE_NA });
  for (const [id, [label, zone]] of Object.entries(ZN)) add("Opponent Heatmap Defense", id, label, (x) => zoneRank(x.opp, zone), { rank: true, na: STYLE_NA });
  for (const c of POS) add("Opponent Position Ranks", `pos_${c}`, c === "STOCKS" ? "Stocks" : c, (x, ctx) => posRank(ctx.pos, x.opp, c), { rank: true });
  add("Percentage Stats", "fgp", "FG%", (x) => pctOf(x.bag.FGM, x.bag.FGA));
  add("Percentage Stats", "tpp", "3P%", (x) => pctOf(x.bag["3PM"], bagVal(x.bag, "3PA")), { na: "data unavailable — 3PA is not in the older-season box files" });
  add("Percentage Stats", "ftp", "FT%", (x) => pctOf(x.bag.FTM, x.bag.FTA));
  add("Percentage Stats", "usg", "Usage%", (x) => num(x.usg));
  R.FILTERS = F;
  R.GROUPS = ["Suggested", "Basic Stats", "Game Context", "Opponent Defense Ranks", "Opponent Heatmap Defense", "Opponent Position Ranks", "Percentage Stats", "Splits", "W/O Players"];
  const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  R.DOW = DOW;

  // availability: count of games with a value for this player
  R.filterStatus = function (games, ctx) {
    const out = {};
    for (const f of F) {
      const vals = games.map((x) => f.val(x, ctx)).filter((v) => v != null && v !== "");
      if (!vals.length) { out[f.id] = { ok: false, why: f.na || NA, n: 0 }; continue; }
      if (f.kind === "range") out[f.id] = { ok: true, n: vals.length, lo: Math.floor(Math.min(...vals)), hi: Math.ceil(Math.max(...vals)) };
      else if (f.kind === "date") out[f.id] = { ok: true, n: vals.length, lo: vals.reduce((a, b) => (b < a ? b : a)), hi: vals.reduce((a, b) => (b > a ? b : a)) };
      else out[f.id] = { ok: true, n: vals.length };
    }
    return out;
  };

  // ---------------------------------------------------------------- state + filtering
  function rs() {
    if (!state.rs) state.rs = { code: null, tf: "L10", line: {}, rf: {}, split: {}, wo: [], h2hRange: "all", q: "", woq: "", setName: "" };
    return state.rs;
  }
  R.state = rs;
  R.reset = function () { const keep = state.rs && state.rs.tf; state.rs = null; rs().tf = keep || "L10"; };

  function woSets(pl) {
    const out = {};
    const wo2 = (pl && pl.wo2) || {};
    for (const [n, v] of Object.entries(wo2)) out[n] = { t: v.t, on: new Set(v.on || []), off: new Set(v.off || []) };
    return out;
  }
  R.apply = function (games, ctx, opt) {
    const st = opt || rs();
    const rf = st.rf || {}, split = st.split || {}, wo = st.wo || [];
    const ws = wo.length ? woSets(ctx.pl) : null;
    const defs = F.filter((f) => rf[f.id]);
    return games.filter((x) => {
      for (const f of defs) {
        const v = f.val(x, ctx), want = rf[f.id];
        if (v == null || v === "") return false;
        if (f.kind === "dow") { if (!want.includes(v)) return false; continue; }
        if (v < want[0] || v > want[1]) return false;
      }
      if (split.ha === "home" && !x.home) return false;
      if (split.ha === "away" && x.home) return false;
      if (split.wl && x.res !== split.wl) return false;
      if (split.b2b === "b2b" && x.rest !== 0) return false;
      if (split.b2b === "rest" && !(num(x.rest) != null && x.rest >= 1)) return false;
      if (split.st && x.st !== split.st) return false;
      for (const w of wo) {
        const s = ws[w.n];
        if (!s || x.i < 0) return false;
        if (w.m === "+" && !s.on.has(x.i)) return false;
        if (w.m === "-" && !s.off.has(x.i)) return false;
      }
      return true;
    });
  };

  const isHit = (v, line, side) => (side === "under" ? v < line : v > line);
  const isPush = (v, line) => line != null && v != null && Number(v) === Number(line);
  const LINE_PAD = 8, LINE_MIN = 0, LINE_MAX = 200;
  const snapDown = (n) => Math.floor(n * 2) / 2;
  const snapUp = (n) => Math.ceil(n * 2) / 2;
  R.fmtLine = function (v) {
    if (v == null || !Number.isFinite(Number(v))) return "";
    const n = Number(v);
    if (Number.isInteger(n)) return String(n);
    return String(n);
  };
  R.parseLine = function (raw) {
    const t = String(raw ?? "").trim().replace(",", ".");
    if (!t) return null;
    const n = Number(t);
    if (!Number.isFinite(n) || n < LINE_MIN || n > LINE_MAX) return null;
    return n;
  };
  R.lineBounds = function (ctx, line, posted) {
    const main = (posted && num(posted.line) != null) ? Number(posted.line) : (num(line) != null ? Number(line) : 0.5);
    let lo = Math.max(LINE_MIN, snapDown(main - LINE_PAD));
    let hi = Math.min(LINE_MAX, snapUp(main + LINE_PAD));
    if (num(line) != null) {
      if (line < lo) lo = Math.max(LINE_MIN, snapDown(line));
      if (line > hi) hi = Math.min(LINE_MAX, snapUp(line));
    }
    if (hi <= lo) hi = Math.min(LINE_MAX, lo + 0.5);
    return { lo, hi, main };
  };
  R.summary = function (list, code, line, side) {
    const vals = list.map((x) => bagVal(x.bag, code)).filter((v) => v != null);
    const n = vals.length;
    if (!n) return { n: 0, h: 0, rate: null, avg: null, med: null };
    const h = line == null ? null : vals.filter((v) => isHit(v, line, side)).length;
    const s = vals.slice().sort((a, b) => a - b), m = Math.floor(n / 2);
    return { n, h, rate: h == null ? null : h / n, avg: vals.reduce((a, b) => a + b, 0) / n, med: n % 2 ? s[m] : (s[m - 1] + s[m]) / 2 };
  };
  R.timeframes = function (list, ctx, range) {
    const withVal = (xs) => xs.filter((x) => bagVal(x.bag, ctx.code) != null);
    const all = withVal(list);
    const cur = ctx.season;
    const h2hAll = all.filter((x) => ctx.opp && R.sameTeam(x.opp, ctx.opp));
    const seasons = [...new Set(h2hAll.map((x) => x.szn).filter(Boolean))].sort().reverse();
    const keep = range === "this" ? [cur] : range === "l2" ? seasonsBack(cur, 2) : range === "l3" ? seasonsBack(cur, 3) : null;
    return {
      L5: all.slice(-5), L10: all.slice(-10), L15: all.slice(-15),
      Season: all.filter((x) => x.szn === cur),
      H2H: keep ? h2hAll.filter((x) => keep.includes(x.szn)) : h2hAll,
      _h2hSeasons: seasons,
    };
  };
  function seasonsBack(cur, n) {
    const y = Number(String(cur).slice(0, 4));
    if (!y) return [cur];
    const out = [];
    for (let i = 0; i < n; i++) out.push(`${y - i}-${String(y - i + 1).slice(-2)}`);
    return out;
  }
  R.seasonsBack = seasonsBack;

  // Suggested chips: where his hit rate moves most from his baseline (this + last season pool).
  R.suggest = function (games, ctx, line, side) {
    const pool = games.filter((x) => bagVal(x.bag, ctx.code) != null && seasonsBack(ctx.season, 2).includes(x.szn));
    if (pool.length < 8 || line == null) return [];
    const base = R.summary(pool, ctx.code, line, side);
    const med = (fn) => { const v = pool.map(fn).filter((y) => y != null).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : null; };
    const cands = [];
    const tonightHome = ctx.home;
    if (tonightHome != null) cands.push({ id: tonightHome ? "home" : "away", label: tonightHome ? "Home (tonight)" : "Away (tonight)", set: { split: { ha: tonightHome ? "home" : "away" } } });
    const mm = med((x) => num(x.min));
    if (mm != null) cands.push({ id: "min", label: `Minutes ${Math.round(mm)}+`, set: { rf: { min: [Math.round(mm), 60] } } });
    const mt = med((x) => num(x.tot));
    if (mt != null) cands.push({ id: "tot", label: `Game total ${Math.round(mt)}+`, set: { rf: { tot: [Math.round(mt), 400] } } });
    cands.push({ id: "close", label: "Close games (margin ±10)", set: { rf: { mg: [-10, 10] } } });
    cands.push({ id: "b2b", label: "Back-to-back", set: { split: { b2b: "b2b" } } });
    cands.push({ id: "rested", label: "1+ days rest", set: { split: { b2b: "rest" } } });
    cands.push({ id: "win", label: "Team won", set: { split: { wl: "W" } } });
    const statLink = { AST: ["pot", "Potential AST", (x) => num(x.pa)], REB: ["rch", "REB Chances", (x) => num(x.rch)], "3PM": ["tpa", "3PA", (x) => bagVal(x.bag, "3PA")],
      PTS: ["fga", "FGA", (x) => bagVal(x.bag, "FGA")], PRA: ["usg", "Usage%", (x) => num(x.usg)], PA: ["pot", "Potential AST", (x) => num(x.pa)], RA: ["rch", "REB Chances", (x) => num(x.rch)] };
    const sl = statLink[ctx.code];
    if (sl) { const m = med(sl[2]); if (m != null) cands.push({ id: sl[0], label: `${sl[1]} ${Math.round(m)}+`, set: { rf: { [sl[0]]: [Math.round(m), 999] } } }); }
    const pace = med((x) => teamDefRank(x.opp, "PACE"));
    if (pace != null) cands.push({ id: "pace", label: "Vs faster teams (pace rank 16+)", set: { rf: { pace: [16, 30] } } });
    const out = [];
    for (const c of cands) {
      const st = { rf: c.set.rf || {}, split: c.set.split || {}, wo: [] };
      const list = R.apply(pool, ctx, st);
      if (list.length < 4 || list.length === pool.length) continue;
      const s = R.summary(list, ctx.code, line, side);
      out.push(Object.assign({}, c, { s, diff: s.rate - base.rate }));
    }
    out.sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
    return { base, chips: out.slice(0, 6) };
  };

  // ---------------------------------------------------------------- saved sets (local only)
  const SET_KEY = "slump.rsSets";
  R.loadSets = () => { try { const v = JSON.parse(localStorage.getItem(SET_KEY) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; } };
  R.saveSet = function (name) {
    const n = String(name || "").trim().slice(0, 40);
    if (!n) return false;
    const st = rs();
    const sets = R.loadSets().filter((x) => x.name !== n);
    sets.push({ name: n, rf: st.rf, split: st.split, wo: st.wo });
    localStorage.setItem(SET_KEY, JSON.stringify(sets.slice(-30)));
    return true;
  };
  R.applySet = function (name) {
    const s = R.loadSets().find((x) => x.name === name);
    if (!s) return false;
    const st = rs();
    st.rf = JSON.parse(JSON.stringify(s.rf || {})); st.split = Object.assign({}, s.split || {}); st.wo = (s.wo || []).slice();
    return true;
  };
  R.deleteSet = function (name) { localStorage.setItem(SET_KEY, JSON.stringify(R.loadSets().filter((x) => x.name !== name))); };

  // ---------------------------------------------------------------- context for a prop page
  R.context = function (p, pl, code) {
    const games = R.games(pl);
    const g = S.gameOf ? S.gameOf(p) : null;
    const home = g && g.home ? R.sameTeam(g.home, p.team) : null;
    return { p, pl, pos: pl && pl.pos, opp: p.opp, team: p.team, code, season: R.curSeason(games), games, home };
  };
  R.propFor = function (p, code) {
    const list = (idx.byPlayer && idx.byPlayer[S.playerKeyOf(p)]) || [];
    return list.find((q) => q.stat === code) || null;
  };
  R.lineFor = function (ctx, posted) {
    const st = rs();
    if (num(st.line[ctx.code]) != null) return st.line[ctx.code];
    if (posted && num(posted.line) != null) return posted.line;
    const s = R.summary(ctx.games.filter((x) => x.szn === ctx.season), ctx.code, null, "over");
    if (s.med == null) return null;
    return Math.floor(s.med) + 0.5;
  };

  // ---------------------------------------------------------------- render
  const tone = (rate) => (rate == null ? "" : rate >= 0.6 ? "ev-good" : rate <= 0.4 ? "ev-bad" : "");
  const pc = (r) => (r == null ? "—" : `${Math.round(r * 100)}%`);
  const rankTone = (r, n = 30) => (r == null ? "" : r > (2 * n) / 3 ? "ev-good" : r <= n / 3 ? "ev-bad" : "");

  function stripHTML(p, ctx) {
    return `<div class="rs-strip">${R.TABS.map((c) => {
      const q = R.propFor(p, c);
      const has = ctx.games.some((x) => bagVal(x.bag, c) != null);
      return `<button class="rs-tab ${ctx.code === c ? "active" : ""}" data-rs-code="${c}" ${has ? "" : "disabled title=\"data unavailable\""}>
        <b>${esc(R.LABEL[c] || c)}</b><small>${q ? esc(q.line) : has ? "no line" : "n/a"}</small></button>`;
    }).join("")}</div>`;
  }

  function tfCards(tfs, ctx, line, side) {
    const st = rs();
    return `<div class="rs-tfs">${["L5", "L10", "L15", "Season", "H2H"].map((k) => {
      const s = R.summary(tfs[k], ctx.code, line, side);
      const lab = k === "H2H" ? `H2H ${esc(ctx.opp || "")}` : k;
      return `<button class="rs-tf ${st.tf === k ? "active" : ""}" data-rs-tf="${k}">
        <span class="rs-tf-k">${lab}</span>
        <b class="rs-tf-rate ${tone(s.rate)}" data-rs-rate="${k}">${s.n ? pc(s.rate) : "—"}</b>
        <small data-rs-frac="${k}">${s.n ? `${s.h}/${s.n}` : "0 games"}</small>
        <small>Avg ${s.avg == null ? "—" : fmt(s.avg)} · Med ${s.med == null ? "—" : fmt(s.med)}</small></button>`;
    }).join("")}</div>`;
  }

  function chartHTML(list, ctx, line, side) {
    if (!list.length) return `<div class="sc-na">No games match these filters.</div>`;
    const vals = list.map((x) => bagVal(x.bag, ctx.code));
    const maxV = Math.max(line != null ? line * 1.25 : 1, ...vals, 1);
    const bars = list.map((x, i) => {
      const v = vals[i];
      const hit = line != null && isHit(v, line, side);
      const push = line != null && isPush(v, line);
      const d = x.d ? `${Number(x.d.slice(5, 7))}/${Number(x.d.slice(8, 10))}` : "";
      return `<div class="bar-col" title="${esc(x.d)} ${x.home ? "vs" : "@"} ${esc(x.opp)} ${esc(x.szn || "")}${x.res ? ` · ${x.res} ${x.mg > 0 ? "+" : ""}${x.mg}` : ""}: ${fmt(v)}${num(x.min) != null ? ` in ${fmt(x.min, 0)} min` : ""}${push ? " · push" : ""}">
        <div class="bar-fill ${line == null ? "" : push ? "push" : hit ? "hit" : "miss"}" data-rs-v="${v}" style="height:${Math.max(2, (v / maxV) * 100)}%"><span class="bar-val">${fmt(v)}</span></div>
        <span class="bar-opp">${x.home ? "" : "@"}${esc(x.opp)}<br/><em>${d}</em>${rs().tf === "H2H" || rs().tf === "L15" ? `<br/><small class="season-tag">${esc(x.szn || "")}</small>` : ""}</span></div>`;
    }).join("");
    const lb = line == null ? 0 : (line / maxV) * 100;
    return `<div class="chart-box tall h2h rs-chart" data-rs-max="${maxV}"><div class="plot">${line == null ? "" : `<div class="chart-line-marker" id="rs-line-marker" style="bottom:${lb.toFixed(1)}%"><span class="chart-line-label">${esc(line)}</span></div>`}${bars}</div></div>`;
  }

  function sliderHTML(ctx, line, posted) {
    const vals = ctx.games.map((x) => bagVal(x.bag, ctx.code)).filter((v) => v != null);
    if (!vals.length) return "";
    const { lo, hi, main } = R.lineBounds(ctx, line, posted);
    const v = line == null ? 0.5 : line;
    const shown = R.fmtLine(v);
    const over = num(rs().line[ctx.code]) != null;
    return `<div class="rs-slider"><label>Alt line <b id="rs-line-val">${esc(shown)}</b>${posted ? ` <small>posted ${esc(posted.line)} (${esc(posted.line_source || "Underdog")})</small>` : ` <small>no posted line for ${esc(R.LABEL[ctx.code] || ctx.code)} · price —</small>`}</label>
      <div class="rs-line-row">
        <button type="button" class="rs-step" data-rs-line-step="-0.5" aria-label="Lower line by 0.5">−</button>
        <input type="range" id="rs-line" data-rs-line="1" min="${lo}" max="${hi}" step="0.5" value="${v}" aria-valuemin="${lo}" aria-valuemax="${hi}" aria-valuenow="${v}" aria-label="Alt line slider" />
        <button type="button" class="rs-step" data-rs-line-step="0.5" aria-label="Raise line by 0.5">+</button>
        <input type="text" inputmode="decimal" id="rs-line-input" class="rs-line-input" data-rs-line-input="1" value="${esc(shown)}" aria-label="Alt line" />
        <button type="button" class="mini-btn" data-rs-line-reset="1" ${over ? "" : "disabled " }title="Reset to the posted line (${esc(R.fmtLine(main))})">Reset</button>
      </div></div>`;
  }

  function filterRow(f, stt, active) {
    const s = stt[f.id] || { ok: false, why: NA };
    const q = (rs().q || "").toLowerCase();
    if (q && !f.label.toLowerCase().includes(q) && !f.group.toLowerCase().includes(q)) return "";
    if (!s.ok) return `<div class="rs-frow disabled" data-rs-fna="${f.id}" title="${esc(s.why || NA)}"><span>${esc(f.label)}</span><small>${NA}</small></div>`;
    return `<button class="rs-frow ${active ? "on" : ""}" data-rs-add="${f.id}"><span>${esc(f.label)}</span><small>${active ? "on" : `${s.n} games`}${f.note ? ` · ${esc(f.note)}` : f.rank ? ` · ${RANK_NOTE}` : ""}</small></button>`;
  }

  function activeEditors(stt) {
    const st = rs();
    const ids = Object.keys(st.rf);
    if (!ids.length) return `<div class="dim small">No active filters. Pick one from the list.</div>`;
    return ids.map((id) => {
      const f = F.find((x) => x.id === id);
      if (!f) return "";
      const v = st.rf[id];
      if (f.kind === "dow") {
        return `<div class="rs-active"><b>${esc(f.label)}</b><span class="rs-dows">${DOW.map((d, i) => `<button class="quick-chip ${v.includes(i) ? "on" : ""}" data-rs-dow="${i}">${d}</button>`).join("")}</span><button class="mini-btn" data-rs-del="${id}">×</button></div>`;
      }
      const type = f.kind === "date" ? "date" : "number";
      return `<div class="rs-active"><b>${esc(f.label)}</b>
        <input type="${type}" class="rs-in" data-rs-lo="${id}" value="${esc(v[0])}" /> – <input type="${type}" class="rs-in" data-rs-hi="${id}" value="${esc(v[1])}" />
        <small>${stt[id] ? `range ${esc(stt[id].lo)}–${esc(stt[id].hi)}` : ""}</small><button class="mini-btn" data-rs-del="${id}">×</button></div>`;
    }).join("");
  }

  function splitsHTML(list, ctx, line, side) {
    const st = rs();
    const row = (k, val, label, xs) => {
      const s = R.summary(xs, ctx.code, line, side);
      const on = st.split[k] === val;
      return `<button class="rs-split ${on ? "on" : ""}" data-rs-split="${k}:${val}"><span>${label}</span><b class="${tone(s.rate)}">${s.n ? `${s.h}/${s.n} · ${pc(s.rate)}` : "0 games"}</b><small>avg ${s.avg == null ? "—" : fmt(s.avg)}</small></button>`;
    };
    const base = R.apply(ctx.games, ctx, { rf: st.rf, split: {}, wo: st.wo }).filter((x) => bagVal(x.bag, ctx.code) != null);
    return `<div class="rs-splits">
      ${row("ha", "home", "Home", base.filter((x) => x.home))}${row("ha", "away", "Away", base.filter((x) => !x.home))}
      ${row("wl", "W", "Wins", base.filter((x) => x.res === "W"))}${row("wl", "L", "Losses", base.filter((x) => x.res === "L"))}
      ${row("b2b", "b2b", "Back-to-back", base.filter((x) => x.rest === 0))}${row("b2b", "rest", "1+ days rest", base.filter((x) => num(x.rest) != null && x.rest >= 1))}
      ${row("st", "RS", "Regular season", base.filter((x) => x.st === "RS"))}${row("st", "PS", "Postseason", base.filter((x) => x.st === "PS"))}
      <div class="rs-split disabled"><span>NBA Cup</span><small>${NA} — Cup games are not flagged in our box scores</small></div>
    </div><div class="dim small">All seasons in the feed, after the other filters. Postseason = play-in + playoffs.</div>`;
  }

  function woHTML(ctx) {
    const st = rs();
    const wo2 = (ctx.pl && ctx.pl.wo2) || {};
    const names = Object.keys(wo2);
    if (!names.length) return `<div class="rs-split disabled"><span>W/O players</span><small>${NA} — no on/off history for this player in the feed</small></div>`;
    const q = (st.woq || "").toLowerCase();
    const shown = names.filter((n) => !q || n.toLowerCase().includes(q)).sort((a, b) => (wo2[a].t === wo2[b].t ? a.localeCompare(b) : wo2[a].t === "tm" ? -1 : 1)).slice(0, 14);
    const chips = st.wo.map((w, i) => `<span class="rs-chip ${w.m === "+" ? "plus" : "minus"}">${w.m === "+" ? "+" : "−"} ${esc(w.n)}<button data-rs-wodel="${i}" title="Remove">×</button></span>`).join("");
    return `<div class="rs-wo">${chips ? `<div class="rs-chips">${chips}</div>` : ""}
      <input class="rs-search" id="rs-wo-search" data-rs-woq="1" placeholder="Search teammates and ${esc(ctx.opp || "opponent")} players…" value="${esc(st.woq || "")}" />
      <div class="rs-wolist">${shown.map((n) => `<div class="rs-worow"><span>${esc(n)} <small>${wo2[n].t === "tm" ? "teammate" : esc(ctx.opp || "opp")} · on ${wo2[n].on.length} / off ${wo2[n].off.length}</small></span>
        <button class="mini-btn" data-rs-wo="+|${esc(n)}" title="Games he played">+</button><button class="mini-btn" data-rs-wo="-|${esc(n)}" title="Games he sat">−</button></div>`).join("")}</div>
      <div class="dim small">+ = games he played, − = games he sat (on that team's roster window). From box scores, all seasons in the feed.</div></div>`;
  }

  function setsHTML() {
    const sets = R.loadSets();
    return `<div class="rs-sets"><input class="rs-search" id="rs-set-name" data-rs-setname="1" placeholder="Name this filter set" value="${esc(rs().setName || "")}" />
      <button class="mini-btn" data-rs-save="1">Save</button><button class="mini-btn" data-rs-clear="1">Clear all</button>
      ${sets.length ? `<div class="rs-chips">${sets.map((s) => `<span class="rs-chip"><button class="link-btn" data-rs-load="${esc(s.name)}">${esc(s.name)}</button><button data-rs-setdel="${esc(s.name)}" title="Delete">×</button></span>`).join("")}</div>` : `<div class="dim small">Saved sets stay on this computer.</div>`}</div>`;
  }

  function filterPanel(ctx, stt, line, side) {
    const st = rs();
    const sug = R.suggest(ctx.games, ctx, line, side);
    const groups = R.GROUPS.filter((g) => !["Suggested", "Splits", "W/O Players"].includes(g));
    return `<div class="panel-card rs-panel"><div class="panel-head"><div class="panel-title">Filters</div><div class="dim small">${Object.keys(st.rf).length + Object.values(st.split).filter(Boolean).length + st.wo.length} active</div></div>
      ${setsHTML()}
      <div class="rs-group"><h4>Suggested vs ${esc(ctx.opp || "")}</h4>${sug && sug.chips && sug.chips.length ? `<div class="rs-chips">${sug.chips.map((c) =>
        `<button class="suggest-chip" data-rs-suggest="${esc(JSON.stringify(c.set))}">${esc(c.label)} <b class="${tone(c.s.rate)}">${c.s.h}/${c.s.n}</b> <small>${c.diff >= 0 ? "+" : ""}${Math.round(c.diff * 100)} pts vs ${pc(sug.base.rate)}</small></button>`).join("")}</div>`
        : `<div class="dim small">${line == null ? "Needs a line." : "Not enough games this and last season to suggest a filter."}</div>`}</div>
      <div class="rs-group"><h4>Active</h4>${activeEditors(stt)}</div>
      <input class="rs-search" id="rs-filter-search" data-rs-q="1" placeholder="Search filters…" value="${esc(st.q || "")}" />
      ${groups.map((g) => { const fs = F.filter((f) => f.group === g); const why = [...new Set(fs.filter((f) => stt[f.id] && !stt[f.id].ok).map((f) => stt[f.id].why).filter((w) => w && w !== NA))];
        return `<div class="rs-group"><h4>${esc(g)}</h4>${fs.map((f) => filterRow(f, stt, !!st.rf[f.id])).join("")}${why.map((w) => `<div class="dim small rs-why">${esc(w)}</div>`).join("")}</div>`; }).join("")}
      <div class="rs-group"><h4>Splits</h4>${splitsHTML(null, ctx, line, side)}</div>
      <div class="rs-group"><h4>W/O Players</h4>${woHTML(ctx)}</div>
    </div>`;
  }

  function defensePanel(ctx) {
    const rows = POS.map((c) => {
      const r = posRank(ctx.pos, ctx.opp, c);
      let v = null;
      if (c === "FG%" || c === "FT%") { const t = feed().pos_pct && feed().pos_pct[String(ctx.pos || "").toUpperCase()[0]]; const row = t && tget(t, ctx.opp); v = row ? row[c] : null; }
      else { const d = S.dvpRank("NBA", ctx.pos, ctx.opp, c) || S.dvpRank("NBA", ctx.pos, canon(ctx.opp), c); v = d ? d.value : null; }
      return [`${c === "STOCKS" ? "Stocks" : c} vs ${String(ctx.pos || "").toUpperCase()[0] || "pos"}`, v, r];
    });
    const td = feed().team_def;
    const trow = td && tget(td.teams, ctx.opp);
    const team = [["DEF rating", "DEFRTG"], ["Pace (poss/g)", "PACE"], ["PTS allowed", "PTS"], ["FG% allowed", "FG%"], ["3P% allowed", "3P%"], ["REB allowed", "REB"], ["AST allowed", "AST"], ["3PM allowed", "3PM"], ["FTA allowed", "FTA"], ["TO forced", "TO"]]
      .map(([l, k]) => [l, trow ? trow[k] : null, trow && trow.rk ? trow.rk[k] : null]);
    const line = ([l, v, r], pace) => `<tr><td>${esc(l)}</td><td>${v == null ? `<span class="dim">${NA}</span>` : fmt(v)}</td><td class="${pace ? "" : rankTone(r)}">${r == null ? "—" : `#${r}`}</td></tr>`;
    return `<div class="panel-card"><div class="panel-head"><div class="panel-title">${esc(ctx.opp || "Opponent")} defense</div><div class="dim small">rank 1 = toughest (allows the least); pace 1 = slowest</div></div>
      <table class="mini-table"><thead><tr><th>Vs position</th><th>Allowed / g</th><th>Rank</th></tr></thead><tbody>${rows.map((r) => line(r)).join("")}</tbody></table>
      <table class="mini-table"><thead><tr><th>Team</th><th>Value</th><th>Rank</th></tr></thead><tbody>${trow ? team.map((r) => line(r, r[0].startsWith("Pace"))).join("") : `<tr><td colspan="3" class="dim">${NA}</td></tr>`}</tbody></table>
      ${td ? `<div class="dim small">${esc(td.source || "")}, ${esc(td.season || "")}.</div>` : ""}</div>`;
  }

  function averagesBlock(ctx) {
    const g = ctx.games;
    const cur = ctx.season, last = seasonsBack(cur, 2)[1];
    const cols = [["This season", g.filter((x) => x.szn === cur)], ["Last season", g.filter((x) => x.szn === last)],
      ["Home", g.filter((x) => x.szn === cur && x.home)], ["Away", g.filter((x) => x.szn === cur && !x.home)], [`vs ${ctx.opp || "opp"} (all)`, g.filter((x) => ctx.opp && R.sameTeam(x.opp, ctx.opp))]];
    const rows = [["MIN", (x) => num(x.min)], ["PTS", (x) => bagVal(x.bag, "PTS")], ["REB", (x) => bagVal(x.bag, "REB")], ["AST", (x) => bagVal(x.bag, "AST")],
      ["3PM", (x) => bagVal(x.bag, "3PM")], ["PRA", (x) => bagVal(x.bag, "PRA")], ["STL", (x) => bagVal(x.bag, "STL")], ["BLK", (x) => bagVal(x.bag, "BLK")],
      ["TO", (x) => bagVal(x.bag, "TO")], ["FGA", (x) => bagVal(x.bag, "FGA")], ["FTA", (x) => bagVal(x.bag, "FTA")], ["Usage%", (x) => num(x.usg)]];
    const av = (xs, fn) => { const v = xs.map(fn).filter((y) => y != null); return v.length ? fmt(v.reduce((a, b) => a + b, 0) / v.length) : "—"; };
    const pctRow = (xs, m, a) => { let M = 0, A = 0; xs.forEach((x) => { const mm = num(x.bag[m]), aa = m === "3PM" ? bagVal(x.bag, "3PA") : num(x.bag[a]); if (mm != null && aa != null) { M += mm; A += aa; } }); return A ? `${(100 * M / A).toFixed(1)}%` : "—"; };
    return `<div class="panel-card"><div class="panel-head"><div class="panel-title">Season averages</div><div class="dim small">per game, from box scores</div></div>
      <table class="mini-table"><thead><tr><th></th>${cols.map(([l]) => `<th>${esc(l)}</th>`).join("")}</tr></thead><tbody>
      <tr><td>Games</td>${cols.map(([, xs]) => `<td>${xs.length}</td>`).join("")}</tr>
      ${rows.map(([l, fn]) => `<tr><td>${l}</td>${cols.map(([, xs]) => `<td>${av(xs, fn)}</td>`).join("")}</tr>`).join("")}
      <tr><td>FG%</td>${cols.map(([, xs]) => `<td>${pctRow(xs, "FGM", "FGA")}</td>`).join("")}</tr>
      <tr><td>3P%</td>${cols.map(([, xs]) => `<td>${pctRow(xs, "3PM", "3PA")}</td>`).join("")}</tr>
      <tr><td>FT%</td>${cols.map(([, xs]) => `<td>${pctRow(xs, "FTM", "FTA")}</td>`).join("")}</tr>
      </tbody></table><div class="dim small">Older-season files have no 3PA, so 3P% there is "—".</div></div>`;
  }

  S.researchBody = function (p) {
    const pl = S.player(S.playerKeyOf(p));
    if (!pl) return `<div class="panel-card"><div class="sc-na">No game log for this player: ${NA}.</div></div>`;
    const st = rs();
    if (!st.code || st.pid !== p.id) { st.code = R.TABS.includes(p.stat) ? p.stat : "PTS"; st.pid = p.id; }
    const ctx = R.context(p, pl, st.code);
    const posted = R.propFor(p, st.code);
    const side = state.side || "over";
    const line = R.lineFor(ctx, posted);
    const stt = R.filterStatus(ctx.games, ctx);
    const list = R.apply(ctx.games, ctx);
    const tfs = R.timeframes(list, ctx, st.h2hRange);
    const shown = tfs[st.tf] || tfs.L10;
    R._last = { ctx, tfs, side, shown, posted };
    const seasons = tfs._h2hSeasons;
    const range = st.tf === "H2H" ? (seasons.length >= 2 ? `<div class="h2h-range">${[["this", "This season"], ["l2", "Last 2"], ["l3", "Last 3"], ["all", "All available"]].map(([k, l]) =>
      `<button class="window-tab ${st.h2hRange === k ? "active" : ""}" data-rs-h2h="${k}">${l}</button>`).join("")}</div>` : `<div class="dim small">H2H: ${seasons.length ? `${esc(seasons[0])} only` : "no games"}; older seasons: ${NA}.</div>`) : "";
    const s = R.summary(shown, st.code, line, side);
    return `<div class="rs-wrap">
      ${stripHTML(p, ctx)}
      <div class="player-grid"><div class="panel-card">
        <div class="panel-head"><div class="panel-title"><span>${esc(R.LABEL[st.code] || st.code)} ${esc(S.sideLabel ? S.sideLabel(side) : side)} <b id="rs-head-line">${line == null ? "—" : esc(R.fmtLine(line))}</b></span>
          <span class="micro-tag ${tone(s.rate)}" id="rs-head-rate">${s.n ? `${s.h}/${s.n} (${pc(s.rate)})` : "0 games"}</span></div>
          <div class="dim small">${list.length} of ${ctx.games.length} games after filters · seasons ${esc([...new Set(ctx.games.map((x) => x.szn))].sort()[0] || "")}–${esc(ctx.season)}</div></div>
        ${tfCards(tfs, ctx, line, side)}${range}
        ${chartHTML(shown, ctx, line, side)}
        ${sliderHTML(ctx, line, posted)}
        <div class="dim small">Hit rates, averages and medians recompute with every filter and line. Models are unproven; this is history, not a prediction.</div>
      </div>${filterPanel(ctx, stt, line, side)}</div>
      <div class="player-grid even">${defensePanel(ctx)}${averagesBlock(ctx)}</div>
    </div>`;
  };

  // live alt-line: recolor bars and recompute cards without a full re-render
  R.syncLineControls = function (v) {
    if (typeof document === "undefined") return;
    const shown = R.fmtLine(v);
    const s = document.getElementById("rs-line");
    const inp = document.getElementById("rs-line-input");
    const lab = document.getElementById("rs-line-val");
    const head = document.getElementById("rs-head-line");
    if (s) { s.value = v; s.setAttribute("aria-valuenow", String(v)); }
    if (inp && document.activeElement !== inp) inp.value = shown;
    if (lab) lab.textContent = shown;
    if (head) head.textContent = shown || "—";
    const rst = document.querySelector("[data-rs-line-reset]");
    if (rst) rst.disabled = false;
  };
  R.liveLine = function (v) {
    const L = R._last;
    if (!L || typeof document === "undefined") return;
    rs().line[L.ctx.code] = v;
    R.syncLineControls(v);
    document.querySelectorAll("[data-rs-v]").forEach((el) => {
      const val = Number(el.dataset.rsV);
      const push = isPush(val, v);
      const hit = isHit(val, v, L.side);
      el.classList.toggle("push", push);
      el.classList.toggle("hit", !push && hit);
      el.classList.toggle("miss", !push && !hit);
    });
    const box = document.querySelector(".rs-chart");
    const mk = document.getElementById("rs-line-marker");
    if (box && mk) { mk.style.bottom = `${((v / Number(box.dataset.rsMax)) * 100).toFixed(1)}%`; const t = mk.querySelector(".chart-line-label"); if (t) t.textContent = R.fmtLine(v); }
    for (const k of ["L5", "L10", "L15", "Season", "H2H"]) {
      const s = R.summary(L.tfs[k], L.ctx.code, v, L.side);
      const a = document.querySelector(`[data-rs-rate="${k}"]`), b = document.querySelector(`[data-rs-frac="${k}"]`);
      if (a) { a.textContent = s.n ? pc(s.rate) : "—"; a.className = `rs-tf-rate ${tone(s.rate)}`; }
      if (b) b.textContent = s.n ? `${s.h}/${s.n}` : "0 games";
    }
    const s = R.summary(L.shown, L.ctx.code, v, L.side);
    const hr = document.getElementById("rs-head-rate"); if (hr) { hr.textContent = s.n ? `${s.h}/${s.n} (${pc(s.rate)})` : "0 games"; hr.className = `micro-tag ${tone(s.rate)}`; }
  };
  R.commitLine = function (v) {
    if (!Number.isFinite(v)) return false;
    v = Number(v);
    const L = R._last;
    const st = rs();
    const code = (L && L.ctx && L.ctx.code) || st.code;
    st.line[code] = v;
    const slider = typeof document !== "undefined" && document.getElementById("rs-line");
    const box = typeof document !== "undefined" && document.querySelector(".rs-chart");
    const out = slider && (v < Number(slider.min) - 1e-9 || v > Number(slider.max) + 1e-9);
    const offChart = box && v > Number(box.dataset.rsMax);
    if ((out || offChart) && typeof S.render === "function") { S.render(); return true; }
    R.liveLine(v);
    return true;
  };
  R.applyTypedLine = function (raw) {
    const v = R.parseLine(raw);
    if (v == null) {
      const L = R._last;
      const cur = L ? R.lineFor(L.ctx, L.posted) : rs().line[rs().code];
      const inp = typeof document !== "undefined" && document.getElementById("rs-line-input");
      if (inp) inp.value = cur == null ? "" : R.fmtLine(cur);
      return false;
    }
    return R.commitLine(v);
  };

  // ---------------------------------------------------------------- events
  S.uiHandlers.push(function (type, t, e) {
    const d = (t && t.dataset) || {};
    const st = rs();
    const rerender = () => { S.render(); return true; };
    if (type === "click") {
      if (d.rsCode) {
        const p = idx.props[state.propId];
        const q = p && R.propFor(p, d.rsCode);
        if (q && q.id !== state.propId) { st.code = d.rsCode; st.pid = q.id; const keep = { rf: st.rf, split: st.split, wo: st.wo, tf: st.tf }; S.openProp(q.id, state.side); Object.assign(rs(), keep, { code: d.rsCode, pid: q.id }); state.playerTab = "research"; return true; }
        st.code = d.rsCode; return rerender();
      }
      if (d.rsTf) { st.tf = d.rsTf; return rerender(); }
      if (d.rsH2h) { st.h2hRange = d.rsH2h; return rerender(); }
      if (d.rsAdd) {
        if (st.rf[d.rsAdd]) { delete st.rf[d.rsAdd]; return rerender(); }
        const f = F.find((x) => x.id === d.rsAdd); const p = idx.props[state.propId]; const pl = p && S.player(S.playerKeyOf(p));
        if (!f || !pl) return true;
        const s = R.filterStatus(R.games(pl), R.context(p, pl, st.code))[f.id];
        if (!s || !s.ok) return true;
        st.rf[f.id] = f.kind === "dow" ? [0, 1, 2, 3, 4, 5, 6] : [s.lo, s.hi];
        return rerender();
      }
      if (d.rsDel) { delete st.rf[d.rsDel]; return rerender(); }
      if (d.rsDow != null && st.rf.dow) { const i = Number(d.rsDow); st.rf.dow = st.rf.dow.includes(i) ? st.rf.dow.filter((x) => x !== i) : st.rf.dow.concat(i); return rerender(); }
      if (d.rsSplit) { const [k, v] = d.rsSplit.split(":"); st.split[k] = st.split[k] === v ? null : v; return rerender(); }
      if (d.rsWo) { const [m, ...rest] = d.rsWo.split("|"); const n = rest.join("|"); st.wo = st.wo.filter((w) => w.n !== n).concat({ n, m }); return rerender(); }
      if (d.rsWodel != null) { st.wo.splice(Number(d.rsWodel), 1); return rerender(); }
      if (d.rsSuggest) { try { const set = JSON.parse(d.rsSuggest); Object.assign(st.rf, set.rf || {}); Object.assign(st.split, set.split || {}); } catch { /* ignore */ } return rerender(); }
      if (d.rsSave) { R.saveSet(st.setName); st.setName = ""; return rerender(); }
      if (d.rsLoad) { R.applySet(d.rsLoad); return rerender(); }
      if (d.rsSetdel) { R.deleteSet(d.rsSetdel); return rerender(); }
      if (d.rsClear) { st.rf = {}; st.split = {}; st.wo = []; return rerender(); }
      if (d.rsLineReset) { delete st.line[st.code]; return rerender(); }
      if (d.rsLineStep) {
        const L = R._last;
        const cur = num(st.line[st.code]) != null ? Number(st.line[st.code]) : (L ? R.lineFor(L.ctx, L.posted) : 0.5);
        const next = Math.min(LINE_MAX, Math.max(LINE_MIN, Number((Number(cur) + Number(d.rsLineStep)).toFixed(8))));
        R.commitLine(next);
        return true;
      }
      return false;
    }
    if (type === "keydown") {
      if (d.rsLineInput && e && e.key === "Enter") { if (e.preventDefault) e.preventDefault(); R.applyTypedLine(t.value); return true; }
      return false;
    }
    if (type === "blur") {
      if (d.rsLineInput) { R.applyTypedLine(t.value); return true; }
      return false;
    }
    if (type === "input") {
      if (d.rsLine) { R.liveLine(Number(t.value)); return true; }
      if (d.rsLineInput) return true;
      if (d.rsQ) { st.q = t.value; return rerender(); }
      if (d.rsWoq) { st.woq = t.value; return rerender(); }
      if (d.rsSetname) { st.setName = t.value; return true; }
      return false;
    }
    if (type === "change") {
      if (d.rsLineInput) { R.applyTypedLine(t.value); return true; }
      if (d.rsLine) { st.line[st.code] = Number(t.value); return rerender(); }
      if (d.rsLo || d.rsHi) {
        const id = d.rsLo || d.rsHi; const f = F.find((x) => x.id === id);
        if (!st.rf[id] || !f) return true;
        const v = f.kind === "date" ? t.value : Number(t.value);
        if (f.kind !== "date" && !Number.isFinite(v)) return true;
        st.rf[id][d.rsLo ? 0 : 1] = v;
        if (st.rf[id][0] > st.rf[id][1]) st.rf[id].reverse();
        return rerender();
      }
      return false;
    }
    return false;
  });
})();
