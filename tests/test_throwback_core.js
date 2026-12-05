// Throwback core (both modes): board fairness and guarantees, hints tied to the real game / the sim inputs, replay and Skip
// rules, sim calibration against real averages, crypto RNG, stats migration, achievements.
// Needs the local fixture app/.local/throwback.json.gz (a copy of data/desktop/throwback.json.gz; never commit it).
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const core = require("../app/js/shared/throwback.js");
const FILE = path.join(__dirname, "..", "app", ".local", "throwback.json.gz");
const raw = JSON.parse(zlib.gunzipSync(fs.readFileSync(FILE)));
const data = core.index(raw);
const F = core.F;
const finite = (c) => ["avg", "min", "val", "pts", "paceRank", "defRank", "nTeams"].forEach((k) => assert(Number.isFinite(c[k]), `${k} finite on ${c.name}`));

function commonBoard(b, rung, opt) {
  assert.strictEqual(b.cards.length, 10);
  assert.strictEqual(b.line % 1, 0.5, "line ends in .5");
  const clr = b.cards.filter((c) => core.cleared(c, b.line));
  assert(clr.length >= (rung === 0 ? 2 : 1) && clr.length <= 8, `clearers ${clr.length}`);
  assert(10 - clr.length >= 2);
  if (rung === 0) assert(new Set(clr.map((c) => c.team)).size >= 2, "rung 1 clearers on 2+ teams");
  assert.strictEqual(new Set(b.cards.map((c) => c.name)).size, 10, "distinct players");
  assert.strictEqual(b.need, rung === 0 ? 2 : 1);
  for (const c of b.cards) {
    finite(c); assert.strictEqual(c.stat, opt.stat); assert.strictEqual(c.mode, opt.mode);
    assert(c.hide === -1 || (core.DIFFS[opt.diff].hints < 3 && c.hide >= 0 && c.hide <= 2), "hidden hint only on Hard");
    if (core.DIFFS[opt.diff].hints < 3) assert(c.hide >= 0);
    const vis = core.visibleBuckets(c, b.line);
    assert.strictEqual(vis.length, c.hide >= 0 ? 3 : 4, "hidden hint family excluded from stats");
    // replay: steps add up to the card's value; decide index obeys the line; Skip never passes it
    const steps = core.buildSteps(c);
    assert.strictEqual(steps.length ? steps[steps.length - 1].cum : 0, c.val, `${opt.mode} ${opt.stat} steps sum`);
    const d = core.decideIndex(steps, b.line);
    if (c.val > b.line) assert(steps[d].cum > b.line && (d === 0 || steps[d - 1].cum <= b.line));
    else if (steps.length) assert.strictEqual(d, steps.length - 1);
    assert(core.skipTo(0, d) <= Math.max(d, 0)); assert.strictEqual(core.skipTo(d + 1, d), d + 1);
    const v = core.verdict(c, b.line);
    assert.strictEqual(v === "cleared", c.val > b.line);
    assert.strictEqual(v === "short", c.val <= b.line && b.line - c.val <= core.STATS[opt.stat].short);
  }
}

