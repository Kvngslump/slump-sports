/* Vendored unchanged from slump-desktop app/js/rewind-core.js @ b1649d4 by tools/sync-desktop.sh. Edit the desktop copy, then re-sync. */
/* Rewind helper (GB-67): Chalkboard Rewind rounds, points only. Pure functions, no DOM, so the desktop
   screen, the tests and (ported) the Streamlit page share one method. Data: data/desktop/rewind.json.gz
   (ESPN regular-season game logs + Basketball-Reference team Pace/DRtg per season). Every number comes
   from those real games; tier cutoffs are guesses until calibrated against real Rewind results. */
"use strict";
(function (root) {
  const TIERS = { pace: ["Slow", "Med", "Fast"], def: ["Elite", "Med", "Weak"], min: ["Low", "Med", "High"] };
  const HINT_NAME = { pace: "Pace", def: "Opp Def.", min: "Minutes" };
  const MIN_N = 8;
  const norm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\b(jr|sr|ii|iii|iv)\b/g, "").replace(/[^a-z]/g, "");
  function tierOf(raw, kind) {
    const t = String(raw || "").trim().toLowerCase();
    if (!t) return null;
    const list = TIERS[kind];
    if (t.startsWith("med") || t === "m" || t === "avg" || t === "average") return "Med";
    for (const x of list) if (x.toLowerCase().startsWith(t.slice(0, 3))) return x;
    return null;
  }
  // "2010-2015" -> seasons 2010-11 .. 2014-15 (matches the card averages in his screenshot).
  function spanSeasons(start, end) {
    const a = Number(start), b = Number(end);
    if (!Number.isInteger(a) || !Number.isInteger(b) || b <= a || b - a > 25) return [];
    const out = [];
    for (let y = a; y < b; y++) out.push(`${y}-${String(y + 1).slice(2)}`);
    return out;
  }
  function parseSpan(text) {
    const m = String(text || "").match(/(\d{4})\s*[-–—to]+\s*(\d{2,4})/);
    if (!m) return null;
    let b = m[2].length === 2 ? Number(m[1].slice(0, 2) + m[2]) : Number(m[2]);
    return { start: Number(m[1]), end: b };
  }
  function index(data) {
    if (data._idx) return data._idx;
    const byName = new Map();
    for (const p of data.players || []) {
      const k = norm(p[0]);
      if (!byName.has(k)) byName.set(k, []);
      byName.get(k).push(p);
    }
    const cut = {};
    for (const [sl, teams] of Object.entries(data.teams || {})) {
      const paces = Object.values(teams).map((v) => v[0]), drs = Object.values(teams).map((v) => v[1]).sort((x, y) => x - y);
      const pairs = [];
      for (let i = 0; i < paces.length; i++) for (let j = i + 1; j < paces.length; j++) pairs.push((paces[i] + paces[j]) / 2);
      pairs.sort((x, y) => x - y);
      cut[sl] = { pace: [q(pairs, 1 / 3), q(pairs, 2 / 3)], def: [q(drs, 1 / 3), q(drs, 2 / 3)] };
    }
    Object.defineProperty(data, "_idx", { value: { byName, cut }, enumerable: false });
    return data._idx;
  }
  function q(sorted, p) {
    if (!sorted.length) return null;
    const i = (sorted.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
  }
  function findPlayer(data, name) {
    const { byName } = index(data);
    const k = norm(name);
    if (!k) return null;
    if (byName.has(k)) return byName.get(k)[0];
    const parts = String(name).trim().split(/\s+/);
    const last = norm(parts[parts.length - 1]), first = norm(parts[0]);
    const hits = (data.players || []).filter((p) => { const n = String(p[0]).split(/\s+/); return norm(n[n.length - 1]) === last && norm(n[0]).startsWith(first.slice(0, 1)); });
    return hits.length === 1 ? hits[0] : null;
  }
  function names(data) { return (data.players || []).map((p) => p[0]); }
  // Tag every game in the span. Pace: the two teams' season pace (avg) vs that season's terciles of all
  // team pairings. Defense: opponent season DRtg vs that season's team terciles (lowest third = Elite).
  // Minutes: terciles of his own minutes across the span.
  function spanGames(data, player, seasons) {
    const { cut } = index(data);
    const games = [];
    for (const sl of seasons) {
      const rows = player[2][sl] || [], teams = (data.teams || {})[sl] || {}, c = cut[sl];
      for (const r of rows) {
        const [d, team, opp, min, pts] = r;
        const tp = teams[team], op = teams[opp];
        let pace = null, def = null;
        if (c && tp && op) { const gp = (tp[0] + op[0]) / 2; pace = gp <= c.pace[0] ? "Slow" : gp > c.pace[1] ? "Fast" : "Med"; }
        if (c && op) def = op[1] <= c.def[0] ? "Elite" : op[1] > c.def[1] ? "Weak" : "Med";
        games.push({ d, season: sl, team, opp, min, pts, pace, def, mtier: null });
      }
    }
    const mins = games.map((g) => g.min).sort((x, y) => x - y);
    const m1 = q(mins, 1 / 3), m2 = q(mins, 2 / 3);
    for (const g of games) g.mtier = m1 == null ? null : g.min <= m1 ? "Low" : g.min > m2 ? "High" : "Med";
    return { games, minCut: [m1, m2] };
  }
  const ADJ = { Slow: ["Slow", "Med"], Fast: ["Med", "Fast"], Elite: ["Elite", "Med"], Weak: ["Med", "Weak"], Low: ["Low", "Med"], High: ["Med", "High"], Med: null };
  function matchSet(games, h) {
    return games.filter((g) => (!h.pace || h.pace.includes(g.pace)) && (!h.def || h.def.includes(g.def)) && (!h.min || h.min.includes(g.mtier)));
  }
  function summarize(xs, line) {
    const n = xs.length;
    const hits = xs.filter((g) => g.pts > line).length;
    return { n, hits, rate: n ? hits / n : null, avg: n ? xs.reduce((a, g) => a + g.pts, 0) / n : null };
  }
  function evaluateCard(data, line, card) {
    const out = { card, ok: false, notes: [] };
    const player = findPlayer(data, card.player);
    if (!player) { out.error = `No game logs for "${card.player}" in the Rewind data (players with a 12+ PPG season, 1996-97 to 2025-26).`; return out; }
    const sp = card.span || parseSpan(card.spanText);
    const seasons = sp ? spanSeasons(sp.start, sp.end) : [];
    if (!seasons.length) { out.error = "Enter the span as two years, like 2010-2015."; return out; }
    const have = seasons.filter((s) => player[2][s]);
    if (!have.length) { out.error = `${player[0]} has no regular-season games in ${seasons[0]} to ${seasons[seasons.length - 1]} in the data.`; return out; }
    if (have.length < seasons.length) out.notes.push(`No games found for ${seasons.filter((s) => !player[2][s]).join(", ")}.`);
    const { games, minCut } = spanGames(data, player, seasons);
    const want = { pace: tierOf(card.pace, "pace"), def: tierOf(card.def, "def"), min: tierOf(card.min, "min") };
    const span = summarize(games, line);
    if (card.avg != null && span.avg != null && Math.abs(span.avg - card.avg) > 1.0)
      out.notes.push(`His ${span.n} games in this span average ${span.avg.toFixed(1)} PPG vs ${card.avg} on the card, so the span may be read differently.`);
    const untagged = games.filter((g) => !g.pace || !g.def).length;
    if (untagged) out.notes.push(`${untagged} games had no team pace/defense match and only count when that hint is blank.`);
    const base = { pace: want.pace ? [want.pace] : null, def: want.def ? [want.def] : null, min: want.min ? [want.min] : null };
    let used = base, widened = null, m = summarize(matchSet(games, base), line);
    if (m.n < MIN_N) {
      let best = null;
      for (const k of ["pace", "def", "min"]) {
        if (!want[k]) continue;
        const h = { ...base, [k]: ADJ[want[k]] };
        const s = summarize(matchSet(games, h), line);
        if (s.n >= MIN_N && (!best || s.n < best.s.n)) best = { k, h, s };
      }
      if (best) {
        used = best.h; widened = best.k; m = best.s;
        out.notes.push(`Only ${summarize(matchSet(games, base), line).n} games matched all three hints, so ${HINT_NAME[best.k]} was widened to ${best.h[best.k] ? best.h[best.k].join(" or ") : "any"}.`);
      } else {
        const exact = summarize(matchSet(games, base), line);
        if (exact.n === 0) { used = {}; widened = "all"; m = span; out.notes.push("No games matched the hints, even widened one at a time, so this uses every game in the span."); }
        else out.notes.push(`Small sample: ${exact.n} matching games, and widening one hint did not reach ${MIN_N}.`);
      }
    }
    Object.assign(out, { ok: true, player: player[0], seasons, want, used, widened, match: m, span, minCut, smallSample: m.n < MIN_N, matchGames: widened === "all" ? games : matchSet(games, used), spanAll: games });
    return out;
  }
  // topN: how many picks he makes (1, 2 or 3); the top topN ranked cards get the "Top N" badge. Default 2.
  function evaluateRound(data, line, cards, topN) {
    const L = Number(line);
    const top = [1, 2, 3].includes(Number(topN)) ? Number(topN) : 2;
    const res = cards.map((c) => (c && c.player ? evaluateCard(data, L, c) : null));
    // Rank score: matching-game hit rate pulled toward his whole-span rate by MIN_N games, so 4-for-4 does not beat 20-for-24.
    for (const r of res) if (r && r.ok) { r.match = summarize(r.matchGames, L); r.span = summarize(r.spanAll, L); r.score = r.match.n || r.span.n ? (r.match.hits + MIN_N * (r.span.rate || 0)) / (r.match.n + MIN_N) : null; }
    const ranked = res.map((r, i) => ({ r, i })).filter((x) => x.r && x.r.ok && x.r.score != null)
      .sort((a, b) => b.r.score - a.r.score || b.r.match.n - a.r.match.n);
    ranked.forEach((x, k) => { x.r.rank = k + 1; x.r.top = k < top; });
    return { line: L, cards: res, order: ranked.map((x) => x.i), topN: top };
  }
  const api = { HINT_NAME, summarize, TIERS, MIN_N, norm, tierOf, spanSeasons, parseSpan, findPlayer, names, spanGames, evaluateCard, evaluateRound };
  root.RewindCore = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
