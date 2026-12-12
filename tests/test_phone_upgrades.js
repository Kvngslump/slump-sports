/* Bankroll, payout, EV guard, pre-tip flags, book gaps, NFL matchup, Grok snippet. */
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
global.window = {};
global.localStorage = { _d: {}, getItem(k) { return this._d[k] == null ? null : this._d[k]; }, setItem(k, v) { this._d[k] = String(v); }, removeItem(k) { delete this._d[k]; } };
require("../app/js/lib.js");
require("../app/js/phone-upgrades.js");
const U = window.PhoneUp;
const Lib = window.Lib;

const sw = fs.readFileSync(path.join(__dirname, "../app/sw.js"), "utf8");
assert(sw.includes("slump-app-shell-v21"), "service worker cache was not bumped to v21");
assert(sw.includes("./js/phone-upgrades.js"), "new script missing from the service worker");
assert(fs.readFileSync(path.join(__dirname, "../app/index.html"), "utf8").includes("phone-upgrades.js"));

assert.strictEqual(U.parsePays("3x").mult, 3);
assert.strictEqual(U.parsePays("5x").mult, 5);
assert.strictEqual(U.parsePays("3.5x").how, "multiplier");
assert.strictEqual(U.parsePays("+150").mult, 2.5);
assert.strictEqual(U.parsePays("+250").mult, 3.5);
assert.ok(Math.abs(U.parsePays("-110").mult - 1.9091) < 1e-9);
assert.ok(Math.abs(U.parsePays("-110 +150").mult - (1 + 100 / 110) * 2.5) < 1e-3);
assert.strictEqual(U.parsePays("abc").mult, null);
assert.strictEqual(U.parsePays("150").how, "multiplier");

const auto = U.payoutPreview(10, "-110");
assert.strictEqual(auto.payout, 19.09);
assert.strictEqual(auto.how, "odds");
const edited = U.payoutPreview(10, "-110", "20");
assert.strictEqual(edited.payout, 20);
assert.strictEqual(edited.how, "edited");
assert.ok(U.payoutLine(auto, 10).startsWith("Potential payout: $19.09"));

const bank = U.effective();
assert.strictEqual(bank.bankroll, 75);
assert.strictEqual(bank.unitPct, 2);
assert.strictEqual(bank.maxPct, 5);
assert.strictEqual(bank.stopPct, 10);
assert.strictEqual(U.storedSettings(), null, "defaults must not sync until the user edits");
const day = Lib.etDateKey(new Date());
const settle = (s) => s._st;
const slips = [
  { date: day, id: "A", _st: { status: "settled", net: -2 } },
  { date: day, id: "B", _st: { status: "pending", net: null } },
];
const snap = U.snapshot(slips, settle, new Date());
assert.strictEqual(snap.today, -2);
assert.strictEqual(snap.now, 73);
assert.strictEqual(snap.stop.unit, 1.5);
assert.strictEqual(snap.stop.maxSlip, 3.75);
assert.strictEqual(snap.stop.limit, -7.5);
assert.strictEqual(snap.stop.remaining, 5.5);
assert.strictEqual(snap.stop.hit, false);
const busted = U.stopState(bank, -8);
assert.strictEqual(busted.hit, true);
assert.ok(busted.remaining < 0);

const hot = U.legChance({ prob: 0.92 });
assert.strictEqual(hot.guarded, 0.85);
assert.strictEqual(hot.outside, true);
assert.strictEqual(U.legChance({ prob: 0.02 }).guarded, 0.05);
const ev = U.edgeReport(hot, U.parsePays("-110").mult);
assert.ok(Math.abs(ev.breakeven - 1 / 1.9091) < 1e-9);
assert.strictEqual(ev.chance, 0.85);
assert.strictEqual(ev.unproven, true);
assert.ok(ev.ev != null && ev.chance <= 0.85 && ev.chance >= 0.05);