let real = 0, sim = 0, clrSum = { real: 0, sim: 0 }, nCards = { real: 0, sim: 0 };
for (const stat of core.STAT_IDS) for (const diff of Object.keys(core.DIFFS)) for (let seed = 1; seed <= 25; seed++) {
  const rng = core.rngFrom(seed * 31 + stat.length);
  for (const rung of [0, 1, 4]) {
    // ---- real games
    const opt = { mode: "real", stat, diff };
    const b = core.makeBoard(data, rung, rng, opt);
    assert(b, `real board ${stat} ${diff} ${seed}`); real++;
    commonBoard(b, rung, opt);
    assert.strictEqual(new Set(b.cards.map((c) => c.d + c.team)).size, 10, "distinct games");
    for (const c of b.cards) {
      const ps = raw.players.find((p) => p[0] === c.name && p[1] === c.szn);
      const g = ps[4].find((x) => x[0] === c.d && x[1] === c.team);
      assert(g, "card maps to a real game");
      assert.strictEqual(c.min, g[F.min]); assert.strictEqual(c.pts, g[F.pts]); assert.strictEqual(c.opp, g[F.opp]);
      assert.strictEqual(c.val, core.statOf(g, stat));
      assert.strictEqual(2 * (c.fgm - c.tpm) + 3 * c.tpm + c.ftm, c.pts, "box line adds up");
      assert.strictEqual(c.paceRank, raw.teams[c.szn][c.team][0]); assert.strictEqual(c.defRank, raw.teams[c.szn][c.opp][2]);
      assert(c.team !== c.opp);
      clrSum.real += c.val > b.line ? 1 : 0; nCards.real++;
    }
    // ---- sim
    const so = { mode: "sim", stat, diff };
    const sb = core.makeBoard(data, rung, rng, so);
    assert(sb, `sim board ${stat} ${diff} ${seed}`); sim++;
    commonBoard(sb, rung, so);
    for (const c of sb.cards) {
      const sc = c.scen, p = data.ps[c.pi];
      // the hints on the card ARE the sim inputs
      assert.strictEqual(c.paceRank, sc.paceRank); assert.strictEqual(c.defRank, sc.defRank); assert.strictEqual(c.min, sc.proj); assert.strictEqual(c.home, sc.home);
      assert.strictEqual(sc.pace, data.lg[p.szn].byPace[sc.paceRank - 1]); assert.strictEqual(sc.def, data.lg[p.szn].byDef[sc.defRank - 1]);
      assert(sc.proj >= 14 && sc.proj <= 40 && sc.paceRank >= 1 && sc.paceRank <= sc.nTeams);
      assert.strictEqual(c.avg, p.avg[stat]); assert.strictEqual(c.name, p.name);
      // the simulated game: box adds up, events match totals, minutes sane, times ordered
      assert.strictEqual(2 * (c.fgm - c.tpm) + 3 * c.tpm + c.ftm, c.pts);
      const ev = c.events, cnt = (k) => ev.filter((e) => e.k === k).length;
      assert.strictEqual(cnt("2") + cnt("3") + cnt("miss"), c.fga); assert.strictEqual(cnt("3"), c.tpm); assert.strictEqual(cnt("2") + cnt("3"), c.fgm);
      assert.strictEqual(cnt("ft"), c.ftm); assert.strictEqual(cnt("ft") + cnt("ftm"), c.fta); assert.strictEqual(cnt("reb"), c.reb); assert.strictEqual(cnt("ast"), c.ast);
      assert(c.played >= 5 && c.played <= 46); assert(c.tpm <= c.fgm && c.ftm <= c.fta && c.fgm <= c.fga);
      for (let i = 1; i < ev.length; i++) assert(ev[i].t >= ev[i - 1].t);
      if (ev.length) assert(ev[ev.length - 1].t <= 46);
      const pc = core.ensurePct(data, c, sb.line); assert(pc >= 0 && pc <= 100);
      assert.strictEqual(core.simPct(data, c, sb.line, 5), core.simPct(data, c, sb.line, 5), "preview is repeatable");
      clrSum.sim += c.val > sb.line ? 1 : 0; nCards.sim++;
    }
  }
}
for (const m of ["real", "sim"]) { const share = clrSum[m] / nCards[m]; assert(share > 0.25 && share < 0.65, `${m} natural clear share ${share}`); }

