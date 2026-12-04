// Node check of the phone's vendored Gemini client: fallback chain, backoff, redaction, cache.
"use strict";
const assert = require("assert");
global.window = {};
require("../app/js/gemini-client.js");
const G = window.GeminiClient;
const KEY = "AIzaSyFAKEKEYFORTESTS0123456789abcd";
const ok = (text) => ({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] }) });
const err = (status, body) => ({ ok: false, status, json: async () => body });
(async () => {
  // 429 per-minute twice with retryDelay, then the next model answers
  let calls = [], slept = [];
  const seq = [err(429, { error: { status: "RESOURCE_EXHAUSTED", details: [{ retryDelay: "2s" }] } }),
    err(429, { error: { status: "RESOURCE_EXHAUSTED", details: [{ retryDelay: "2s" }] } }),
    err(429, { error: { status: "RESOURCE_EXHAUSTED", details: [{ retryDelay: "2s" }] } }), ok("Fine:")];
  const r = await G.generate(KEY, "q1", { a: 1 }, { fetchImpl: async (url, init) => { calls.push(url); assert(!url.includes(KEY)); assert.strictEqual(init.headers["x-goog-api-key"], KEY); return seq.shift(); }, sleep: async (ms) => slept.push(ms) });
  assert(r.ok && r.model === G.MODELS[1], JSON.stringify(r));
  assert.deepStrictEqual(slept, [2000, 2000]);
  assert(calls[0].includes(G.MODELS[0]) && calls[3].includes(G.MODELS[1]));
  // cache: same question + context does not call again
  const c = await G.generate(KEY, "q1", { a: 1 }, { fetchImpl: async () => { throw new Error("should not call"); } });
  assert(c.ok && c.cached);
  // daily limit skips retries and falls through every model, message names the daily limit
  G._setWorkingModel(null); G.clearAnswerCache();
  let n = 0;
  const d = await G.generate(KEY, "q2", {}, { fetchImpl: async () => { n++; return err(429, { error: { status: "RESOURCE_EXHAUSTED", message: "GenerateRequestsPerDay exceeded" } }); }, sleep: async () => {} });
  assert(!d.ok && /daily/.test(d.message) && n === G.MODELS.length);
  // an error echoing the key is redacted
  const a = await G.generate(KEY, "q3", {}, { fetchImpl: async () => err(400, { error: { status: "INVALID_ARGUMENT", message: `API key not valid ${KEY}` } }) });
  assert(!a.ok && a.reason === "auth" && !JSON.stringify(a).includes(KEY));
  console.log("test_gemini_client ok");
})().catch((e) => { console.error(e); process.exit(1); });
