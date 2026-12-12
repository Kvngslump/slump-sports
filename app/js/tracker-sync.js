/* 1.8.5 Phone tracker sync: slips and edits are kept on this phone first (works offline), then merged with the
   shared tracker file on the private sportstool-app data branch, using the GitHub token this phone already holds
   for the board. The token stays in this phone's localStorage; it is never written to the repo or this public
   shell. Needs a fine-grained token with Contents: Read AND write on sportstool-app to save (read-only still
   lets the board load but slips will only sync once the token can write). */
"use strict";
(function () {
  if (!window.SlumpSync) return;
  const KEY = "slump.ledger";
  const read = () => { try { const x = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(x) ? x.filter((s) => s && typeof s === "object" && Array.isArray(s.legs)) : []; } catch { return []; } };
  const paint = () => { const el = document.getElementById("tk-sync"); if (el && window.TrackerSync) el.textContent = window.TrackerSync.label(); };
  const C = window.SlumpSync.makeClient({
    storage: localStorage,
    readSlips: read,
    writeSlips: (xs) => { try { localStorage.setItem(KEY, JSON.stringify(xs)); } catch { /* storage full */ } },
    run: (doc) => window.SlumpSync.syncOnce(window.Feed ? Feed.getToken() : "", doc, (u, i) => fetch(u, i), "phone"),
    setTimer: (f, ms) => setTimeout(f, ms), clearTimer: (t) => clearTimeout(t),
    onStatus: paint,
    onChange: () => { if (window.SlumpApp && window.SlumpApp.render) window.SlumpApp.render(); },
    readSettings: () => (window.PhoneUp ? window.PhoneUp.storedSettings() : null),
    writeSettings: (bank, notes) => { if (window.PhoneUp) window.PhoneUp.applySettings(bank, notes); },
    onOnline: (cb) => window.addEventListener("online", cb),
    onVisible: (cb) => document.addEventListener("visibilitychange", () => { if (!document.hidden) cb(); }),
  });
  window.TrackerSync = C;
  const begin = () => C.start();
  if (document.readyState === "complete") setTimeout(begin, 1500); else window.addEventListener("load", () => setTimeout(begin, 1500));
})();
