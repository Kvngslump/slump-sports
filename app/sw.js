/* Offline shell only. Never cache the private board feed or a token. */
"use strict";
const SHELL = "slump-app-shell-v21";
const ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./css/app.css",
  "./css/desktop.css",
  "./css/throwback.css",
  "./js/lib.js",
  "./js/feed.js",
  "./js/lab.js",
  "./js/views.js",
  "./js/tracker.js",
  "./js/desktop/ledger-sync-core.js",
  "./js/tracker-sync.js",
  "./js/gemini-client.js",
  "./js/ask.js",
  "./js/analysis.js",
  "./js/tools.js",
  "./js/desktop/core.js",
  "./js/desktop/shrink.js",
  "./js/desktop/research.js",
  "./js/desktop/scouting.js",
  "./js/desktop/boardtable.js",
  "./js/desktop/alts.js",
  "./js/bridge.js",
  "./js/shared/throwback.js",
  "./js/throwback-host.js",
  "./js/desktop/rewind-core.js",
  "./js/desktop/rewind.js",
  "./js/desktop/glossary.js",
  "./js/rewind-host.js",
  "./js/glossary-host.js",
  "./js/desktop/periods-core.js",
  "./js/desktop/boxgrade.js",
  "./js/desktop/liveslips-core.js",
  "./js/liveslips-host.js",
  "./js/phone-upgrades.js",
  "./js/app.js",
  "../icons/logo_192.png",
  "../icons/logo_180.png",
  "../icons/apple-touch-icon.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== SHELL).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  // Never intercept GitHub or other APIs — the token must not go through the SW cache.
  if (url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then((res) => {
      const copy = res.clone();
      caches.open(SHELL).then((c) => c.put(e.request, copy)).catch(() => {});
      return res;
    }).catch(() => caches.match(e.request).then((hit) => hit || caches.match("./index.html")))
  );
});