// ---- sim calibration: neutral scenario reproduces each player's real season average
{
  const rng = core.rngFrom(11);
  const tot = {}; core.STAT_IDS.forEach((s) => { tot[s] = [0, 0]; });
  for (let k = 0; k < 80; k++) {
    const p = data.ps[Math.floor(rng() * data.ps.length)], pr = core.profile(p), lg = data.lg[p.szn];
    const sc = { paceRank: 1, defRank: 1, nTeams: lg.n, pace: lg.avgPace, def: lg.avgDef, paceF: 1, defF: 1, proj: Math.round(pr.mpg), home: false };
    const sums = {}; core.STAT_IDS.forEach((s) => { sums[s] = 0; });
    for (let i = 0; i < 800; i++) { sc.home = i % 2 === 0; const g = core.simGame(data, pr, sc, rng, false); for (const s of core.STAT_IDS) sums[s] += core.simVal(g, s); }
    for (const s of core.STAT_IDS) { tot[s][0] += sums[s] / 800; tot[s][1] += p.avg[s]; }
  }
  for (const s of core.STAT_IDS) { const r = tot[s][0] / tot[s][1]; assert(r > 0.96 && r < 1.04, `sim ${s} mean is ${r.toFixed(3)} of real`); }
}
// scenario effects point the right way: faster pace and weaker defense raise scoring; 8 more minutes raises it a lot
{
  const rng = core.rngFrom(3), p = data.ps.find((x) => x.avg.PTS > 18), pr = core.profile(p), lg = data.lg[p.szn];
  const mean = (sc) => { let t = 0; for (let i = 0; i < 4000; i++) t += core.simGame(data, pr, sc, rng, false).pts; return t / 4000; };
  const base = { nTeams: lg.n, paceF: 1, defF: 1, proj: Math.round(pr.mpg), home: true };
  assert(mean({ ...base, paceF: 1.08 }) > mean({ ...base, paceF: 0.92 }) + 0.8, "pace matters");
  assert(mean({ ...base, defF: 1.1 }) > mean({ ...base, defF: 0.9 }) + 0.8, "defense matters");
  assert(mean({ ...base, proj: base.proj + 6 }) > mean({ ...base, proj: base.proj - 6 }) + 2, "minutes matter");
}
// sim is random: crypto-seeded runs differ, fixed seeds repeat
{
  const a = core.cryptoRng().rng, b = core.cryptoRng().rng;
  assert.notStrictEqual(a(), b(), "two crypto generators differ");
  const x = core.makeBoard(data, 0, core.rngFrom(99), { mode: "sim", stat: "PTS", diff: "std" }), y = core.makeBoard(data, 0, core.rngFrom(99), { mode: "sim", stat: "PTS", diff: "std" });
  assert.deepStrictEqual(x.cards.map((c) => [c.key, c.val]), y.cards.map((c) => [c.key, c.val]));
  const z = core.makeBoard(data, 0, core.cryptoRng().rng, { mode: "sim", stat: "PTS", diff: "std" }), w = core.makeBoard(data, 0, core.cryptoRng().rng, { mode: "sim", stat: "PTS", diff: "std" });
  assert.notDeepStrictEqual(z.cards.map((c) => c.key), w.cards.map((c) => c.key), "crypto boards differ");
}
assert.strictEqual(core.LADDER[core.LADDER.length - 1], 100);
assert.strictEqual(core.buckets(core.makeBoard(data, 0, core.rngFrom(1)).cards[0], 20.5).length, 4);

// ---- stats: v1 file migrates into the real-games tally; achievements unlock once
{
  const v1 = { v: 1, runs: 3, bestRung: 2, bestScore: 80, cashN: 1, cashSum: 200, busts: 1, timeouts: 0, tops: 0, buckets: { "ppg:ge": { seen: 4, clr: 2, pick: 1, hit: 1 }, "min:36+": { seen: 2, clr: 1, pick: 0, hit: 0 } }, recent: [], timerOn: false };
  const s = core.migrate(v1);
  assert.strictEqual(s.v, 2); assert.strictEqual(s.real.runs, 3); assert.strictEqual(s.sim.runs, 0); assert.strictEqual(s.set.timerOn, false); assert.strictEqual(s.set.mode, "real");
  assert(s.real.buckets["avg:ge"] && !s.real.buckets["ppg:ge"]);
  assert.deepStrictEqual(core.migrate(null).set, core.DEFAULTS);
  const st = core.emptyStats();
  assert.deepStrictEqual(core.awards(st, { type: "rung", ok: true, cleared: 1, diff: "std", mode: "real", stat: "PTS" }), ["first"]);
  assert.deepStrictEqual(core.awards(st, { type: "rung", ok: true, cleared: 1, diff: "std", mode: "real", stat: "PTS" }), []);
  assert(core.awards(st, { type: "rung", ok: true, cleared: 3, diff: "hard", mode: "sim", stat: "REB" }).includes("sim1"));
  assert(core.awards(st, { type: "cash", mult: 10 }).includes("cash10"));
}
console.log(`test_throwback_core ok (${real} real + ${sim} sim boards, ${data.nGames} games, ${data.nPlayers} players)`);
