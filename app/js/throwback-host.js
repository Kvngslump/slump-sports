/* Phone host for Throwback: loads data/desktop/throwback.json.gz from the private data branch with the same
   fine-grained token as the board, caches it in IndexedDB so the game works offline, keeps stats in localStorage.
   The token is only sent to api.github.com and never shown or logged. */
"use strict";
(function () {
  const PATH = "data/desktop/throwback.json.gz";
  const URL_ = `https://api.github.com/repos/${Feed.REPO}/contents/${PATH}?ref=${Feed.FEED_REF}`;
  const DB = "slump-throwback", STORE = "file", MAX_AGE_MS = 20 * 3600 * 1000;
  const open = () => new Promise((res, rej) => { const q = indexedDB.open(DB, 1); q.onupgradeneeded = () => q.result.createObjectStore(STORE); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  async function readCache() {
    try { const db = await open(); const r = await new Promise((res, rej) => { const q = db.transaction(STORE).objectStore(STORE).get("current"); q.onsuccess = () => res(q.result || null); q.onerror = () => rej(q.error); }); db.close(); return r; } catch { return null; }
  }
  async function writeCache(rec) {
    try { const db = await open(); await new Promise((res, rej) => { const tx = db.transaction(STORE, "readwrite"); tx.objectStore(STORE).put(rec, "current"); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); db.close(); } catch { /* optional */ }
  }
  async function decode(buf) { const o = JSON.parse(await Feed.gunzipBytes(buf)); if (!o || !Array.isArray(o.players) || !o.fields) throw new Error("bad file"); return o; }
  async function loadData() {
    if (window.__tbFixtureUrl) return decode(await (await fetch(window.__tbFixtureUrl)).arrayBuffer());   // tests only
    const cached = await readCache();
    const fresh = cached && Date.now() - cached.at < MAX_AGE_MS;
    if (fresh) return cached.data;
    const token = Feed.getToken();
    let why = "";
    if (!token) why = "Add a GitHub token in Settings to load the game data.";
    else {
      try {
        const res = await fetch(URL_, { headers: { Accept: "application/vnd.github.raw", Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28" } });
        if (res.ok) { const data = await decode(await res.arrayBuffer()); await writeCache({ at: Date.now(), data }); return data; }
        why = res.status === 404 ? "The Throwback file is not on the data branch yet." : res.status === 401 || res.status === 403 ? `GitHub refused the saved token (HTTP ${res.status}).` : `GitHub returned HTTP ${res.status}.`;
      } catch { why = "Could not reach GitHub."; }
    }
    if (cached) return cached.data;      // offline or refused: the saved copy still plays
    throw new Error(why);
  }
  const storage = { get: (k) => { try { return localStorage.getItem(`slump.throwback.${k}`); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(`slump.throwback.${k}`, v); } catch { /* optional */ } } };
  function render() { return `<div id="tb-host" class="tb-host"></div>`; }
  function bind() { const n = document.getElementById("tb-host"); if (n && window.Throwback) Throwback.mount(n, { loadData, storage }); }
  if (window.Views) Views.screens.throwback = { noFeed: true, title: "Throwback", icon: "⏪", sub: "Practice game: pick real hidden games that clear the line · climb to 100x (practice points)", render, bind };
})();
