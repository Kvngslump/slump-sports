// Phone Rewind helpers: fuzzy search, shorthand spans, live ranking, screenshot JSON parsing.
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

global.window = global;
require("../app/js/desktop/rewind-core.js");
const Phone = require("../app/js/rewind-phone.js");

const DATA = {
  teams: {
    "2010-11": { OKC: [95, 108], MIA: [94, 104], LAL: [96, 107], BOS: [93, 102], CHI: [92, 101], DAL: [97, 106] },
    "2011-12": { OKC: [94, 107], MIA: [93, 103], LAL: [95, 108], BOS: [92, 101], CHI: [91, 100], DAL: [96, 105] },
  },
  players: [
    ["Kevin Durant", "OKC", {
      "2010-11": Array.from({ length: 16 }, (_, i) => [20101101 + i, "OKC", i % 2 ? "MIA" : "LAL", 34, 22 + (i % 5)]),
      "2011-12": Array.from({ length: 16 }, (_, i) => [20111101 + i, "OKC", i % 2 ? "BOS" : "CHI", 35, 24 + (i % 4)]),
    }],
    ["LeBron James", "MIA", {
      "2010-11": Array.from({ length: 16 }, (_, i) => [20101101 + i, "MIA", i % 2 ? "OKC" : "BOS", 36, 20 + (i % 3)]),
      "2011-12": Array.from({ length: 16 }, (_, i) => [20111101 + i, "MIA", i % 2 ? "DAL" : "CHI", 35, 21 + (i % 3)]),
    }],
    ["Stephen Curry", "GSW", {
      "2010-11": Array.from({ length: 12 }, (_, i) => [20101101 + i, "OKC", "DAL", 30, 16 + (i % 4)]),
    }],
    ["LaMarcus Aldridge", "POR", {
      "2010-11": Array.from({ length: 16 }, (_, i) => [20101101 + i, "LAL", "DAL", 33, 18 + (i % 4)]),
      "2011-12": Array.from({ length: 16 }, (_, i) => [20111101 + i, "LAL", "BOS", 34, 19 + (i % 4)]),
    }],
  ],
};

function names(hits) { return hits.map((h) => h.name); }

// --- shorthand spans ---
assert.deepStrictEqual(Phone.parseSpanShorthand("10-15"), { start: 2010, end: 2015, text: "2010-2015", single: false });
assert.deepStrictEqual(Phone.parseSpanShorthand("98-03"), { start: 1998, end: 2003, text: "1998-2003", single: false });
assert.deepStrictEqual(Phone.parseSpanShorthand("16"), { start: 2016, end: 2017, text: "2016", single: true });
assert.deepStrictEqual(Phone.parseSpanShorthand("2010-2015"), { start: 2010, end: 2015, text: "2010-2015", single: false });
assert.deepStrictEqual(Phone.parseSpanShorthand("2010-15"), { start: 2010, end: 2015, text: "2010-2015", single: false });
assert.strictEqual(Phone.formatSpan(Phone.parseSpanShorthand("10-15")), "2010-2015");
assert.strictEqual(Phone.formatSpan(Phone.parseSpanShorthand("16")), "2016");
assert.strictEqual(Phone.parseSpanShorthand(""), null);
assert.strictEqual(Phone.parseSpanShorthand("abc"), null);

// RewindCore.parseSpan still wants 4-digit starts; phone shorthand is applied before ranking.
assert.strictEqual(window.RewindCore.parseSpan("10-15"), null);
const liveSpan = Phone.cardsForEval([{ player: "Kevin Durant", spanText: "10-12", avg: "", pace: "", def: "", min: "" }])[0];
assert.deepStrictEqual(liveSpan.span, { start: 2010, end: 2012 });

// --- fuzzy search ---
assert.strictEqual(names(Phone.searchPlayers(DATA, "kd"))[0], "Kevin Durant");
assert.strictEqual(names(Phone.searchPlayers(DATA, "lbj"))[0], "LeBron James");
assert.strictEqual(names(Phone.searchPlayers(DATA, "durant"))[0], "Kevin Durant");
assert.strictEqual(names(Phone.searchPlayers(DATA, "james"))[0], "LeBron James");
assert.ok(names(Phone.searchPlayers(DATA, "ald")).includes("LaMarcus Aldridge"));
assert.ok(names(Phone.searchPlayers(DATA, "curry")).includes("Stephen Curry"));
assert.strictEqual(Phone.bestPlayerName(DATA, "kd"), "Kevin Durant");
assert.strictEqual(Phone.bestPlayerName(DATA, "lbj"), "LeBron James");
assert.deepStrictEqual(Phone.playerSeasons(DATA, "Kevin Durant"), ["2010-11", "2011-12"]);
assert.ok(Phone.suggestedSpans(["2010-11", "2011-12"]).includes("2010-2012"));

const fixture = path.join(__dirname, "..", "app", ".local", "rewind.json.gz");
if (fs.existsSync(fixture)) {
  const real = JSON.parse(zlib.gunzipSync(fs.readFileSync(fixture)));
  assert.strictEqual(Phone.searchPlayers(real, "kd")[0].name, "Kevin Durant");
  assert.strictEqual(Phone.searchPlayers(real, "lbj")[0].name, "LeBron James");
  assert.strictEqual(Phone.searchPlayers(real, "durant")[0].name, "Kevin Durant");
  assert.ok(Phone.searchPlayers(real, "ingram").some((h) => h.name === "Brandon Ingram"));
}

