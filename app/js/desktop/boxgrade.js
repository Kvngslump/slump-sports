/* Vendored unchanged from slump-desktop app/js/boxgrade.js @ f12674a by tools/sync-desktop.sh. Edit the desktop copy, then re-sync. */
/* Shared box-score grading for saved slips (desktop Tracker and phone Tracker).
   Pipeline day files first (data/box/{sport}/{date}.json.gz), then a public ESPN
   (or NBA.com) fallback. Game-line legs are left pending. Nothing is invented.
   1.7.8: a leg is graded only when its game is final; live games stay pending (an Over already
   past the line counts as a hit early). */
"use strict";
(function (root) {
  const B = {};
  B.GAME_STATS = ["SPREAD", "GAME_TOTAL", "TEAM_TOTAL", "ML"];
  B.isGameLeg = (leg) => B.GAME_STATS.includes(String((leg && leg.stat) || "").toUpperCase());
  B.pkOf = (name) => String(name || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim();
  const num = (v) => (typeof v === "number" && isFinite(v) ? v : null);
  B.num = num;
  B.PARTS = { PR: ["PTS", "REB"], PA: ["PTS", "AST"], RA: ["REB", "AST"], PRA: ["PTS", "REB", "AST"], STOCKS: ["STL", "BLK"], RUSH_REC_YDS: ["RUSH_YDS", "REC_YDS"], PASS_RUSH_YDS: ["PASS_YDS", "RUSH_YDS"] };

  const PC = () => root.PeriodsCore || null;
  B.isPeriodLeg = (leg) => !!(PC() && PC().isPeriod(leg && leg.stat));
  B.bagVal = function (bag, code) {
    if (!bag) return null;
    const c = String(code || "").toUpperCase();
    if (PC() && PC().isPeriod(c)) return PC().valueFromBag(c, bag);   // quarter / half: only from period totals, never guessed
    if (c === "3PA") return num(bag["3PA"]) != null ? bag["3PA"] : num(bag.FG3A) != null ? bag.FG3A : null;
    if (c === "DD" || c === "TD") {
      const xs = ["PTS", "REB", "AST"].map((k) => bag[k]);
      if (xs.some((v) => num(v) == null)) return null;
      const n = xs.filter((v) => v >= 10).length;
      return n >= (c === "DD" ? 2 : 3) ? 1 : 0;
    }
    if (B.PARTS[c]) return B.PARTS[c].every((k) => num(bag[k]) != null) ? B.PARTS[c].reduce((a, k) => a + bag[k], 0) : null;
    return num(bag[c]) != null ? bag[c] : null;
  };

  function asPlayer(p) {
    if (!p) return null;
    if (Array.isArray(p)) return { id: String(p[0] || ""), name: p[1] || "", team: p[2] || "", pos: p[3] || "", stats: p[4] && typeof p[4] === "object" ? p[4] : {} };
    const stats = p.stats && typeof p.stats === "object" ? p.stats : (p.s && typeof p.s === "object" ? p.s : {});
    return { id: String(p.id || p.espn_id || ""), name: p.name || p.player || "", team: p.team || "", pos: p.pos || "", stats };
  }
  function asDnp(p) {
    if (!p) return null;
    if (Array.isArray(p)) return { id: String(p[0] || ""), name: p[1] || "", team: p[2] || "", reason: p[3] || "DNP" };
    return { id: String(p.id || ""), name: p.name || p.player || "", team: p.team || "", reason: p.reason || "DNP" };
  }

  B.normalizeDay = function (raw) {
    if (!raw || typeof raw !== "object") return null;
    const games = (raw.games || []).map((g) => ({
      id: String(g.id || g.espn_id || ""),
      start: g.start || g.date || null,
      state: g.state || "",
      detail: g.detail || "",
      home: g.home || (g.home_abbr) || null,
      away: g.away || (g.away_abbr) || null,
      players: (g.players || []).map(asPlayer).filter(Boolean),
      dnp: (g.dnp || []).map(asDnp).filter(Boolean),
      periods: g.periods && typeof g.periods === "object" ? g.periods : {},
    }));
    // 1.8.6: games may carry "periods" ({espn id: {PTS:[q1..q4,ot], REB, AST}}). Merge each player's period totals
    // into his stats as flat PTS_1Q / PTS_1H ... keys so grading and live slips read them like any other stat.
    for (const g of games) {
      const per = g.periods || {};
      for (const p of g.players) if (per[p.id] && PC()) p.stats = Object.assign({}, p.stats, PC().flat(per[p.id]));
    }
    return {
      date: String(raw.date || "").slice(0, 10),
      sport: String(raw.sport || "").toUpperCase(),
      all_final: raw.all_final === true || (games.length > 0 && games.every((g) => g.state === "post")),
      games,
    };
  };

  B.findInDay = function (day, name, team) {
    const pk = B.pkOf(name);
    if (!day || !pk) return null;
    const wantTeam = team ? String(team).toUpperCase() : null;
    const match = (p) => B.pkOf(p.name) === pk && (!wantTeam || String(p.team || "").toUpperCase() === wantTeam);
    const loose = (p) => B.pkOf(p.name) === pk;
    let hit = null, dnp = null, n = 0;
    for (const g of day.games || []) {
      const p = (g.players || []).find(wantTeam ? match : loose);
      if (p) { hit = { kind: "played", player: p, game: g }; n++; }
      const d = (g.dnp || []).find(wantTeam ? match : loose);
      if (d && !p) dnp = { kind: "dnp", player: d, game: g };
    }
    if (wantTeam) return hit || dnp;
    // Unambiguous name match only — never pick Ausar when the name is Amen, or vice versa.
    if (n === 1) return hit;
    if (n === 0) return dnp;
    return null;
  };

  B.decide = function (actual, line, side) {
    if (num(actual) == null || num(line) == null) return null;
    if (actual === line) return "push";
    const over = side !== "under";
    return (over ? actual > line : actual < line) ? "hit" : "miss";
  };

  B.gradeFromBag = function (leg, bag, extra) {
    const v = B.bagVal(bag, leg.stat);
    const res = B.decide(v, leg.line, leg.side);
    if (res == null) return leg;
    return Object.assign({}, leg, { actual: v, result: res, gradedAt: (extra && extra.gradedAt) || new Date().toISOString(), source: (extra && extra.source) || "box" });
  };

  // A game counts as final only when ESPN says it is over (state "post": Final, Final/OT, ...).
  // Postponed / canceled / suspended games are "post" too but have no final stats.
  B.isFinal = function (g) {
    if (!g || g.state !== "post") return false;
    return !/postpon|cancel|suspend|delay|forfeit/i.test(String(g.detail || ""));
  };
  // A leg that was graded from a box score before 1.7.8 may have come from a live game.
  B.needsRecheck = (leg) => !!leg && (leg.source === "box" || leg.source === "dnp" || leg.source === "live")
    && (leg.result !== "pending" || !!leg.live) && leg.final !== true;

  B.gradeLeg = function (leg, ctx) {
    if (!leg) return leg;
    const recheck = B.needsRecheck(leg);
    if (leg.result !== "pending" && !recheck) return leg;
    if (B.isGameLeg(leg)) return leg;
    const d = (leg.date || (ctx && ctx.date) || "").slice(0, 10);
    const day = ctx && ctx.boxDay;
    const hit = day ? B.findInDay(day, leg.player || "", leg.team) : null;
    if (recheck) {
      // Only the box score can confirm or undo a box-score grade. No box loaded: leave it alone.
      if (!hit) return leg;
      if (B.isFinal(hit.game)) {
        const fresh = B.gradeLeg(Object.assign({}, leg, { result: "pending", actual: null, source: null, final: undefined }), ctx);
        return fresh.result === "pending" ? leg : fresh;
      }
      leg = Object.assign({}, leg, { result: "pending", actual: null, gradedAt: null, source: null, final: undefined });
    }
    const games = ctx && ctx.games;
    if (Array.isArray(games)) {
      // Player feed logs are built from finished games only.
      const g = games.find((x) => x && x.d === d && (!(leg.opp) || !x.opp || !ctx.sameTeam || ctx.sameTeam(x.opp, leg.opp) || x.opp === leg.opp));
      if (g) {
        const bag = g.bag || g.s || g;
        const graded = B.gradeFromBag(leg, bag, { source: "feed" });
        if (graded !== leg) return Object.assign(graded, { final: true, live: null });
      }
    }
    if (hit && B.isFinal(hit.game)) {
      if (hit.kind === "dnp") {
        return Object.assign({}, leg, { actual: null, result: "void", gradedAt: new Date().toISOString(), source: "dnp", final: true, live: null, notes: [leg.notes, hit.player.reason || "DNP"].filter(Boolean).join(" · ") });
      }
      const g = B.gradeFromBag(leg, hit.player.stats, { source: "box" });
      // A final game with no period split for this player: leave the leg pending and say why (never use the full-game box).
      if (g === leg && B.isPeriodLeg(leg)) return Object.assign({}, leg, { ungradable: "No quarter/half box score for this player from ESPN. Enter the result yourself." });
      return g === leg ? leg : Object.assign(g, { final: true, live: null, ungradable: undefined });
    }
    if (hit && hit.kind === "played" && hit.game && hit.game.state === "in") {
      const v = B.bagVal(hit.player.stats, leg.stat);
      const live = v == null ? null : { value: v, detail: String(hit.game.detail || "live") };
      // Counting stats only go up, so an Over that is already past the line is a sure hit.
      if (v != null && leg.side !== "under" && num(leg.line) != null && v > leg.line) {
        return Object.assign({}, leg, { actual: v, result: "hit", gradedAt: new Date().toISOString(), source: "live", final: false, live });
      }
      return live || leg.live ? Object.assign({}, leg, { live }) : leg;
    }
    return leg;
  };

  if (typeof module !== "undefined" && module.exports) module.exports = B;
  root.BoxGrade = B;
  if (root.S) root.S.BoxGrade = B;
})(typeof window !== "undefined" ? window : globalThis);
