/* Vendored unchanged from slump-desktop app/js/shrink.js @ 763a005 by tools/sync-desktop.sh. Edit the desktop copy, then re-sync. */
/* Bayesian shrinkage for small-sample hit rates (lesson 4).
   Adapted from the MIT-licensed WalrusQuant sports-modeling-course
   (lesson 04_bayesian_updating), https://github.com/WalrusQuant/sports-modeling-course.
   shrunk = (k * baseline + hits) / (k + n), k = 8. Toward the player's season
   rate when that sample is larger; otherwise toward 50%. Does not retune MLB/NHL models. */
(function () {
  const S = window.S;
  const PRIOR_K = 8;
  function hitsOf(w) {
    if (!w) return { h: null, n: 0 };
    const n = w.n || 0;
    const h = w.h != null ? w.h : (w.hits != null ? w.hits : null);
    return { h, n };
  }
  function shrink(hits, n, baseline, k) {
    if (!n || hits == null) return null;
    let b = baseline == null ? 0.5 : Number(baseline);
    if (!(b >= 0 && b <= 1)) b = 0.5;
    return ((k == null ? PRIOR_K : k) * b + hits) / ((k == null ? PRIOR_K : k) + n);
  }
  function baselineFor(window, season) {
    const a = hitsOf(window), s = hitsOf(season);
    if (s.n && a.n && s.n > a.n && season && season.rate != null) return { baseline: season.rate, name: "season" };
    return { baseline: 0.5, name: "50%" };
  }
  function enrich(window, season, k) {
    if (!window) return window;
    const { h, n } = hitsOf(window);
    window.raw = window.rate != null ? window.rate : (n && h != null ? h / n : null);
    if (!n || h == null) { window.shrunk = null; window.baseline = null; window.baseline_name = null; return window; }
    const b = baselineFor(window, season);
    const q = shrink(h, n, b.baseline, k);
    window.shrunk = q == null ? null : Math.round(q * 1e4) / 1e4;
    window.baseline = b.baseline;
    window.baseline_name = b.name;
    return window;
  }
  function enrichRates(rates) {
    if (!rates) return rates;
    const season = rates.SZN || rates.Season || rates.season || null;
    Object.keys(rates).forEach((k) => {
      if (k === "SZN" || k === "Season" || k === "season") return;
      if (k.startsWith("L") || k === "H2H" || k === "h2h") enrich(rates[k], season);
    });
    return rates;
  }
  function label(window, prefix) {
    if (!window) return "data unavailable";
    const { h, n } = hitsOf(window);
    if (!n || h == null) return "data unavailable";
    const raw = window.raw != null ? window.raw : (window.rate != null ? window.rate : h / n);
    if (window.shrunk == null) return `${h}/${n} (${Math.round(100 * raw)}%)`;
    return `${prefix || "Hit"} ${Math.round(100 * window.shrunk)}% shrunk · ${Math.round(100 * raw)}% raw (${h}/${n})`;
  }
  function sortVal(w) { return w && (w.shrunk != null ? w.shrunk : w.rate); }
  S.shrinkRates = { PRIOR_K, shrink, enrich, enrichRates, label, sortVal, hitsOf };
})();
