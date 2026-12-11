/* Vendored unchanged from slump-desktop app/js/alts.js @ b1649d4 by tools/sync-desktop.sh. Edit the desktop copy, then re-sync. */
/* Alternate lines: real posted lines (other Underdog rows, Odds API books) plus a typed custom line.
 * A new line is re-graded on the same model curve the engine uses (engine/dist.py family_for/side_prob:
 * Normal for most stats, Poisson / NegBin for low counts) with the posted line's calibration gap kept,
 * like engine/board_refresh._recompute_prob. Break-even / EV / Kelly only come from a real posted price;
 * a custom line with no price shows '—' and skips EV. Nothing is invented. Model unproven. */
"use strict";
(function () {
  const { state, idx, num, guard } = S;
  state.altSel = state.altSel || {};

  // ---------------------------------------------------------------- engine/dist.py
  const NBA_LOW = new Set(["STL", "BLK", "3PM", "TO", "STOCKS"]);
  const NFL_LOW = new Set(["PASS_TDS", "INTS", "ANYTIME_TD", "TURNOVERS", "FUMBLES_LOST", "RUSH_TDS", "REC_TDS"]);
  const MLB_COUNT = new Set(["H", "1B", "2B", "3B", "HR", "R", "RBI", "BB", "HBP", "SB", "SO", "TB", "H+R+RBI", "K", "OUTS", "ER", "W", "QS", "PA", "AB", "BF"]);
  const MLB_NORMAL = new Set(["FANTASY", "IP", "PITCHES"]);
  function familyFor(sport, stat, mean, sd) {
    sport = String(sport || "").toUpperCase(); stat = String(stat || "");
    if (sport === "NBA") { if (!NBA_LOW.has(stat)) return "normal"; }
    else if (sport === "NFL") { if (!NFL_LOW.has(stat)) return "normal"; }
    else if (sport === "MLB") { return MLB_NORMAL.has(stat) || !MLB_COUNT.has(stat) ? "normal" : "poisson"; }
    else return "normal";
    if (num(mean) != null && mean > 0 && num(sd) != null && (sd * sd) / mean > 1.3) return "nbinom";
    return "poisson";
  }
  function erf(x) { // Abramowitz-Stegun 7.1.26 (|err| < 1.5e-7)
    const t = 1 / (1 + 0.3275911 * Math.abs(x));
    const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return x >= 0 ? y : -y;
  }
  function lgamma(z) { // Lanczos
    const g = 7, c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
      12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    if (z < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * z))) - lgamma(1 - z);
    z -= 1; let x = c[0];
    for (let i = 1; i < g + 2; i++) x += c[i] / (z + i);
    const t = z + g + 0.5;
    return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
  }
  function poissonLe(mean, k) {
    if (k < 0) return 0; if (mean <= 0) return 1;
    let p = Math.exp(-mean), c = p;
    for (let i = 1; i <= k; i++) { p = (p * mean) / i; c += p; if (c >= 1) return 1; }
    return Math.min(1, c);
  }
  function nbinomLe(mean, v, k) {
    if (v <= mean || mean <= 0) return poissonLe(mean, k);
    if (k < 0) return 0;
    const r = (mean * mean) / (v - mean), p = r / (r + mean);
    let c = 0;
    for (let i = 0; i <= k; i++) {
      c += Math.exp(lgamma(i + r) - lgamma(r) - lgamma(i + 1) + r * Math.log(p) + i * Math.log(1 - p));
      if (c >= 1) return 1;
    }
    return Math.min(1, c);
  }
  function pOver(fam, mean, line, sd) {
    if (num(mean) == null || num(line) == null) return null;
    if (fam === "normal") {
      if (num(sd) == null || sd <= 0) return null;
      return 0.5 * (1 + erf((mean - line) / sd / Math.SQRT2));
    }
    if (mean <= 0) return 0;
    const k = Math.floor(line);
    const le = fam === "nbinom" && num(sd) != null ? nbinomLe(mean, sd * sd, k) : poissonLe(mean, k);
    return Math.max(0, Math.min(1, 1 - le));
  }
  function sideProb(side, fam, mean, line, sd) {
    if (side === "over") return pOver(fam, mean, line, sd);
    if (fam !== "normal" && Number.isInteger(line)) {
      const p = pOver(fam, mean, line - 1, sd);
      return p == null ? null : Math.max(0, Math.min(1, 1 - p));
    }
    const p = pOver(fam, mean, line, sd);
    return p == null ? null : Math.max(0, Math.min(1, 1 - p));
  }
  // P(hit) at `line` for this prop's side, shifted by the same gap the posted line has between the model
  // curve and the graded chance (calibration/shrink). Returns null when there is no curve to use.
  function curveSide(p, side, line) {
    const base = p.sides && p.sides[side];
    if (!base || num(p.mean) == null || num(p.sd) == null || p.sd <= 0 || num(line) == null) return null;
    const fam = familyFor(p.sport, p.stat, p.mean, p.sd);
    const atPosted = sideProb(side, fam, p.mean, p.line, p.sd);
    const atLine = sideProb(side, fam, p.mean, line, p.sd);
    if (atPosted == null || atLine == null) return null;
    const g = num(base.prob), r = S.rawOf(base) ?? g;
    const raw = r == null ? atLine : Math.max(0, Math.min(1, atLine + (r - atPosted)));
    const prob = guard(g == null ? atLine : atLine + (g - atPosted));
    return { prob, prob_raw: raw, family: fam, model: atLine };
  }

  // ---------------------------------------------------------------- posted options
  const americanImplied = (a) => (num(a) == null || a === 0 ? null : a < 0 ? -a / (-a + 100) : 100 / (a + 100));
  function options(p) {
    const out = [{ key: `ud:${p.id}`, line: p.line, src: "Underdog", book: "Underdog", propId: p.id, posted: true }];
    for (const q of idx.byPlayer[`${p.sport}|${p.pk}`] || []) {
      if (q.id === p.id || q.stat !== p.stat || num(q.line) == null) continue;
      out.push({ key: `ud:${q.id}`, line: q.line, src: "Underdog", book: "Underdog", propId: q.id, alt: true });
    }
    for (const a of Array.isArray(p.alts) ? p.alts : []) {
      if (!a || num(a.line) == null) continue;
      out.push({ key: `bk:${a.book}:${a.line}`, line: a.line, src: "Odds API", book: String(a.book || "Book"),
        over: num(a.over), under: num(a.under), alt: !!a.alt, captured: a.captured });
    }
    return out.sort((x, y) => x.line - y.line || (x.src === "Underdog" ? -1 : 1));
  }
  // The best real posted option at exactly this line for this side (Underdog row first, then the best book price).
  function postedAt(p, side, line) {
    const opts = options(p).filter((o) => Math.abs(o.line - line) < 1e-9);
    const ud = opts.find((o) => o.propId && idx.props[o.propId] && idx.props[o.propId].sides[side]);
    if (ud) return ud;
    const books = opts.filter((o) => num(o[side]) != null).sort((a, b) => americanImplied(a[side]) - americanImplied(b[side]));
    return books[0] || null;
  }

  // A price the user types for a custom line: "1.8x" / "1.8" (payout multiplier) or American "-115" / "+120".
  // Returns {american, label} or null when it isn't a valid price.
  function parseUserPrice(text) {
    const t = String(text == null ? "" : text).trim().toLowerCase().replace(/\s+/g, "").replace(/^\((.*)\)$/, "$1").replace(/^@/, "");
    if (!t) return null;
    let m = t.match(/^(\d+(?:\.\d+)?)x$/) || (/^\d+(\.\d+)?$/.test(t) && Number(t) < 100 ? [t, t] : null);
    if (m) {
      const dec = Number(m[1]);
      if (!(dec > 1.01 && dec <= 100)) return null;
      const american = dec >= 2 ? Math.round((dec - 1) * 100) : Math.round(-100 / (dec - 1));
      return { american, label: `${dec}x` };
    }
    m = t.match(/^([+-]?)(\d{3,5})$/);
    if (!m) return null;
    const american = Number(m[1] + m[2]);
    if (Math.abs(american) < 100) return null;
    return { american, label: `${american > 0 ? "+" : ""}${american}` };
  }

  // The side as shown for the chosen line: {line, s, opt, custom, note}. s has the same fields as a feed side.
  function lineView(p, side, sel) {
    sel = sel === undefined ? state.altSel[p.id] : sel;
    const base = p.sides[side];
    if (!sel || num(sel.line) == null || (Math.abs(sel.line - p.line) < 1e-9 && (!sel.key || sel.key === `ud:${p.id}`)))
      return { line: p.line, s: base, opt: options(p)[0] && { key: `ud:${p.id}`, src: "Underdog", book: "Underdog", posted: true }, posted: true };
    const line = sel.line;
    let opt = sel.key ? options(p).find((o) => o.key === sel.key && Math.abs(o.line - line) < 1e-9) : null;
    if (!opt || (opt.propId && !(idx.props[opt.propId] && idx.props[opt.propId].sides[side])) || (!opt.propId && num(opt[side]) == null)) opt = postedAt(p, side, line);
    if (opt && opt.propId) { // another real Underdog row: its own graded side
      const q = idx.props[opt.propId];
      return { line: q.line, s: q.sides[side], opt, posted: true, otherProp: q };
    }
    const c = curveSide(p, side, line);
    if (!c) return { line, s: null, opt, custom: !opt, note: "No model curve (mean/sd) for this prop, so a new line can't be re-graded." };
    const user = !opt && sel.userPrice && num(sel.userPrice.american) != null ? sel.userPrice : null;
    const price = opt ? opt[side] : user ? user.american : null;
    const be = americanImplied(price);
    const ev = be ? c.prob / be - 1 : null;
    const games = p.info && num(p.info.games);
    const score = window.MCSim ? MCSim.cardScore({ prob: c.prob, price: price ?? null, EV: ev }, games) : null;
    const s = { prob: c.prob, prob_raw: c.prob_raw, breakeven: be, implied: be, ev, score, mult: null, price: price ?? null,
      price_label: opt ? `${opt.book} ${price > 0 ? "+" : ""}${price}` : user ? `${user.label} (your price)` : null, why: base && base.why, badges: null, alt: true, family: c.family,
      user_price: !!user };
    return { line, s, opt, custom: !opt, userPrice: user, note: opt ? `${opt.book} ${opt.alt ? "alt " : ""}line ${line} (The Odds API, real price).`
      : user ? `Custom line with your price ${user.label}: break-even, EV and Kelly use this user-entered price (not a posted one).`
      : "Custom line: no posted price, so break-even, EV and Kelly are skipped. Type the price your app shows to compute them." };
  }

  function setLine(p, line, key) {
    if (num(line) == null) { delete state.altSel[p.id]; return; }
    line = Math.round(line * 2) / 2;
    if (line < 0) line = 0;
    const prev = state.altSel[p.id];
    if (Math.abs(line - p.line) < 1e-9 && (!key || key === `ud:${p.id}`)) delete state.altSel[p.id];
    else state.altSel[p.id] = { line, key: key || null, userPrice: prev && !key ? prev.userPrice || null : null };
  }

  function altCount(p) { return options(p).filter((o) => !o.posted).length; }

  // A leg's prop+side as it was added (line, book, price). Returns {p (with the leg's line), s} or null.
  function legView(l) {
    const p = idx.props[l.propId];
    if (!p) return null;
    if (num(l.line) == null || (Math.abs(l.line - p.line) < 1e-9 && (!l.key || l.key === `ud:${p.id}`))) return { p, s: p.sides[l.side] };
    const v = lineView(p, l.side, { line: l.line, key: l.key, userPrice: l.userPrice || null });
    if (!v.s) return null;
    const shown = Object.create(v.otherProp || p);
    shown.line = v.line;
    return { p: shown, s: v.s, opt: v.opt, custom: v.custom };
  }

  // Line picker: posted lines (Underdog + books) and a 0.5-step stepper / typed line.
  function picker(p, side, opts = {}) {
    const v = lineView(p, side);
    const list = options(p);
    const sel = state.altSel[p.id];
    const cur = v.opt && v.opt.key ? v.opt.key : sel && sel.key;
    const label = (o) => {
      const pr = o.propId ? (() => { const s = idx.props[o.propId].sides[side]; return s ? (num(s.mult) != null && Math.abs(s.mult - 1) > 1e-6 ? `${s.mult.toFixed(2)}x` : num(s.price) != null ? `${s.price > 0 ? "+" : ""}${Math.round(s.price)}` : "") : "no " + S.sideLabel(side); })()
        : num(o[side]) != null ? `${o[side] > 0 ? "+" : ""}${o[side]}` : "no " + S.sideLabel(side);
      return `${o.line} · ${o.book}${o.alt ? " alt" : ""}${o.posted ? " (posted)" : ""} · ${pr}`;
    };
    const selOpts = list.map((o) => `<option value="${S.esc(o.key)}|${o.line}" ${cur === o.key && Math.abs(o.line - v.line) < 1e-9 ? "selected" : ""}>${S.esc(label(o))}</option>`).join("");
    const customSel = v.custom ? `<option value="" selected>${S.esc(`${v.line} · custom${v.userPrice ? ` · your price ${v.userPrice.label}` : " (no price)"}`)}</option>` : "";
    const priceIn = v.custom && !opts.compact ? `<input class="alt-price" data-alt-price="${S.esc(p.id)}" type="text" inputmode="decimal" placeholder="Price: 1.8x or -115" value="${S.esc(v.userPrice ? v.userPrice.label : "")}" aria-label="Your price for this custom line" title="Type the price your app shows (multiplier like 1.8x, or American odds like -115 / +120). Empty = no EV." />` : "";
    return `<div class="alt-picker ${opts.compact ? "compact" : ""}" data-alt-prop="${S.esc(p.id)}">
      <span class="alt-label">Line</span>
      <button class="alt-step" data-alt-step="-0.5" title="Down 0.5">−</button>
      <input class="alt-input" data-alt-input="${S.esc(p.id)}" type="number" step="0.5" min="0" value="${S.esc(v.line)}" aria-label="Custom line" />
      <button class="alt-step" data-alt-step="0.5" title="Up 0.5">+</button>
      ${opts.compact ? "" : `<select class="alt-select" data-alt-select="${S.esc(p.id)}" title="Posted lines">${customSel}${selOpts}</select>`}${priceIn}
      ${sel ? `<button class="alt-reset" data-alt-reset="${S.esc(p.id)}" title="Back to the posted Underdog line">Posted ${S.esc(p.line)}</button>` : ""}
    </div>${opts.compact ? "" : `<div class="alt-note">${S.esc(v.note || (v.otherProp ? "Another posted Underdog line, graded on its own." : `Posted Underdog line. ${altCount(p) ? `${altCount(p)} other posted line(s) in the list.` : "No other posted lines for this prop in the feed."}`))}</div>`}`;
  }

  // Controls. Capture phase so a stepper inside a stat chip doesn't also open the chip.
  function propFor(el) {
    const host = el.closest("[data-alt-prop]");
    const id = el.dataset.altStepProp || el.dataset.altInput || el.dataset.altPrice || el.dataset.altSelect || el.dataset.altReset || (host && host.dataset.altProp);
    return id ? idx.props[id] : null;
  }
  function sideFor(el, p) {
    if (el.dataset.altSide && p.sides[el.dataset.altSide]) return el.dataset.altSide;
    if (state.screen === "player" && state.propId === p.id && p.sides[state.side]) return state.side;
    return S.bestSide(p);
  }
  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-alt-step], [data-alt-reset]");
    if (!el) return;
    e.preventDefault(); e.stopPropagation();
    const p = propFor(el);
    if (!p) return;
    if (el.matches("[data-alt-reset]")) setLine(p, null);
    else setLine(p, lineView(p, sideFor(el, p)).line + Number(el.dataset.altStep));
    S.render();
  }, true);
  document.addEventListener("change", (e) => {
    const el = e.target;
    if (!el.matches || !el.matches("[data-alt-input], [data-alt-select], [data-alt-price]")) return;
    const p = propFor(el);
    if (!p) return;
    if (el.matches("[data-alt-price]")) {
      const sel = state.altSel[p.id];
      if (!sel) return;
      if (String(el.value).trim() === "") { sel.userPrice = null; S.render(); return; }
      const up = parseUserPrice(el.value);
      if (!up) { S.toast("Type a price like 1.8x, -115 or +120."); el.value = sel.userPrice ? sel.userPrice.label : ""; return; }
      sel.userPrice = up;
      S.render();
      return;
    }
    if (el.matches("[data-alt-select]")) {
      const [key, line] = String(el.value).split("|");
      if (key) setLine(p, Number(line), key);
    } else {
      const v = Number(el.value);
      if (el.value === "" || !isFinite(v)) { S.toast("Type a line like 24.5."); return; }
      setLine(p, v);
    }
    S.render();
  }, true);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.matches && e.target.matches("[data-alt-input], [data-alt-price]")) e.target.blur();
  }, true);

  Object.assign(S, { altFamilyFor: familyFor, altSideProb: sideProb, altCurveSide: curveSide, altOptions: options, lineView, setAltLine: setLine, altCount, legView, altPicker: picker, americanImplied, parseUserPrice });
})();
