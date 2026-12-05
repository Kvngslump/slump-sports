// Throwback core: board fairness/guarantees, hints tied to the real game, replay + skip rules. Needs the local
// fixture app/.local/throwback.json.gz (a copy of data/desktop/throwback.json.gz; never commit it).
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

let boards = 0, clearSum = 0;
for (let seed = 1; seed <= 600; seed++) {
  const rng = core.rngFrom(seed);
  for (const rung of [0, 1, 4]) {
    const b = core.makeBoard(data, rung, rng);
    assert(b, `no board for seed ${seed} rung ${rung}`);
    boards++;
    assert.strictEqual(b.cards.length, 10);
    assert.strictEqual(b.line % 1, 0.5, "line ends in .5");
    const clr = b.cards.filter((c) => core.cleared(c, b.line));
    clearSum += clr.length;
    assert(clr.length >= (rung === 0 ? 2 : 1) && clr.length <= 8, `clearers ${clr.length}`);
    if (rung === 0) assert(new Set(clr.map((c) => c.team)).size >= 2, "rung 1 clearers on 2+ teams");
    assert.strictEqual(new Set(b.cards.map((c) => c.name)).size, 10, "distinct players");
    assert.strictEqual(new Set(b.cards.map((c) => c.d + c.team)).size, 10, "distinct games");
    for (const c of b.cards) {
      // every hint is tied to this exact game and comes from the file
      const ps = raw.players.find((p) => p[0] === c.name && p[1] === c.szn);
      const g = ps[4].find((x) => x[0] === c.d && x[1] === c.team);
      assert(g, "card maps to a real game");
      assert.strictEqual(c.min, g[F.min]); assert.strictEqual(c.pts, g[F.pts]); assert.strictEqual(c.opp, g[F.opp]);
      assert.strictEqual(2 * (c.fgm - c.tpm) + 3 * c.tpm + c.ftm, c.pts, "box line adds up");
      assert.strictEqual(c.paceRank, raw.teams[c.szn][c.team][0]); assert.strictEqual(c.defRank, raw.teams[c.szn][c.opp][2]);
      assert(Number.isFinite(c.ppg) && Number.isFinite(c.min) && c.min > 0 && c.paceRank >= 1 && c.defRank >= 1);
      assert(c.team !== c.opp);
      // replay: buckets sum to the real points; decide index obeys the line
      const steps = core.buildSteps(c);
      assert.strictEqual(steps.length ? steps[steps.length - 1].cum : 0, c.pts);
      const d = core.decideIndex(steps, b.line);
      if (c.pts > b.line) { assert(steps[d].cum > b.line && (d === 0 || steps[d - 1].cum <= b.line)); }
      else if (steps.length) assert.strictEqual(d, steps.length - 1);
      // skip never passes the deciding bucket
      assert(core.skipTo(0, d) <= Math.max(d, 0));
      assert.strictEqual(core.skipTo(d + 1, d), d + 1);
      const v = core.verdict(c, b.line);
      assert.strictEqual(v === "cleared", c.pts > b.line);
      assert.strictEqual(v === "short", c.pts <= b.line && b.line - c.pts <= 2);
    }
  }
}
// fair: natural clear share stays in a believable range (the guarantee does not turn boards into gifts)
const avg = clearSum / boards;
assert(avg > 2 && avg < 6.5, `average clearers per board ${avg}`);
// determinism
const a = core.makeBoard(data, 0, core.rngFrom(99)), b2 = core.makeBoard(data, 0, core.rngFrom(99));
assert.deepStrictEqual(a.cards.map((c) => c.key), b2.cards.map((c) => c.key));
// ladder tops out at 100x
assert.strictEqual(core.LADDER[core.LADDER.length - 1], 100);
// buckets
const c0 = a.cards[0];
assert(core.buckets(c0, a.line).length === 4);
console.log(`test_throwback_core ok (${boards} boards, avg ${avg.toFixed(2)} clearers/board, ${data.nGames} games)`);
