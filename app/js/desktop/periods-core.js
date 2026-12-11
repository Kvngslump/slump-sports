/* Vendored unchanged from slump-desktop app/js/periods-core.js @ f12674a by tools/sync-desktop.sh. Edit the desktop copy, then re-sync. */
/* 1.8.6 Player quarter / half props (1Q 2Q 3Q 4Q 1H 2H): codes, labels, and box-score periods from ESPN play-by-play.
   Shared by the desktop (renderer + feed-client.js) and the phone (vendored unchanged by tools/sync-desktop.sh).
   Mirrors engine/periods.py in sportstool-app. NBA points / rebounds / assists only. A player's periods are used
   only when they add up to his box-score totals; otherwise nothing is returned for him (the leg stays pending). */
"use strict";
(function (root) {
  const P = {};
  P.PERIODS = ["1Q", "2Q", "3Q", "4Q", "1H", "2H"];
  P.WORDS = { "1Q": "1st quarter", "2Q": "2nd quarter", "3Q": "3rd quarter", "4Q": "4th quarter", "1H": "1st half", "2H": "2nd half" };
  P.HALF_OF = { "1Q": [1], "2Q": [2], "3Q": [3], "4Q": [4], "1H": [1, 2], "2H": [3, 4] };
  P.NBA_BASES = { PTS: ["PTS"], REB: ["REB"], AST: ["AST"], PRA: ["PTS", "REB", "AST"], PR: ["PTS", "REB"], PA: ["PTS", "AST"], RA: ["REB", "AST"] };
  const RE = /^(.+)_(1Q|2Q|3Q|4Q|1H|2H)$/;
  const num = (v) => (typeof v === "number" && isFinite(v) ? v : null);

  // { base: "PTS", per: "1Q" } for "PTS_1Q"; null for a full-game code.
  P.split = function (code) {
    const m = RE.exec(String(code || "").trim().toUpperCase());
    return m ? { base: m[1], per: m[2] } : null;
  };
  P.isPeriod = (code) => !!P.split(code);
  P.make = (base, per) => base + "_" + per;

  // One period's total from a [q1, q2, q3, q4, ot] list. Halves are Q1+Q2 and Q3+Q4; overtime is in neither.
  P.periodValue = function (arr, per) {
    if (!Array.isArray(arr) || arr.length < 4 || !P.HALF_OF[per]) return null;
    return P.HALF_OF[per].reduce((a, q) => a + (num(arr[q - 1]) || 0), 0);
  };
  // { PTS: [..], REB: [..], AST: [..] } -> { PTS_1Q: 4, ..., PTS_1H: 9, ... }
  P.flat = function (byStat) {
    const out = {};
    for (const k of Object.keys(byStat || {})) for (const per of P.PERIODS) {
      const v = P.periodValue(byStat[k], per);
      if (v != null) out[k + "_" + per] = v;
    }
    return out;
  };
  // The period stat from a stats bag that carries flat PTS_1Q style keys; null when any part is missing.
  P.valueFromBag = function (code, bag) {
    const sp = P.split(code);
    if (!sp || !bag) return null;
    const parts = P.NBA_BASES[sp.base];
    if (!parts) return null;
    const vals = parts.map((k) => num(bag[k + "_" + sp.per]));
    return vals.some((v) => v == null) ? null : vals.reduce((a, b) => a + b, 0);
  };

  // { espnId: { PTS: [q1,q2,q3,q4,ot], REB: [...], AST: [...] } } from an ESPN NBA summary, reconciled to the box.
  P.nbaPeriodStats = function (summary) {
    const plays = (summary && summary.plays) || [];
    const per = {};
    const slot = (id) => (per[id] = per[id] || { PTS: [0, 0, 0, 0, 0], REB: [0, 0, 0, 0, 0], AST: [0, 0, 0, 0, 0] });
    for (const p of plays) {
      const n = parseInt(p && p.period && p.period.number, 10);
      if (!(n >= 1)) continue;
      const i = Math.min(n, 5) - 1;
      const ids = ((p.participants) || []).map((x) => String((x && x.athlete && x.athlete.id) || ""));
      const t = String((p.type && p.type.text) || "");
      if (p.scoringPlay && ids[0]) {
        slot(ids[0]).PTS[i] += Number(p.scoreValue) || 0;
        if (ids[1] && p.shootingPlay) slot(ids[1]).AST[i] += 1;
      } else if (/rebound/i.test(t) && ids[0]) slot(ids[0]).REB[i] += 1;
    }
    if (!Object.keys(per).length) return {};
    const box = {};
    for (const side of ((summary && summary.boxscore) || {}).players || []) for (const cat of side.statistics || []) {
      const keys = cat.keys || [];
      for (const a of cat.athletes || []) {
        const v = a.stats || [];
        if (!v.length) continue;
        const id = String((a.athlete && a.athlete.id) || "");
        const pts = parseInt(v[keys.indexOf("points")], 10), reb = parseInt(v[keys.indexOf("rebounds")], 10), ast = parseInt(v[keys.indexOf("assists")], 10);
        if ([pts, reb, ast].every((x) => Number.isFinite(x))) box[id] = { PTS: pts, REB: reb, AST: ast };
      }
    }
    const out = {};
    for (const id of Object.keys(box)) {
      const got = per[id] || { PTS: [0, 0, 0, 0, 0], REB: [0, 0, 0, 0, 0], AST: [0, 0, 0, 0, 0] };
      if (["PTS", "REB", "AST"].every((k) => got[k].reduce((a, b) => a + b, 0) === box[id][k])) out[id] = got;
    }
    return out;
  };

  // "1Q Points" style display from a base label.
  P.label = (baseLabel, per) => per + " " + baseLabel;

  if (typeof module !== "undefined" && module.exports) module.exports = P;
  root.PeriodsCore = P;
  if (root.S) root.S.Periods = P;
})(typeof window !== "undefined" ? window : globalThis);