const nba = [{ p: { sport: "NBA" } }];
const mixed = [{ p: { sport: "NBA" } }, { g: { sport: "NFL" } }];
assert.strictEqual(U.promoChoice("cb5", nba).mult, 5);
assert.strictEqual(U.promoChoice("cb5", mixed).apply, false);
assert.ok(/NBA-only/.test(U.promoChoice("cb5", mixed).note));
assert.strictEqual(U.promoChoice("custom", [], "5x").mult, 5);
assert.strictEqual(U.effectiveMult("", "cb5", nba, "", null).mult, 5);
assert.strictEqual(U.effectiveMult("-110", "cb5", nba, "", null).source, "odds");

assert.strictEqual(U.preTipFlags({}, "NBA").length, 0);
assert.strictEqual(U.bookGaps({}, "NBA").length, 0);
assert.strictEqual(U.boardBanner({}, "NBA"), "");
const live = {
  games: [{ id: "NBA|G", sport: "NBA", game: "G", espn: { state: "in" } }],
  props: [{ id: "p", sport: "NBA", game: "G", player: "A", stat: "PTS", line: 10, move: { open: 8, now: 10, fast: true } }],
};
assert.strictEqual(U.preTipFlags(live, "NBA").length, 0);
const pre = {
  games: [{ id: "NBA|G", sport: "NBA", game: "G", espn: { state: "pre" } }],
  props: [{ id: "p", sport: "NBA", game: "G", player: "Tatum", stat: "PTS", line: 27.5, move: { open: 26.5, now: 27.5, fast: true } }],
};
assert.strictEqual(U.preTipFlags(pre, "NBA").length, 1);
assert.ok(U.preTipFlags(pre, "NBA")[0].flags.includes("fast"));
const gaps = U.bookGaps({ props: [{ sport: "NBA", player: "Tatum", stat: "PTS", line: 27.5, line_source: "Underdog", alts: [{ book: "Onyx Odds", line: 26.5 }, { book: "Chalkboard", line: 28.5 }] }] }, "NBA");
assert.strictEqual(gaps.length, 1);
assert.strictEqual(gaps[0].gap, -2);
const banner = U.boardBanner({ pre_tip: [{ sport: "NBA", player: "Tatum", stat: "PTS", open: 26.5, now: 27.5, flags: ["fast"] }], book_gaps: [{ sport: "NBA", player: "Tatum", stat: "PTS", onyx: 26.5, chalkboard: 28.5 }] }, "NBA");
assert.ok(banner.includes("Pre-tip") && banner.includes("Onyx") && banner.includes("Chalkboard"));
assert.strictEqual(U.boardBanner({ book_gaps: [] }, "NBA"), "");

const snip = U.propSnippet(null, { player: "Tatum", stat: "PTS", line: 27.5, sport: "NBA", game: "NYK @ BOS", mean: 29, sides: { over: { prob: 0.92, score: 80 } } }, "over");
assert.ok(snip.includes("unproven") && snip.includes("85%") && snip.includes("Tatum"));
assert.ok(!/github_pat_|AIza|ghp_/.test(snip));

window.Res = { dvpRank: () => ({ rank: 4, n: 32, value: 62.1 }) };
const nfl = U.nflPanel({
  nfl: { asof: "2026-12-10", redzone: null, note: "nflverse", teams: { DAL: { pass_rate: 0.567, pass_att_pg: 34.2, rush_att_pg: 26.1, targets: [{ name: "CeeDee Lamb", tgt_share: 0.28, targets: 9.1, wopr: 0.62, adot: 10.4 }] } } },
  players: { "NFL|lamb": { pos: "WR" } },
}, { sport: "NFL", player: "CeeDee Lamb", team: "DAL", opp: "PHI", stat: "REC_YDS", pk: "lamb" });
assert.ok(nfl.includes("56.7%") && nfl.includes("28.0%") && nfl.includes("data unavailable") && nfl.includes("#4"));
assert.strictEqual(U.nflPanel({}, { sport: "NBA", player: "X" }), "");
assert.ok(U.nflPanel({}, { sport: "NFL", player: "X", stat: "REC_YDS" }).includes("data unavailable"));

console.log("test_phone_upgrades ok");
