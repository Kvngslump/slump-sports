/* Game-log helpers shared by Trends and Cheat sheets (ported from the desktop app's research.js / core.js).
   Everything comes from the feed's game logs, DvP and team-defense tables. Nothing is filled in. */
"use strict";
(function () {
  const L = window.Lib;
  const num = L.num;
  const PARTS = { PR: ["PTS", "REB"], PA: ["PTS", "AST"], RA: ["REB", "AST"], PRA: ["PTS", "REB", "AST"], STOCKS: ["STL", "BLK"] };
  const CANON = { NYK: "NY", GSW: "GS", SAS: "SA", NOP: "NO", UTA: "UTAH", WAS: "WSH", PHO: "PHX" };
  const canon = (t) => { const u = String(t || "").toUpperCase(); return CANON[u] || u; };
  function tget(obj, team) {
    if (!obj || !team) return null;
    const c = canon(team);
    if (obj[team]) return obj[team];
    if (obj[c]) return obj[c];
    for (const [a, b] of Object.entries(CANON)) if (b === c && obj[a]) return obj[a];
    return null;
  }
  const sameTeam = (a, b) => !!a && !!b && canon(a) === canon(b);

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
  function seasonLabel(d) {
    const dt = new Date(`${String(d).slice(0, 10)}T12:00:00`);
    if (isNaN(dt)) return null;
    const y = dt.getMonth() >= 8 ? dt.getFullYear() : dt.getFullYear() - 1;
    return `${y}-${String(y + 1).slice(-2)}`;
  }
  const cache = new WeakMap();
  function games(pl) {
    if (!pl) return [];
    if (cache.has(pl)) return cache.get(pl);
    const cur = {};
    (pl.log || []).forEach((g) => { if (g.gid) cur[g.gid] = g; });
    const src = Array.isArray(pl.h2h_log) && pl.h2h_log.length ? pl.h2h_log : null;
    const out = [], seen = new Set();
    const mk = (r, i) => {
      const c = r.gid && cur[r.gid];
      const bag = Object.assign({}, r.s && typeof r.s === "object" ? r.s : r, c && c.s ? c.s : {});
      const d = String(r.d || r.date || "").slice(0, 10);
      return { i, gid: r.gid || null, d, szn: r.season_label || r.season || r.szn || seasonLabel(d), opp: r.opp, team: r.team,
        home: r.home === true || r.home === 1 || r.home === "1", bag,
        rest: num(r.rest) != null ? r.rest : c && num(c.rest) != null ? c.rest : null };
    };
    if (src) src.forEach((r, i) => { const x = mk(r, i); out.push(x); seen.add(x.gid || x.d); });
    (pl.log || []).forEach((r) => { if (!seen.has(r.gid || r.d)) { out.push(mk(r, -1)); seen.add(r.gid || r.d); } });
    out.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
    cache.set(pl, out);
    return out;
  }
  const curSeason = (gs) => gs.reduce((m, x) => (x.szn && x.szn > m ? x.szn : m), "");
  const teamDefRank = (feed, team, key) => {
    const td = feed && feed.team_def;
    const row = td && tget(td.teams, team);
    return row && row.rk && num(row.rk[key]) != null ? row.rk[key] : null;
  };
  const dvpPos = (pos) => { const p = String(pos || "").toUpperCase()[0]; return ["G", "F", "C"].includes(p) ? p : null; };
  function dvpRankRaw(feed, sport, pos, team, code) {
    if (sport === "NFL") {
      const t = feed && feed.dvp_nfl && feed.dvp_nfl.table;
      const P = String(pos || "").toUpperCase();
      const row = t && t[P] && tget(t[P], team);
      const r = row && row[`${code} rk`];
      return num(r) == null ? null : { rank: r, n: Object.keys(t[P]).length, value: row[code] };
    }
    const d = feed && feed.dvp;
    if (sport !== "NBA" || !d || !d.table) return null;
    const P = dvpPos(pos); if (!P || !d.table[P]) return null;
    const tbl = d.table[P];
    const row = tget(tbl, team);
    if (!row) return null;
    const parts = PARTS[code] || [code];
    if (parts.length === 1) {
      const r = row[`${parts[0]} rk`];
      return num(r) == null ? null : { rank: r, n: Object.keys(tbl).length, value: row[parts[0]] };
    }
    if (!parts.every((c) => num(row[c]) != null)) return null;
    const sums = Object.entries(tbl).map(([t, rw]) => [t, parts.reduce((a, c) => a + (rw[c] || 0), 0)]).sort((a, b) => a[1] - b[1]);
    const mine = parts.reduce((a, c) => a + row[c], 0);
    const i = sums.findIndex(([, v]) => v === mine);
    return { rank: i + 1, n: sums.length, value: mine };
  }
  const dvpRank = (feed, sport, pos, team, code) => dvpRankRaw(feed, sport, pos, team, code) || dvpRankRaw(feed, sport, pos, canon(team), code);

  window.Res = { PARTS, canon, tget, sameTeam, bagVal, games, curSeason, teamDefRank, dvpRank, seasonLabel };
})();
