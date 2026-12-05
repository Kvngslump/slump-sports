/* Load the private desktop feed the same way the Electron app does:
   GET data/desktop/feed.json.gz on the data branch via the GitHub API.
   The token lives only in this device's localStorage and is never logged. */
"use strict";

const REPO = "Kvngslump/sportstool-app";
const FEED_PATH = "data/desktop/feed.json.gz";
const FEED_REF = "data";
const FEED_API = `https://api.github.com/repos/${REPO}/contents/${FEED_PATH}?ref=${FEED_REF}`;
const SHOTZONES_PATH = "data/desktop/shotzones.json.gz";
const SHOTZONES_API = `https://api.github.com/repos/${REPO}/contents/${SHOTZONES_PATH}?ref=${FEED_REF}`;

const TOKEN_KEY = "slump.githubToken";
const IDB_NAME = "slump-app";
const IDB_STORE = "feed";

function getToken() {
  try { return localStorage.getItem(TOKEN_KEY) || ""; } catch { return ""; }
}
function setToken(token) {
  const t = String(token || "").trim();
  try {
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  } catch { /* storage optional */ }
}
function hasToken() { return !!getToken(); }

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function cacheFeed(record) {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(record, "current");
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch { /* cache optional */ }
}
async function readCachedFeed() {
  try {
    const db = await openDb();
    const rec = await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const q = tx.objectStore(IDB_STORE).get("current");
      q.onsuccess = () => resolve(q.result || null);
      q.onerror = () => reject(q.error);
    });
    db.close();
    return rec || null;
  } catch { return null; }
}

async function gunzipBytes(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const isGz = u8.length >= 2 && u8[0] === 0x1f && u8[1] === 0x8b;
  if (!isGz) return new TextDecoder("utf-8").decode(u8);
  if (typeof DecompressionStream === "function") {
    const stream = new Blob([u8]).stream().pipeThrough(new DecompressionStream("gzip"));
    const raw = await new Response(stream).arrayBuffer();
    return new TextDecoder("utf-8").decode(raw);
  }
  throw new Error("This browser cannot unzip the board feed.");
}

function decodeFeed(jsonText) {
  const feed = JSON.parse(jsonText);
  if (!feed || typeof feed !== "object" || !Array.isArray(feed.props)) throw new Error("feed has no props");
  return Lib.filterFeed(feed);
}


function applyStyle(feed, style) {
  if (!feed || !style || !style.players) return feed;
  const cur = feed.style;
  if (!cur) { feed.style = style; return feed; }
  const asof = (d) => String((d && d.asof) || "");
  const preferNew = !asof(cur) || (asof(style) && asof(style) >= asof(cur));
  const base = preferNew ? style : cur, extra = preferNew ? cur : style;
  feed.style = {
    ...extra, ...base,
    players: { ...(extra.players || {}), ...(base.players || {}) },
    teams: { ...(extra.teams || {}), ...(base.teams || {}) },
    league: base.league || extra.league || {},
    asof: asof(base) || asof(extra),
    zones: base.zones || extra.zones,
    playtypes: base.playtypes || extra.playtypes,
  };
  return feed;
}

async function downloadShotzones(token) {
  token = token || getToken();
  if (!token) return { ok: false, code: "no-token", message: "Add a GitHub token in Settings to load shot zones." };
  let res;
  try {
    res = await fetch(SHOTZONES_API, { headers: { Accept: "application/vnd.github.raw", Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28" } });
  } catch (err) {
    return { ok: false, code: "offline", message: `Could not reach GitHub: ${Lib.redact(err && err.message)}` };
  }
  if (res.status === 401 || res.status === 403) return { ok: false, code: "token-invalid", message: `GitHub refused the saved token (HTTP ${res.status}).` };
  if (res.status === 404) return { ok: false, code: "not-published", message: "The shot-zone file is not on the data branch yet." };
  if (!res.ok) return { ok: false, code: "http", message: `GitHub returned HTTP ${res.status}.` };
  try {
    const data = JSON.parse(await gunzipBytes(await res.arrayBuffer()));
    if (!data || !data.players) throw new Error("file has no players");
    return { ok: true, data };
  } catch (err) {
    return { ok: false, code: "bad-file", message: `The shot-zone file could not be read: ${Lib.redact(err && err.message)}` };
  }
}

async function downloadFeed(token) {
  if (!token) return { ok: false, code: "no-token", message: "Add a GitHub token in Settings to load the board." };
  let res;
  try {
    res = await fetch(FEED_API, {
      headers: {
        Accept: "application/vnd.github.raw",
        Authorization: `Bearer ${token}`,
        "X-GitHub-Api-Version": "2022-11-28",
      },
    });
  } catch (err) {
    return { ok: false, code: "offline", message: `Could not reach GitHub: ${Lib.redact(err && err.message)}` };
  }
  if (res.status === 401 || res.status === 403) {
    return { ok: false, code: "token-invalid", message: `GitHub refused the saved token (HTTP ${res.status}). Paste a new fine-grained token with Contents: Read on ${REPO}.` };
  }
  if (res.status === 404) {
    return { ok: false, code: "not-published", message: "The desktop feed is not on the data branch yet." };
  }
  if (!res.ok) return { ok: false, code: "http", message: `GitHub returned HTTP ${res.status}.` };
  try {
    const buf = await res.arrayBuffer();
    const feed = decodeFeed(await gunzipBytes(buf));
    const sz = await downloadShotzones(token);
    if (sz.ok) applyStyle(feed, sz.data);
    const record = { feed, fetchedAt: new Date().toISOString(), board_date: feed.board_date || "", source: "github" };
    await cacheFeed(record);
    return { ok: true, ...record };
  } catch (err) {
    return { ok: false, code: "bad-feed", message: `The feed could not be read: ${Lib.redact(err && err.message)}` };
  }
}

async function testToken(token) {
  const t = String(token || "").trim();
  if (!t) return { ok: false, message: "Paste a token first." };
  const r = await downloadFeed(t);
  if (r.ok) return { ok: true, message: `Token works. Board ${r.board_date || "loaded"} with ${(r.feed.props || []).length} props.`, record: r };
  return { ok: false, message: r.message, code: r.code };
}

window.Feed = {
  REPO, FEED_PATH, FEED_REF, TOKEN_KEY,
  getToken, setToken, hasToken, downloadFeed, testToken, readCachedFeed, cacheFeed, decodeFeed, gunzipBytes, downloadShotzones, applyStyle,
};
