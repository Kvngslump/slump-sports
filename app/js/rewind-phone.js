/* Phone Rewind helpers: fuzzy player search, shorthand year spans, live ranking prep,
   and screenshot JSON parsing. Ranking math stays in RewindCore (unchanged). */
"use strict";
(function (root) {
  const GEMINI_KEY = "slump.geminiKey";
  const ALIASES = {
    kd: "Kevin Durant",
    lbj: "LeBron James",
    ad: "Anthony Davis",
    cp3: "Chris Paul",
    sc: "Stephen Curry",
    steph: "Stephen Curry",
    curry: "Stephen Curry",
    giannis: "Giannis Antetokounmpo",
    jokic: "Nikola Jokic",
    luka: "Luka Doncic",
    kawhi: "Kawhi Leonard",
    klaw: "Kawhi Leonard",
    pg13: "Paul George",
    pg: "Paul George",
    dame: "Damian Lillard",
    lillard: "Damian Lillard",
    harden: "James Harden",
    kyrie: "Kyrie Irving",
    russ: "Russell Westbrook",
    westbrook: "Russell Westbrook",
    embiid: "Joel Embiid",
    tatum: "Jayson Tatum",
    booker: "Devin Booker",
    butler: "Jimmy Butler",
    jimmy: "Jimmy Butler",
    kyrieirving: "Kyrie Irving",
    kd35: "Kevin Durant",
    bron: "LeBron James",
    lebron: "LeBron James",
  };

  const core = () => root.RewindCore;
  const norm = (s) => (core() && core().norm ? core().norm(s) : String(s || "").toLowerCase().replace(/[^a-z]/g, ""));
  const namesOf = (data) => (core() && data ? core().names(data) : (data && data.players ? data.players.map((p) => p[0]) : []));

  function expandYear(token) {
    const s = String(token || "").trim();
    if (/^\d{4}$/.test(s)) return Number(s);
    if (/^\d{2}$/.test(s)) {
      const n = Number(s);
      return n <= 30 ? 2000 + n : 1900 + n;
    }
    return null;
  }

  // 10-15 -> 2010-2015, 98-03 -> 1998-2003, 16 -> 2016 (one season: 2016-2017).
  function parseSpanShorthand(text) {
    const raw = String(text || "").trim();
    if (!raw) return null;
    const range = raw.match(/^(\d{2,4})\s*(?:[-–—/]|to)+\s*(\d{2,4})$/i);
    if (range) {
      let start = expandYear(range[1]);
      let end = expandYear(range[2]);
      if (start == null || end == null) return null;
      if (range[1].length === 4 && range[2].length === 2) end = Number(String(start).slice(0, 2) + range[2]);
      else if (range[2].length === 2 && end < start) end += 100;
      if (!Number.isInteger(start) || !Number.isInteger(end) || end <= start || end - start > 25) return null;
      return { start, end, text: `${start}-${end}`, single: false };
    }
    const one = raw.match(/^(\d{2}|\d{4})$/);
    if (one) {
      const start = expandYear(one[1]);
      if (start == null || start < 1946 || start > 2035) return null;
      return { start, end: start + 1, text: String(start), single: true };
    }
    const fallback = core() && core().parseSpan ? core().parseSpan(raw) : null;
    if (!fallback) return null;
    return { start: fallback.start, end: fallback.end, text: `${fallback.start}-${fallback.end}`, single: false };
  }

  function formatSpan(parsed) {
    if (!parsed) return "";
    return parsed.single ? String(parsed.start) : `${parsed.start}-${parsed.end}`;
  }

  function initialsOf(name) {
    return String(name || "").split(/\s+/).filter(Boolean).map((p) => p[0]).join("").toLowerCase();
  }

  function levenshtein(a, b) {
    const s = String(a), t = String(b);
    if (s === t) return 0;
    if (!s.length) return t.length;
    if (!t.length) return s.length;
    const row = Array.from({ length: t.length + 1 }, (_, i) => i);
    for (let i = 1; i <= s.length; i++) {
      let prev = i - 1;
      row[0] = i;
      for (let j = 1; j <= t.length; j++) {
        const cur = row[j];
        const cost = s[i - 1] === t[j - 1] ? 0 : 1;
        row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + cost);
        prev = cur;
      }
    }
    return row[t.length];
  }

  function scoreName(query, name) {
    const qRaw = String(query || "").trim();
    const q = qRaw.toLowerCase().replace(/[^a-z0-9]/g, "");
    const nq = norm(qRaw);
    const nn = norm(name);
    if (!q && !nq) return 0;
    const parts = String(name).trim().split(/\s+/);
    const first = norm(parts[0] || "");
    const last = norm(parts[parts.length - 1] || "");
    const ini = initialsOf(name);
    let score = 0;
    if (nn === nq || name.toLowerCase() === qRaw.toLowerCase()) score = Math.max(score, 100);
    if (last === nq) score = Math.max(score, 92);
    if (first === nq) score = Math.max(score, 80);
    if (ini === q || ini === nq) score = Math.max(score, 88);
    if (last.startsWith(nq) && nq.length >= 2) score = Math.max(score, 78);
    if (first.startsWith(nq) && nq.length >= 2) score = Math.max(score, 70);
    if (nn.startsWith(nq) && nq.length >= 2) score = Math.max(score, 74);
    if (nq.length >= 2 && nn.includes(nq)) score = Math.max(score, 64);
    if (q.length >= 2 && ini.startsWith(q)) score = Math.max(score, 72);
    if (nq.length >= 3) {
      const dLast = levenshtein(nq, last);
      const dFull = levenshtein(nq, nn);
      if (dLast <= 1) score = Math.max(score, 68);
      else if (dLast === 2 && nq.length >= 5) score = Math.max(score, 52);
      if (dFull <= 2) score = Math.max(score, 60);
    }
    return score;
  }

  function searchPlayers(data, query, limit) {
    const cap = limit == null ? 8 : limit;
    const qRaw = String(query || "").trim();
    if (!qRaw || !data) return [];
    const aliasKey = qRaw.toLowerCase().replace(/[^a-z0-9]/g, "");
    const alias = ALIASES[aliasKey];
    const list = namesOf(data);
    const scored = [];
    for (const name of list) {
      let score = scoreName(qRaw, name);
      if (alias && name === alias) score = Math.max(score, 99);
      if (score > 0) scored.push({ name, score });
    }
    scored.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    const seen = new Set();
    const out = [];
    for (const row of scored) {
      if (seen.has(row.name)) continue;
      seen.add(row.name);
      out.push(row);
      if (out.length >= cap) break;
    }
    return out;
  }

  function bestPlayerName(data, query) {
    const hits = searchPlayers(data, query, 5);
    if (!hits.length) return String(query || "").trim();
    if (hits[0].score >= 64 && (hits.length === 1 || hits[0].score - hits[1].score >= 6 || hits[0].score >= 88)) return hits[0].name;
    const found = core() && data ? core().findPlayer(data, query) : null;
    return found ? found[0] : hits[0].name;
  }

  function playerSeasons(data, name) {
    if (!core() || !data || !name) return [];
    const p = core().findPlayer(data, name);
    if (!p || !p[2]) return [];
    return Object.keys(p[2]).sort();
  }

  function suggestedSpans(seasons) {
    if (!seasons || !seasons.length) return [];
    const starts = seasons.map((s) => Number(String(s).slice(0, 4))).filter((n) => Number.isInteger(n));
    if (!starts.length) return [];
    const first = Math.min(...starts), last = Math.max(...starts);
    const chips = [];
    const full = `${first}-${last + 1}`;
    chips.push(full);
    if (last - first >= 5) chips.push(`${last - 4}-${last + 1}`);
    if (last - first >= 2) chips.push(`${Math.max(first, last - 1)}-${last + 1}`);
    return [...new Set(chips)].slice(0, 3);
  }

  function cardReady(card) {
    return !!(card && String(card.player || "").trim() && parseSpanShorthand(card.spanText));
  }

  function cardsForEval(cards) {
    return (cards || []).map((c) => {
      const sp = parseSpanShorthand(c.spanText);
      return {
        player: c.player,
        spanText: sp ? `${sp.start}-${sp.end}` : c.spanText,
        span: sp ? { start: sp.start, end: sp.end } : undefined,
        avg: c.avg === "" || c.avg == null ? null : Number(c.avg),
        pace: c.pace,
        def: c.def,
        min: c.min,
      };
    });
  }

  function canLiveRank(v) {
    if (!v || v.line === "" || v.line == null || !isFinite(Number(v.line))) return false;
    return (v.cards || []).some(cardReady);
  }

  function evaluateLive(data, v) {
    if (!data || !core() || !canLiveRank(v)) return null;
    return core().evaluateRound(data, Number(v.line), cardsForEval(v.cards), Number(v.picks));
  }

  function extractJson(text) {
    let s = String(text == null ? "" : text).trim();
    if (!s) return null;
    const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) s = fence[1].trim();
    try { return JSON.parse(s); } catch { /* try to find an object or array */ }
    const obj = s.match(/\{[\s\S]*\}/);
    if (obj) { try { return JSON.parse(obj[0]); } catch { /* */ } }
    const arr = s.match(/\[[\s\S]*\]/);
    if (arr) { try { return JSON.parse(arr[0]); } catch { /* */ } }
    return null;
  }

  function geminiText(payload) {
    if (payload == null) return "";
    if (typeof payload === "string") return payload;
    if (typeof payload.text === "string") return payload.text;
    const c = payload.candidates && payload.candidates[0];
    const parts = (c && c.content && c.content.parts) || [];
    return parts.filter((p) => typeof p.text === "string" && !p.thought).map((p) => p.text).join("").trim();
  }

  function normTier(kind, raw) {
    if (raw == null || raw === "") return "";
    if (core() && core().tierOf) return core().tierOf(raw, kind) || "";
    const t = String(raw).trim();
    return t;
  }

  function asAvg(v) {
    if (v == null || v === "") return "";
    const n = Number(String(v).replace(/[^\d.]/g, ""));
    return isFinite(n) ? String(n) : "";
  }

  function parseScreenshotResponse(payload, data) {
    const text = geminiText(payload);
    const json = extractJson(text);
    if (!json) return { ok: false, error: "Could not read card data from that screenshot.", line: "", cards: [] };
    const rootObj = Array.isArray(json) ? { cards: json } : json;
    const rawCards = Array.isArray(rootObj.cards) ? rootObj.cards : Array.isArray(rootObj.players) ? rootObj.players : [];
    const lineRaw = rootObj.line != null ? rootObj.line : rootObj.lineToBeat != null ? rootObj.lineToBeat : rootObj.points;
    const line = lineRaw == null || lineRaw === "" ? "" : String(lineRaw).replace(/[^\d.]/g, "");
    const cards = rawCards.slice(0, 10).map((c) => {
      const src = c && typeof c === "object" ? c : { player: c };
      const playerRaw = src.player || src.name || src.playerName || "";
      const player = data ? bestPlayerName(data, playerRaw) : String(playerRaw || "").trim();
      const spanRaw = src.spanText || src.span || src.years || src.year || src.seasons || "";
      const parsed = parseSpanShorthand(spanRaw);
      return {
        player,
        spanText: parsed ? formatSpan(parsed) : String(spanRaw || "").trim(),
        avg: asAvg(src.avg != null ? src.avg : src.ppg != null ? src.ppg : src.avgPpg),
        pace: normTier("pace", src.pace),
        def: normTier("def", src.def != null ? src.def : src.oppDef != null ? src.oppDef : src.defense),
        min: normTier("min", src.min != null ? src.min : src.minutes),
      };
    }).filter((c) => c.player || c.spanText);
    if (!cards.length && !line) return { ok: false, error: "No line or cards were found in that screenshot.", line: "", cards: [] };
    return { ok: true, line, cards, raw: rootObj };
  }

  const VISION_PROMPT = [
    "Read these Chalkboard Rewind screenshots for NBA points cards.",
    "Return JSON only, no markdown, with this shape:",
    '{"line":16.5,"cards":[{"player":"Full Name","span":"2010-2015","avg":22.3,"pace":"Fast","def":"Med","min":"High"}]}',
    "Rules: line is the points line to beat if visible. Each card is one player.",
    "span is the year range printed on the card. avg is average PPG if shown, else omit.",
    "pace is Slow, Med, or Fast. def is Weak, Med, or Elite (opponent defense). min is Low, Med, or High.",
    "If a hint is missing, use an empty string. Keep card order top to bottom, left to right.",
    "Use the printed player names. Do not invent cards that are not in the image.",
  ].join(" ");

  function visionBody(images) {
    const parts = [{ text: VISION_PROMPT }];
    for (const img of images || []) {
      if (!img || !img.data) continue;
      parts.push({ inlineData: { mimeType: img.mimeType || "image/jpeg", data: img.data } });
    }
    return {
      contents: [{ role: "user", parts }],
      generationConfig: { temperature: 0.1, maxOutputTokens: 4096, responseMimeType: "application/json" },
    };
  }

  function getGeminiKey() {
    try { return localStorage.getItem(GEMINI_KEY) || ""; } catch { return ""; }
  }
  function setGeminiKey(k) {
    const G = root.GeminiClient;
    const v = G && G.normalizeKey ? G.normalizeKey(k) : String(k || "").trim();
    if (G && G.validKey && !G.validKey(v)) return false;
    try { localStorage.setItem(GEMINI_KEY, v); return true; } catch { return false; }
  }
  function hasGeminiKey() {
    const G = root.GeminiClient;
    const k = getGeminiKey();
    return G && G.validKey ? G.validKey(k) : k.length >= 10;
  }

  async function parseScreenshots(images, opts) {
    const G = root.GeminiClient;
    const key = (opts && opts.key) || getGeminiKey();
    if (!G || !G.generate) return { ok: false, reason: "no_client", message: "Gemini is not available on this screen." };
    if (!G.validKey(key)) return { ok: false, reason: "no_key", message: "Add a Gemini API key to read screenshots." };
    const body = visionBody(images);
    const r = await G.generate(key, "rewind-screenshot", { n: (images || []).length, t: (opts && opts.now) || Date.now() }, {
      search: false, skipCache: true, body, fetchImpl: opts && opts.fetchImpl, timeoutMs: (opts && opts.timeoutMs) || 60000,
    });
    if (!r || !r.ok) return { ok: false, reason: (r && r.reason) || "error", message: (r && r.message) || "Gemini could not read that screenshot." };
    const parsed = parseScreenshotResponse(r, opts && opts.data);
    if (!parsed.ok) return parsed;
    return { ...parsed, model: r.model };
  }

  const api = {
    GEMINI_KEY, ALIASES, expandYear, parseSpanShorthand, formatSpan, initialsOf, searchPlayers, bestPlayerName,
    playerSeasons, suggestedSpans, cardReady, cardsForEval, canLiveRank, evaluateLive, extractJson, geminiText,
    parseScreenshotResponse, VISION_PROMPT, visionBody, getGeminiKey, setGeminiKey, hasGeminiKey, parseScreenshots,
  };
  root.RewindPhone = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