// --- live ranking ---
assert.strictEqual(Phone.canLiveRank({ line: "", picks: 2, cards: [{ player: "Kevin Durant", spanText: "2010-2012" }] }), false);
assert.strictEqual(Phone.canLiveRank({ line: "16.5", picks: 2, cards: [{ player: "", spanText: "2010-2012" }] }), false);
assert.strictEqual(Phone.canLiveRank({ line: "16.5", picks: 2, cards: [{ player: "Kevin Durant", spanText: "10-12" }] }), true);

const round = {
  line: "16.5",
  picks: 2,
  cards: [
    { player: "Kevin Durant", spanText: "10-12", avg: "", pace: "Med", def: "", min: "High" },
    { player: "LeBron James", spanText: "2010-2012", avg: "", pace: "", def: "Med", min: "" },
    { player: "LaMarcus Aldridge", spanText: "10-12", avg: "18.5", pace: "Fast", def: "Weak", min: "Med" },
    { player: "", spanText: "", avg: "", pace: "", def: "", min: "" },
  ],
};
const ranked = Phone.evaluateLive(DATA, round);
assert.ok(ranked && ranked.order.length >= 2, "live ranking needs at least two scored cards");
assert.strictEqual(ranked.topN, 2);
assert.strictEqual(ranked.cards.filter((c) => c && c.top).length, 2);
assert.ok(ranked.cards[0].ok && ranked.cards[1].ok && ranked.cards[2].ok);
assert.strictEqual(ranked.cards[3], null);
const topNames = ranked.order.filter((i) => ranked.cards[i].top).map((i) => ranked.cards[i].player);
assert.strictEqual(topNames.length, 2);

const three = Phone.evaluateLive(DATA, { ...round, picks: 3 });
assert.strictEqual(three.cards.filter((c) => c && c.top).length, 3);

if (fs.existsSync(fixture)) {
  const real = JSON.parse(zlib.gunzipSync(fs.readFileSync(fixture)));
  const shotRound = Phone.evaluateLive(real, {
    line: "16.5",
    picks: 2,
    cards: [
      { player: "Brandon Ingram", spanText: "2020-2025", avg: "22.8", pace: "Med", def: "Elite", min: "High" },
      { player: "LaMarcus Aldridge", spanText: "10-15", avg: "22.3", pace: "Fast", def: "Med", min: "High" },
      { player: "Andre Iguodala", spanText: "2005-2010", avg: "17.2", pace: "Fast", def: "Med", min: "High" },
      { player: "Kevin Martin", spanText: "2005-2010", avg: "19.9", pace: "Fast", def: "Weak", min: "Med" },
    ],
  });
  assert.strictEqual(shotRound.cards[0].match.hits + "/" + shotRound.cards[0].match.n, "17/17");
  assert.ok(shotRound.cards.filter((c) => c.top).length === 2);
}

// --- screenshot response parsing ---
const geminiJson = {
  candidates: [{ content: { parts: [{ text: JSON.stringify({
    line: 16.5,
    cards: [
      { player: "kd", span: "10-12", avg: 22.8, pace: "medium", def: "elite", min: "high" },
      { name: "lbj", years: "2010-2012", ppg: "21.1", pace: "Fast", oppDef: "Med", minutes: "High" },
    ],
  }) }] } }],
};
const parsed = Phone.parseScreenshotResponse(geminiJson, DATA);
assert.strictEqual(parsed.ok, true);
assert.strictEqual(parsed.line, "16.5");
assert.strictEqual(parsed.cards.length, 2);
assert.strictEqual(parsed.cards[0].player, "Kevin Durant");
assert.strictEqual(parsed.cards[0].spanText, "2010-2012");
assert.strictEqual(parsed.cards[0].avg, "22.8");
assert.strictEqual(parsed.cards[0].pace, "Med");
assert.strictEqual(parsed.cards[0].def, "Elite");
assert.strictEqual(parsed.cards[0].min, "High");
assert.strictEqual(parsed.cards[1].player, "LeBron James");
assert.strictEqual(parsed.cards[1].pace, "Fast");

const fenced = Phone.parseScreenshotResponse("```json\n{\"line\":\"18.5\",\"cards\":[{\"player\":\"Durant\",\"span\":\"98-03\",\"pace\":\"Slow\",\"def\":\"Weak\",\"min\":\"Low\"}]}\n```", DATA);
assert.strictEqual(fenced.ok, true);
assert.strictEqual(fenced.line, "18.5");
assert.strictEqual(fenced.cards[0].player, "Kevin Durant");
assert.strictEqual(fenced.cards[0].spanText, "1998-2003");
assert.strictEqual(fenced.cards[0].pace, "Slow");

const bad = Phone.parseScreenshotResponse("sorry I cannot", DATA);
assert.strictEqual(bad.ok, false);

const liveAfterShot = Phone.evaluateLive(DATA, { line: parsed.line, picks: 1, cards: parsed.cards.map((c) => ({ ...c })) });
assert.ok(liveAfterShot && liveAfterShot.order.length >= 1);
assert.strictEqual(liveAfterShot.topN, 1);

console.log("test_rewind_phone ok");
