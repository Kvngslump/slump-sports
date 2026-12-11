/* Vendored unchanged from slump-desktop app/js/ledger-sync-core.js @ 861a5b4 by tools/sync-desktop.sh. Edit the desktop copy, then re-sync. */
/* 1.8.5 Tracker sync core: one shared copy of the tracker, kept as data/tracker/ledger.json on the private
   sportstool-app "data" branch (GitHub Contents API). Used unchanged by the desktop app (main process does the
   GitHub calls, so the token never reaches the page) and by the phone app (vendored; it already holds a token
   in its own localStorage). The token is never written to the file, a repo or a log.
   Rules: a slip's identity is created+id; the newest edit (slip.updated, ms) wins per slip; removes leave a
   tombstone so another device does not bring the slip back; two slips that ended up with the same id on two
   devices are kept and the later one gets a short suffix; settings (bankroll rules) are last-edit-wins as one
   block. Saves always land on this device first, so everything works offline and syncs later. */
"use strict";
(function (root) {
  const SY = {};
  const REPO = "Kvngslump/sportstool-app", PATH = "data/tracker/ledger.json", BRANCH = "data";
  const API = "https://api.github.com/repos/" + REPO + "/contents/" + PATH;
  const TOMB_MS = 120 * 864e5;
  SY.REPO = REPO; SY.PATH = PATH; SY.BRANCH = BRANCH;

  const sortKeys = (v) => (Array.isArray(v) ? v.map(sortKeys) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])])) : v);
  const stable = (v) => JSON.stringify(sortKeys(v));
  const baseId = (s) => String(s.origId || s.id);
  SY.uid = (s) => String(s.created || "") + "|" + baseId(s);
  SY.ts = (s) => (Number.isFinite(+s.updated) && +s.updated > 0 ? +s.updated : Date.parse(s.created) || 0);
  const isSlip = (s) => s && typeof s === "object" && typeof s.id === "string" && s.id && Array.isArray(s.legs);
  const hash4 = (t) => { let h = 5381; for (const c of String(t)) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return h.toString(36).slice(-4).padStart(4, "0"); };
  const strip = (s) => { const { updated, ...rest } = s; return rest; };

  SY.empty = () => ({ v: 1, slips: [], tombs: {}, settings: null });
  SY.clean = function (d) {
    const o = SY.empty();
    if (!d || typeof d !== "object") return o;
    o.slips = (Array.isArray(d.slips) ? d.slips : []).filter(isSlip);
    for (const [k, v] of Object.entries(d.tombs && typeof d.tombs === "object" ? d.tombs : {})) if (+v > 0) o.tombs[k] = +v;
    const st = d.settings;
    o.settings = st && typeof st === "object" && st.bank && typeof st.bank === "object" ? { bank: st.bank, notes: st.notes && typeof st.notes === "object" ? st.notes : {}, updated: +st.updated || 0 } : null;
    return o;
  };

  // Stamp edits: a slip that is new or different from the stored copy gets updated=now; a slip that vanished gets a tombstone.
  SY.stamp = function (prev, next, tombs, now) {
    const pm = new Map(prev.filter(isSlip).map((s) => [SY.uid(s), s]));
    const t = Object.assign({}, tombs || {});
    const seen = new Set();
    const slips = next.map((s) => {
      if (!isSlip(s)) return s;
      const k = SY.uid(s); seen.add(k);
      const p = pm.get(k);
      if (p && stable(strip(p)) === stable(strip(s))) return p.updated != null ? Object.assign({}, s, { updated: p.updated }) : s;
      delete t[k];
      return Object.assign({}, s, { updated: now });
    });
    for (const k of pm.keys()) if (!seen.has(k)) t[k] = now;
    return { slips, tombs: t };
  };

  SY.merge = function (a, b, now) {
    a = SY.clean(a); b = SY.clean(b);
    const tombs = {};
    for (const t of [a.tombs, b.tombs]) for (const [k, v] of Object.entries(t)) tombs[k] = Math.max(tombs[k] || 0, v);
    const m = new Map();
    for (const s of a.slips.concat(b.slips)) { const k = SY.uid(s); const c = m.get(k); if (!c || SY.ts(s) > SY.ts(c)) m.set(k, s); }
    let slips = [...m.entries()].filter(([k, s]) => !(tombs[k] >= SY.ts(s))).map(([, s]) => s);
    // same id on two devices for different slips: earliest keeps it, the others get a short suffix (same answer everywhere)
    const groups = new Map();
    for (const s of slips) { const g = groups.get(baseId(s)) || []; g.push(s); groups.set(baseId(s), g); }
    slips = [];
    for (const [id, g] of groups) {
      g.sort((x, y) => (Date.parse(x.created) || 0) - (Date.parse(y.created) || 0) || String(x.created).localeCompare(String(y.created)));
      g.forEach((s, i) => {
        const o = Object.assign({}, s);
        if (i === 0) { o.id = id; delete o.origId; } else { o.id = id + "-" + hash4(s.created); o.origId = id; }
        slips.push(o);
      });
    }
    const cut = (now || Date.now()) - TOMB_MS;
    for (const k of Object.keys(tombs)) if (tombs[k] < cut) delete tombs[k];
    slips.sort((x, y) => (Date.parse(x.created) || 0) - (Date.parse(y.created) || 0) || (x.id < y.id ? -1 : 1));
    const sa = a.settings, sb = b.settings;
    const settings = !sa ? sb : !sb ? sa : (sb.updated > sa.updated ? sb : sa);
    return { v: 1, slips, tombs, settings };
  };
  SY.canon = (d) => { const c = SY.clean(d); return stable({ slips: c.slips.map((s) => s).sort((x, y) => (SY.uid(x) < SY.uid(y) ? -1 : 1)), tombs: c.tombs, settings: c.settings }); };

  // ---- base64 / GitHub
  const enc = (str) => {
    if (typeof Buffer !== "undefined") return Buffer.from(str, "utf8").toString("base64");
    let bin = ""; for (const b of new TextEncoder().encode(str)) bin += String.fromCharCode(b); return btoa(bin);
  };
  const dec = (b64) => {
    const clean = String(b64 || "").replace(/\s/g, "");
    if (typeof Buffer !== "undefined") return Buffer.from(clean, "base64").toString("utf8");
    return new TextDecoder().decode(Uint8Array.from(atob(clean), (c) => c.charCodeAt(0)));
  };
  const hdr = (token) => ({ Accept: "application/vnd.github+json", Authorization: "Bearer " + token, "X-GitHub-Api-Version": "2022-11-28" });
  const WRITE_HELP = "This token can read the board but not save to it. Make a fine-grained token on sportstool-app with Contents: Read and write, and paste it in again.";
  const fail = (code, message, status) => ({ ok: false, code, message, status });

  SY.pull = async function (token, f) {
    if (!token) return fail("no-token", "Add your GitHub token to sync slips across devices.");
    let res;
    try { res = await f(API + "?ref=" + BRANCH, { headers: hdr(token), cache: "no-store" }); }
    catch { return fail("offline", "Offline. Slips are saved here and will sync when you are back online."); }
    if (res.status === 404) return { ok: true, doc: null, sha: null };
    if (res.status === 401) return fail("token-invalid", "GitHub rejected the saved token (expired or revoked). Paste a new one.", 401);
    if (res.status === 403) return fail("forbidden", "GitHub said no (403): the token cannot read sportstool-app, or GitHub is rate limiting. Try again in a minute.", 403);
    if (!res.ok) return fail("http", "GitHub returned HTTP " + res.status + ".", res.status);
    try {
      const j = await res.json();
      let text = j.content ? dec(j.content) : null;
      if (text == null) { const raw = await f(API + "?ref=" + BRANCH, { headers: Object.assign(hdr(token), { Accept: "application/vnd.github.raw" }), cache: "no-store" }); text = await raw.text(); }
      return { ok: true, doc: SY.clean(JSON.parse(text)), sha: j.sha };
    } catch { return fail("bad-file", "The shared tracker file could not be read."); }
  };

  SY.push = async function (token, doc, sha, f, device) {
    const body = { message: "Tracker sync" + (device ? " (" + device + ")" : ""), content: enc(JSON.stringify(Object.assign({}, doc, { writtenAt: new Date().toISOString(), device: device || "" }))), branch: BRANCH };
    if (sha) body.sha = sha;
    let res;
    try { res = await f(API, { method: "PUT", headers: Object.assign(hdr(token), { "Content-Type": "application/json" }), body: JSON.stringify(body) }); }
    catch { return fail("offline", "Offline. Slips are saved here and will sync when you are back online."); }
    if (res.ok) return { ok: true };
    if (res.status === 409 || res.status === 422) return { ok: false, conflict: true, status: res.status };
    if (res.status === 401) return fail("token-invalid", "GitHub rejected the saved token (expired or revoked). Paste a new one.", 401);
    if (res.status === 403 || res.status === 404) return fail("read-only", WRITE_HELP, res.status);
    return fail("http", "GitHub returned HTTP " + res.status + " while saving.", res.status);
  };

  // One full round: pull, merge with this device's copy, push if the shared copy is behind. Retries on a race.
  SY.syncOnce = async function (token, localDoc, f, device) {
    f = f || (typeof fetch === "function" ? fetch : null);
    if (!f) return fail("offline", "No network access here.");
    let local = SY.clean(localDoc);
    for (let i = 0; i < 3; i++) {
      const pl = await SY.pull(token, f);
      if (!pl.ok) return pl;
      const merged = SY.merge(local, pl.doc || SY.empty());
      const same = pl.doc && SY.canon(merged) === SY.canon(pl.doc);
      if (same) return { ok: true, doc: merged, pushed: false, remoteCount: pl.doc.slips.length };
      const pr = await SY.push(token, merged, pl.sha, f, device);
      if (pr.ok) return { ok: true, doc: merged, pushed: true, remoteCount: merged.slips.length };
      if (!pr.conflict) return pr;
      local = merged;
    }
    return fail("busy", "The shared tracker changed while saving. Tap Sync again.");
  };

  // ---- the per-device client (shared by desktop and phone). env supplies storage and the transport.
  SY.makeClient = function (env) {
    const C = {}, META = "slump.sync";
    let busy = false, timer = null, lastTry = 0;
    const ls = env.storage;
    const meta = () => { try { return JSON.parse(ls.getItem(META) || "{}") || {}; } catch { return {}; } };
    const put = (m) => { try { ls.setItem(META, JSON.stringify(m)); } catch { /* storage full */ } };
    C.status = { state: "idle", message: "" };
    const say = (state, message) => { C.status = { state, message }; if (env.onStatus) env.onStatus(C.status); };

    C.localDoc = function () {
      const m = meta();
      let settings = m.settings || null;
      if (env.readSettings) {
        const s = env.readSettings();
        if (s && s.bank && s.bank.bankroll != null) { if (!m.settingsUpdated) { m.settingsUpdated = Date.now(); put(m); } settings = { bank: s.bank, notes: s.notes || {}, updated: m.settingsUpdated }; }
        else settings = null;
      }
      return { v: 1, slips: env.readSlips(), tombs: m.tombs || {}, settings };
    };
    C.store = function (next) {
      const m = meta();
      const r = SY.stamp(env.readSlips(), next, m.tombs, Date.now());
      env.writeSlips(r.slips); m.tombs = r.tombs; m.dirty = true; put(m); C.schedule();
    };
    C.touchSettings = function () { const m = meta(); m.settingsUpdated = Math.max(Date.now(), (m.settingsUpdated || 0) + 1); m.dirty = true; put(m); C.schedule(); };
    C.dirty = () => !!meta().dirty;
    C.schedule = function (ms) { if (timer && env.clearTimer) env.clearTimer(timer); if (env.setTimer) timer = env.setTimer(() => { timer = null; C.sync(); }, ms == null ? 2500 : ms); };

    C.apply = function (doc) {
      const cur = C.localDoc();
      const merged = SY.merge(cur, doc);
      const changed = SY.canon(merged) !== SY.canon(cur);
      const m = meta(); m.tombs = merged.tombs;
      if (merged.settings) { if (env.writeSettings) { if (!cur.settings || merged.settings.updated > cur.settings.updated) { env.writeSettings(merged.settings.bank, merged.settings.notes); m.settingsUpdated = merged.settings.updated; } } else m.settings = merged.settings; }
      put(m);
      if (changed) env.writeSlips(merged.slips);
      return { changed, merged };
    };

    C.sync = async function (opts) {
      opts = opts || {};
      if (busy) return C.status;
      if (!opts.manual && Date.now() - lastTry < 3000) return C.status;
      busy = true; lastTry = Date.now(); say("syncing", "Syncing…");
      try {
        const sent = C.localDoc();
        const res = await env.run(sent);
        if (res && res.ok) {
          const a = C.apply(res.doc);
          const m = meta(); m.lastSync = Date.now(); m.lastError = null;
          m.dirty = SY.canon(C.localDoc()) !== SY.canon(res.doc); put(m);
          say("ok", "Synced across devices");
          if (a.changed && env.onChange) env.onChange();
          if (m.dirty) C.schedule(1500);
        } else {
          const r = res || fail("error", "Sync failed.");
          const m = meta(); m.lastError = r.message; put(m);
          say(r.code === "offline" ? "offline" : r.code === "no-token" ? "no-token" : "error", r.message);
        }
      } catch (e) { say("error", "Sync failed: " + String(e && e.message || e).slice(0, 120)); }
      finally { busy = false; }
      return C.status;
    };
    C.label = function () {
      const m = meta(), st = C.status;
      if (st.state === "syncing") return "Syncing…";
      if (st.state === "ok" || (st.state === "idle" && m.lastSync && !m.dirty)) return "Synced across your devices" + (m.lastSync ? " · " + new Date(m.lastSync).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "");
      if (st.state === "idle") return m.dirty ? "Waiting to sync" : "Not synced yet";
      return (m.dirty ? "Saved here, waiting to sync. " : "") + (st.message || "");
    };
    C.start = function () {
      if (env.onOnline) env.onOnline(() => C.sync({ manual: true }));
      if (env.onVisible) env.onVisible(() => C.sync());
      C.sync({ manual: true });
    };
    return C;
  };

  if (typeof module !== "undefined" && module.exports) module.exports = SY;
  root.SlumpSync = SY;
})(typeof window !== "undefined" ? window : globalThis);
