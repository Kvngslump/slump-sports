/* Phone upgrades: bankroll & stop-loss, payout math, promo/straight EV, pre-tip flags,
   Onyx vs Chalkboard gaps, NFL matchup bits, and compact "Copy for Grok Bot" snippets.
   Numbers come from the feed or what the user typed. Missing data is omitted or shown as
   "—" / "data unavailable". Model chances stay guarded at 5–85% and labeled unproven. */
"use strict";
(function (root) {
  const L = () => root.Lib;
  const r2 = (v) => Math.round(v * 100) / 100;
  const KEY = "slump.bankroll";
  const DEFAULTS = { bankroll: 75, unitPct: 2, maxPct: 5, stopPct: 10, kellyFrac: 0.25, log: [] };

  function num(v) { const n = L().num(v); return n != null ? n : (typeof v === "string" && v.trim() !== "" && isFinite(+v) ? +v : null); }

  // American odds ("-110", "+150") or a multiplier ("3", "3x", "5x"). Several odds multiply (a parlay).
  // A bare number is always a multiplier. Returns { mult, how } — how is "odds" | "multiplier" | null.
  function parsePays(text) {
    const t = String(text == null ? "" : text).trim().toLowerCase().replace(/×/g, "x");
    if (!t) return { mult: null, how: null };
    const toks = t.split(/[\s,;/]+/).filter(Boolean);
    if (toks.length && toks.every((x) => /^[+-]\d+(?:\.\d+)?$/.test(x))) {
      let m = 1;
      for (const x of toks) {
        const v = +x;
        if (v >= 100) m *= 1 + v / 100;
        else if (v <= -100) m *= 1 + 100 / Math.abs(v);
        else return { mult: null, how: null };
      }
      return { mult: Math.round(m * 10000) / 10000, how: "odds" };
    }
    const mt = /^@?\s*(\d+(?:\.\d+)?)\s*x?$/.exec(t);
    if (mt && +mt[1] > 0) return { mult: +mt[1], how: "multiplier" };
    return { mult: null, how: null };
  }

  // Potential payout from stake + odds/multiplier. `edited` (a dollar amount) wins when the user typed over it.
  function payoutPreview(stake, text, edited) {
    const st = num(stake);
    const stakeOk = st != null && st > 0 ? st : null;
    const p = parsePays(text);
    const edit = num(edited);
    if (edit != null && edit >= 0 && String(edited).trim() !== "" && stakeOk) {
      const mult = Math.round((edit / stakeOk) * 10000) / 10000;
      return { mult, payout: r2(edit), how: "edited", estimated: false,
        note: "using the payout you typed" + (p.mult != null ? ` (odds would have been $${r2(stakeOk * p.mult).toFixed(2)})` : "") };
    }
    if (p.mult == null || !stakeOk) {
      return { mult: p.mult, payout: null, how: p.how, estimated: false,
        note: String(text || "").trim() ? "couldn't read that; type 3x, 5x, -110 or +150" : "type a stake and American odds or a multiplier" };
    }
    return { mult: p.mult, payout: r2(stakeOk * p.mult), how: p.how, estimated: false,
      note: p.how === "odds" ? "from the odds you typed" : "from the multiplier you typed" };
  }

  function payoutLine(preview, stake) {
    if (!preview || preview.payout == null) return "Potential payout: — (" + ((preview && preview.note) || "type odds or a multiplier") + ")";
    const st = num(stake);
    return "Potential payout: $" + preview.payout.toFixed(2) + (st ? " ($" + st.toFixed(2) + " × " + preview.mult + "x · " + preview.note + ")" : "");
  }

  // ---- bankroll (defaults: $75, 2% unit, 5% max per slip, 10% daily stop). Not written until the user edits,
  // so a fresh phone does not overwrite bankroll rules already synced from the desktop.
  function storedRaw() {
    try { const x = JSON.parse(localStorage.getItem(KEY) || "null"); return x && typeof x === "object" ? x : null; } catch { return null; }
  }
  function effective() {
    const s = storedRaw();
    const b = Object.assign({}, DEFAULTS, (s && s.bank) || {});
    if (!Array.isArray(b.log)) b.log = [];
    return b;
  }
  function storedSettings() {
    const s = storedRaw();
    if (!s || !s.bank || s.bank.bankroll == null) return null;
    return { bank: Object.assign({}, s.bank), notes: s.notes && typeof s.notes === "object" ? s.notes : {} };
  }
  function writeLocal(bank, notes, touch) {
    const prev = storedRaw() || {};
    const body = { bank: Object.assign({}, DEFAULTS, bank || {}), notes: notes || prev.notes || {} };
    if (!Array.isArray(body.bank.log)) body.bank.log = [];
    try { localStorage.setItem(KEY, JSON.stringify(body)); } catch { /* storage full */ }
    if (touch && root.TrackerSync && root.TrackerSync.touchSettings) root.TrackerSync.touchSettings();
  }
  function saveBank(partial) {
    const cur = effective();
    const notes = (storedRaw() && storedRaw().notes) || {};
    writeLocal(Object.assign({}, cur, partial || {}), notes, true);
  }
  function applySettings(bank, notes) {
    writeLocal(bank, notes || {}, false);
  }

  function settledNet(slip, settle) {
    if (!slip || typeof settle !== "function") return null;
    const st = settle(slip);
    if (!st || st.status !== "settled" || st.net == null || !isFinite(+st.net)) return null;
    return +st.net;
  }
  function ledgerNets(slips, settle) {
    const out = [];
    for (const s of slips || []) {
      const net = settledNet(s, settle);
      if (net == null) continue;
      out.push({ d: s.date, net, id: s.id || "" });
    }
    return out;
  }
  function manualNets(bank) { return (bank.log || []).filter((x) => x && x.d && isFinite(+x.net)).map((x) => ({ d: x.d, net: +x.net, id: x.note || "" })); }
  function sumOn(rows, pred) { return r2(rows.filter(pred).reduce((a, x) => a + x.net, 0)); }
  function allRows(bank, slips, settle) { return manualNets(bank).concat(ledgerNets(slips, settle)); }
  function netFor(bank, slips, day, settle) { return sumOn(allRows(bank, slips, settle), (x) => x.d === day); }
  function weekNet(bank, slips, now, settle) {
    const cut = L().etDateKey(new Date(now.getTime() - 6 * 864e5));
    return sumOn(allRows(bank, slips, settle), (x) => x.d >= cut);
  }
  function current(bank, slips, settle) {
    if (bank.bankroll == null) return null;
    return r2(bank.bankroll + sumOn(allRows(bank, slips, settle), () => true));
  }
  function stopState(bank, todayNet) {
    const b = num(bank.bankroll);
    if (b == null) return null;
    const unit = r2(b * (num(bank.unitPct) || 0) / 100);
    const maxSlip = r2(b * (num(bank.maxPct) || 0) / 100);
    const pct = num(bank.stopPct);
    if (pct == null) return { limit: null, net: r2(todayNet), remaining: null, hit: false, unit, maxSlip };
    const limit = r2(-b * pct / 100);
    const net = r2(todayNet);
    const remaining = r2(net - limit);
    return { limit, net, remaining, hit: net <= limit + 1e-9, unit, maxSlip };
  }
  function snapshot(slips, settle, now) {
    const bank = effective();
    const day = L().etDateKey(now || new Date());
    const today = netFor(bank, slips, day, settle);
    const stop = stopState(bank, today);
    return { bank, day, today, week: weekNet(bank, slips, now || new Date(), settle), now: current(bank, slips, settle), stop,
      recent: allRows(bank, slips, settle).sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0)).slice(0, 8) };
  }
  function liveSnapshot() {
    const slips = root.Tracker && root.Tracker.load ? root.Tracker.load() : [];
    const settle = root.Tracker && root.Tracker.settle ? root.Tracker.settle : (() => null);
    return snapshot(slips, settle, new Date());
  }

  // ---- EV / promo. Each leg chance is guarded 5–85% before it is used. Always unproven.
  function legChance(leg) {
    const raw = num(leg && (leg.prob != null ? leg.prob : leg.s && leg.s.prob));
    const guarded = L().guard(raw);
    const outside = raw != null && (raw < L().GUARD_LO - 1e-12 || raw > L().GUARD_HI + 1e-12);
    return { raw, guarded, outside };
  }
  function combinedChance(legs) {
    const rows = (legs || []).map(legChance);
    if (!rows.length || rows.some((r) => r.guarded == null)) return { raw: null, guarded: null, outside: rows.some((r) => r.outside), legs: rows };
    const prod = rows.reduce((a, r) => a * r.guarded, 1);
    return { raw: rows.reduce((a, r) => a * (r.raw == null ? r.guarded : r.raw), 1), guarded: prod, outside: rows.some((r) => r.outside), legs: rows };
  }
  function edgeReport(chance, mult) {
    const g = chance && chance.guarded != null ? chance.guarded : L().guard(chance);
    const m = num(mult);
    const be = m != null && m > 0 ? 1 / m : null;
    if (g == null || be == null) return { breakeven: be, chance: g, ev: null, edge: null, unproven: true, outside: !!(chance && chance.outside) };
    const ev = g * m - 1;
    return { breakeven: be, chance: g, ev, edge: g - be, unproven: true, outside: !!(chance && chance.outside) };
  }
  function legSport(leg) {
    if (!leg) return "";
    if (leg.p && leg.p.sport) return leg.p.sport;
    if (leg.g && leg.g.sport) return leg.g.sport;
    return leg.sport || "";
  }
  function promoChoice(mode, legs, customText) {
    if (mode === "cb5") {
      const nba = (legs || []).length > 0 && (legs || []).every((l) => legSport(l) === "NBA");
      return nba
        ? { apply: true, mult: 5, note: "Chalkboard 5× promo · NBA-only entry" }
        : { apply: false, mult: null, note: "Chalkboard 5× is NBA-only. This slip has a non-NBA leg, so the boost does not apply." };
    }
    if (mode === "custom") {
      const p = parsePays(customText);
      return p.mult != null
        ? { apply: true, mult: p.mult, note: "Custom boost " + p.mult + "×" }
        : { apply: false, mult: null, note: "Type a boost multiplier (3x, 5x) or American odds." };
    }
    return { apply: false, mult: null, note: "" };
  }
  // Typed payout wins. Otherwise the promo multiplier, otherwise the book table.
  function effectiveMult(typedText, mode, legs, customText, tableMult) {
    const typed = parsePays(typedText);
    if (typed.mult != null) return { mult: typed.mult, source: typed.how, note: typed.how === "odds" ? "from the odds you typed" : "from the multiplier you typed" };
    const promo = promoChoice(mode, legs, customText);
    if (promo.apply && promo.mult != null) return { mult: promo.mult, source: "promo", note: promo.note };
    if (num(tableMult) != null) return { mult: tableMult, source: "table", note: "estimated from the payout table" };
    return { mult: null, source: null, note: promo.note || "" };
  }

  // ---- pre-tip flags and Onyx vs Chalkboard gaps. Empty when the feed has neither.
  function gameOf(feed, sport, game) {
    return (feed.games || []).find((g) => g.sport === sport && (g.game === game || g.id === game || g.id === sport + "|" + game)) || null;
  }
  function propById(feed, id) { return (feed.props || []).find((p) => p.id === id) || null; }
  function isPreTip(feed, row) {
    if (row && (row.pre_tip === true || row.pretip === true)) return true;
    if (row && (row.pre_tip === false || row.pretip === false)) return false;
    let g = null;
    if (row.game) g = gameOf(feed, row.sport, row.game);
    if (!g && row.id) {
      const p = propById(feed, row.id);
      if (p) g = gameOf(feed, p.sport, p.game);
    }
    const st = g && g.espn && g.espn.state;
    return st !== "in" && st !== "post";
  }
  function flagList(row) {
    const flags = Array.isArray(row.flags) ? row.flags.slice() : [];
    if (row.fast && !flags.includes("fast")) flags.push("fast");
    if (num(row.open) != null && num(row.now) != null && Math.abs(row.now - row.open) >= 1 && !flags.includes("steep")) flags.push("steep");
    return flags;
  }
  function preTipFlags(feed, sport) {
    if (!feed || typeof feed !== "object") return [];
    const explicit = feed.pre_tip || feed.pre_tip_flags || feed.line_flags;
    if (Array.isArray(explicit)) {
      return explicit.filter((r) => r && (!sport || !r.sport || r.sport === sport)).slice(0, 4);
    }
    const rows = [];
    const ranked = feed.line_moves && Array.isArray(feed.line_moves.rows) ? feed.line_moves.rows : null;
    if (ranked) {
      for (const r of ranked) {
        if (!r || (sport && r.sport !== sport)) continue;
        if (!isPreTip(feed, r)) continue;
        const flags = flagList(r);
        const moved = num(r.open) != null && num(r.now) != null && Math.abs(r.now - r.open) >= 0.5;
        if (!flags.length && !moved) continue;
        rows.push(r);
      }
    } else if (Array.isArray(feed.props)) {
      for (const p of feed.props) {
        if (!p || !p.move || (sport && p.sport !== sport)) continue;
        if (!isPreTip(feed, { sport: p.sport, game: p.game, id: p.id })) continue;
        const m = p.move;
        if (num(m.open) == null || num(m.now) == null) continue;
        const flags = flagList(m);
        if (!flags.length && Math.abs(m.now - m.open) < 0.5) continue;
        rows.push({ player: p.player, stat: p.stat, sport: p.sport, side: null, line: p.line, open: m.open, now: m.now, flags, id: p.id, game: p.game });
      }
    }
    rows.sort((a, b) => Math.abs((num(b.now) || 0) - (num(b.open) || 0)) - Math.abs((num(a.now) || 0) - (num(a.open) || 0)));
    return rows.slice(0, 4);
  }
  function normGap(r) {
    if (!r) return null;
    const onyx = num(r.onyx != null ? r.onyx : r.onyx_line != null ? r.onyx_line : r.onyxLine);
    const cb = num(r.chalkboard != null ? r.chalkboard : r.cb != null ? r.cb : r.chalkboard_line != null ? r.chalkboard_line : r.cb_line);
    if (onyx == null || cb == null) return null;
    const gap = num(r.gap) != null ? r.gap : r2(onyx - cb);
    return { player: r.player || r.name || "—", stat: r.stat || "", sport: r.sport || "", onyx, chalkboard: cb, gap };
  }
  function bookLine(alts, re, prop) {
    for (const a of alts || []) {
      if (a && re.test(String(a.book || "")) && num(a.line) != null) return a.line;
    }
    if (prop && re.test(String(prop.line_source || "")) && num(prop.line) != null) return prop.line;
    return null;
  }
  function bookGaps(feed, sport) {
    if (!feed || typeof feed !== "object") return [];
    const explicit = feed.book_gaps || feed.onyx_chalkboard || feed.bookGaps;
    let rows = [];
    if (Array.isArray(explicit)) rows = explicit.map(normGap).filter(Boolean);
    else if (Array.isArray(feed.props)) {
      for (const p of feed.props) {
        if (!p || (sport && p.sport !== sport)) continue;
        const onyx = bookLine(p.alts, /onyx/i, p);
        const cb = bookLine(p.alts, /chalk/i, p);
        const g = normGap({ player: p.player, stat: p.stat, sport: p.sport, onyx, chalkboard: cb });
        if (g) rows.push(g);
      }
    } else return [];
    return rows.filter((g) => !sport || !g.sport || g.sport === sport).filter((g) => Math.abs(g.gap) >= 0.5)
      .sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap)).slice(0, 3);
  }

  const FLAG_TXT = { steep: "steep", fast: "fast", across_books: "books disagree", pre_tip: "pre-tip" };
  function boardBanner(feed, sport) {
    const flags = preTipFlags(feed, sport);
    const gaps = bookGaps(feed, sport);
    if (!flags.length && !gaps.length) return "";
    const Lib = L();
    const flagHtml = flags.map((r) => {
      const d = num(r.now) != null && num(r.open) != null ? r.now - r.open : null;
      const bits = [r.player, r.side ? Lib.sideLabel(r.side) : "", Lib.fmt(r.line), Lib.statShort(r.stat)].filter(Boolean).join(" ");
      const mv = num(r.open) == null ? "" : `${Lib.fmt(r.open)} → ${Lib.fmt(r.now)}${d == null ? "" : ` (${d > 0 ? "+" : ""}${Lib.fmt(d)})`}`;
      const fl = (Array.isArray(r.flags) ? r.flags : flagList(r)).map((f) => FLAG_TXT[f] || f).join(", ");
      return `<div class="flag-line"><b>${Lib.esc(bits)}</b> <span>${Lib.esc(mv)}</span>${fl ? ` <span class="pill">${Lib.esc(fl)}</span>` : ""}</div>`;
    }).join("");
    const gapHtml = gaps.map((g) => `<div class="flag-line gap"><b>${Lib.esc(g.player)} ${Lib.esc(Lib.statShort(g.stat))}</b> Onyx <b>${Lib.esc(Lib.fmt(g.onyx))}</b> · Chalkboard <b>${Lib.esc(Lib.fmt(g.chalkboard))}</b> · gap <b class="${Math.abs(g.gap) >= 1 ? "bad" : ""}">${g.gap > 0 ? "+" : ""}${Lib.esc(Lib.fmt(g.gap))}</b></div>`).join("");
    return `<section class="board-flags" aria-label="Pre-tip line moves and book gaps">
      ${flags.length ? `<div class="flag-block"><div class="flag-h">Pre-tip line moves</div>${flagHtml}</div>` : ""}
      ${gaps.length ? `<div class="flag-block"><div class="flag-h">Onyx vs Chalkboard</div>${gapHtml}</div>` : ""}
    </section>`;
  }

  // ---- NFL matchup (pass rate, targets, DvP). Omitted pieces say data unavailable. NBA scouting is unchanged.
  function nflLookup(feed, p) {
    if (!p || p.sport !== "NFL") return null;
    const block = feed && feed.nfl;
    if (!block || !block.teams) return { missing: true, note: (block && block.note) || "" };
    const Lib = L();
    const teams = block.teams;
    const key = Lib.teamKey(p.team, teams);
    const row = teams[key] || teams[p.team] || null;
    const want = Lib.styleNorm(p.player);
    const tgt = row && Array.isArray(row.targets) ? row.targets.find((t) => Lib.styleNorm(t.name) === want) || null : null;
    let dvp = null;
    const pl = feed.players && feed.players[Lib.playerKeyOf(p)];
    if (root.Res && root.Res.dvpRank) {
      try { dvp = root.Res.dvpRank(feed, "NFL", (pl && pl.pos) || (tgt && tgt.pos) || "", p.opp, p.stat); } catch { dvp = null; }
    }
    return { missing: false, row, tgt, dvp, note: block.note || "", redzone: block.redzone, asof: block.asof || "" };
  }
  function nflCardLine(feed, p) {
    const x = nflLookup(feed, p);
    if (!x || x.missing || !x.tgt) return "";
    const Lib = L();
    const share = num(x.tgt.tgt_share);
    return `<div class="card-scout">Target share <b>${share == null ? "—" : Lib.esc((share * 100).toFixed(0) + "%")}</b>${x.row && num(x.row.pass_rate) != null ? ` · pass rate <b>${Lib.esc((x.row.pass_rate * 100).toFixed(0) + "%")}</b>` : ""}</div>`;
  }
  function nflPanel(feed, p) {
    if (!p || p.sport !== "NFL") return "";
    const Lib = L();
    const x = nflLookup(feed, p);
    if (!x || x.missing) {
      return `<section class="settings-card nfl-match"><h3>Matchup · NFL</h3><p>Team pass rate and target share: data unavailable in this feed.</p></section>`;
    }
    const pct = (v) => (num(v) == null ? "—" : (v * 100).toFixed(1) + "%");
    const row = x.row || {};
    const tgt = x.tgt;
    return `<section class="settings-card nfl-match"><h3>Matchup · NFL</h3>
      <div class="kv">
        <div><span>Pass rate</span><b>${Lib.esc(pct(row.pass_rate))}</b><small>${row.pass_att_pg != null ? Lib.esc(Lib.fmt(row.pass_att_pg)) + " pass att/g" : "data unavailable"}</small></div>
        <div><span>Rush att/g</span><b>${row.rush_att_pg != null ? Lib.esc(Lib.fmt(row.rush_att_pg)) : "—"}</b></div>
        <div><span>Opp DvP</span><b>${x.dvp ? "#" + Lib.esc(x.dvp.rank) + " of " + Lib.esc(x.dvp.n) : "—"}</b><small>${x.dvp ? Lib.esc(Lib.fmt(x.dvp.value)) + " allowed" : "data unavailable"}</small></div>
        <div><span>Target share</span><b>${tgt ? Lib.esc(pct(tgt.tgt_share)) : "—"}</b><small>${tgt && num(tgt.l5_tgt_share) != null ? "L5 " + Lib.esc(pct(tgt.l5_tgt_share)) : (tgt ? "" : "not in the target list")}</small></div>
        <div><span>Targets/g</span><b>${tgt && tgt.targets != null ? Lib.esc(Lib.fmt(tgt.targets)) : "—"}</b></div>
        <div><span>WOPR · aDOT</span><b>${tgt && tgt.wopr != null ? Lib.esc(Lib.fmt(tgt.wopr, 2)) : "—"}</b><small>${tgt && tgt.adot != null ? "aDOT " + Lib.esc(Lib.fmt(tgt.adot)) : "data unavailable"}</small></div>
      </div>
      <p class="note" style="margin:8px 0 0">Red-zone targets: ${x.redzone ? "in the feed" : "data unavailable"}. ${x.asof ? "As of " + Lib.esc(x.asof) + ". " : ""}${Lib.esc(x.note || "")} Unproven. Analysis only.</p>
    </section>`;
  }

  // ---- Copy for Grok Bot. Compact, no tokens.
  function clip(s) { return L().redact(String(s || "")).replace(/\s+\n/g, "\n").trim(); }
  function propSnippet(feed, prop, side) {
    const Lib = L();
    if (!prop) return "";
    const s = side && prop.sides && prop.sides[side];
    const g = s ? Lib.guard(s.prob) : null;
    const raw = s && Lib.num(s.prob);
    const outside = raw != null && (raw < Lib.GUARD_LO || raw > Lib.GUARD_HI);
    const lines = [
      "Slump Sports · prop · unproven · analysis only",
      `${prop.player} ${Lib.sideLabel(side)} ${Lib.fmt(prop.line)} ${Lib.statShort(prop.stat)} · ${prop.sport || ""} ${prop.game || ""}`.trim(),
      Lib.num(prop.mean) != null ? `Projection ${Lib.fmt(prop.mean)} (unproven)` : "No projection",
      g == null ? "Hit chance —" : `Hit ${Lib.pct(g, 0)} guarded 5–85%${outside ? " (raw was outside the guard)" : ""} · unproven${s && s.score != null ? " · score " + s.score : ""}`,
    ];
    return clip(lines.join("\n"));
  }
  function gameSnippet(feed, g) {
    const Lib = L();
    if (!g) return "";
    const o = g.odds || {};
    const bottom = g.script && g.script.bottom;
    const lines = [
      "Slump Sports · game · unproven · analysis only",
      `${g.away || "?"} @ ${g.home || "?"} · ${g.sport || ""}${g.start ? " · " + (Lib.etTime(g.start) || "") : ""}`,
      `Spread ${Lib.fmt(o.spread_home)} · total ${Lib.fmt(o.total)} · ML ${Lib.signedNum ? Lib.signedNum(o.ml_away) : (o.ml_away ?? "—")} / ${Lib.signedNum ? Lib.signedNum(o.ml_home) : (o.ml_home ?? "—")}`,
      bottom ? `Game model: ${bottom.label} · ${Lib.pct(Lib.guard(bottom.prob), 0)} guarded · unproven` : "Game model: data unavailable",
    ];
    return clip(lines.join("\n"));
  }
  function slipSnippet(state, legs, mult, stake) {
    const Lib = L();
    const rows = (legs || []).map((l) => "- " + (l.text || l.player || "leg") + (l.prob != null ? ` · ${Lib.pct(Lib.guard(l.prob), 0)} guarded` : ""));
    const ch = combinedChance(legs);
    const ev = edgeReport(ch, mult);
    const lines = [
      "Slump Sports · slip · unproven · analysis only",
      `${state.book || "Slip"} · ${rows.length} leg(s) · stake $${num(stake) != null ? (+stake).toFixed(2) : "—"} · multiplier ${mult == null ? "—" : mult + "x"}`,
      ...rows,
      ev.breakeven == null ? "Break-even —" : `Break-even ${Lib.pct(ev.breakeven, 1)} · all-hit ${ch.guarded == null ? "—" : Lib.pct(ch.guarded, 1)} (product of guarded chances) · EV ${ev.ev == null ? "—" : (ev.ev >= 0 ? "+" : "") + (ev.ev * 100).toFixed(1) + "%"} · unproven`,
    ];
    return clip(lines.join("\n"));
  }
  function askSnippet(ui) {
    const a = ui && ui.answer;
    const lines = ["Slump Sports · Ask · unproven · analysis only", "Q: " + ((ui && ui.question) || "(none)")];
    if (a) {
      lines.push(a.title || "Analysis");
      (a.text || []).slice(0, 8).forEach((t) => lines.push(t));
      (a.rows || []).slice(0, 8).forEach((t) => lines.push("- " + t));
    }
    return clip(lines.join("\n"));
  }

  let lastCopied = "";
  function copyText(text) {
    const t = String(text || "");
    lastCopied = t;
    const fallback = () => {
      try {
        const ta = document.createElement("textarea");
        ta.value = t; ta.setAttribute("readonly", "");
        ta.style.position = "fixed"; ta.style.left = "-9999px";
        document.body.appendChild(ta); ta.select();
        const ok = document.execCommand("copy");
        ta.remove();
        return ok;
      } catch { return false; }
    };
    const done = (ok) => ok;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        return navigator.clipboard.writeText(t).then(() => true, () => fallback());
      }
    } catch { /* use fallback */ }
    return Promise.resolve(fallback()).then(done);
  }

  function money(v) { return L().num(v) == null ? "—" : (v < 0 ? "-$" : "$") + Math.abs(v).toFixed(2); }
  function renderBank() {
    const Lib = L();
    const s = liveSnapshot();
    const b = s.bank, st = s.stop;
    const inp = (k, v) => `<input inputmode="decimal" data-bank-field="${k}" value="${v == null ? "" : Lib.esc(v)}" aria-label="${k}">`;
    const recent = (s.recent || []).map((x) => `<div class="flag-line"><span>${Lib.esc(x.d)}</span> <b class="${x.net >= 0 ? "good" : "bad"}">${x.net >= 0 ? "+" : ""}${money(x.net)}</b> <span>${Lib.esc(x.id || "")}</span></div>`).join("");
    return `<div class="page-head"><h2>Bankroll & Stop-Loss</h2><span class="pill">synced</span></div>
      <p class="page-sub">Starting bankroll $75, unit 2%, max 5% per slip, daily stop-loss 10%, until you change them. Today's P/L and the stop use settled slips from the synced tracker. Pending slips add nothing. Analysis only.</p>
      <div class="settings-card">
        <div class="kv">
          <div><span>Now</span><b>${s.now == null ? "—" : money(s.now)}</b></div>
          <div><span>Today P/L</span><b class="${s.today >= 0 ? "good" : "bad"}">${s.today >= 0 ? "+" : ""}${money(s.today)}</b></div>
          <div><span>Last 7 days</span><b class="${s.week >= 0 ? "good" : "bad"}">${s.week >= 0 ? "+" : ""}${money(s.week)}</b></div>
          <div><span>Unit (2%)</span><b>${money(st && st.unit)}</b></div>
          <div><span>Max / slip (5%)</span><b>${money(st && st.maxSlip)}</b></div>
          <div><span>Daily stop (10%)</span><b>${st && st.limit != null ? money(st.limit) : "—"}</b></div>
          <div><span>Remaining stop</span><b class="${st && st.hit ? "bad" : "good"}">${st && st.remaining != null ? money(st.remaining) : "—"}</b><small>${st && st.hit ? "stop hit" : "left before the stop"}</small></div>
        </div>
        ${st && st.hit ? `<p class="bad">Stop-loss reached today (${money(st.net)} vs ${money(st.limit)}).</p>` : ""}
        <div class="field"><label>Starting bankroll $</label>${inp("bankroll", b.bankroll)}</div>
        <div class="field"><label>Unit % · max % per slip</label><div class="slip-save">${inp("unitPct", b.unitPct)}${inp("maxPct", b.maxPct)}</div></div>
        <div class="field"><label>Daily stop-loss %</label>${inp("stopPct", b.stopPct)}</div>
        <p class="note" style="margin:0">Rules sync with the tracker file (data/tracker/ledger.json) when this phone's GitHub token can write. Offline edits stay here and sync later.</p>
      </div>
      <div class="settings-card">
        <h3>Record an extra result</h3>
        <p>For money that is not already a tracked slip. Settled slips are counted on their own and are not stored here.</p>
        <div class="slip-save">
          <input id="bank-net" inputmode="decimal" placeholder="+12.50 or -5" aria-label="Result dollars">
          <input id="bank-note" placeholder="note (optional)" aria-label="Result note">
        </div>
        <div class="actions" style="padding:8px 0 0"><button type="button" class="primary" data-bank-add>Add result</button>
          ${b.log && b.log.length ? `<button type="button" class="ghost" data-bank-undo>Undo last extra</button>` : ""}</div>
        ${recent ? `<div class="flag-block" style="margin-top:8px">${recent}</div>` : ""}
      </div>`;
  }
  function bindBank(app) {
    document.querySelectorAll("[data-bank-field]").forEach((el) => el.addEventListener("change", () => {
      const k = el.dataset.bankField;
      const v = num(el.value);
      const partial = {};
      partial[k] = el.value.trim() === "" ? effective()[k] : v;
      saveBank(partial);
      app.render();
    }));
    const add = document.querySelector("[data-bank-add]");
    if (add) add.addEventListener("click", () => {
      const netEl = document.getElementById("bank-net");
      const noteEl = document.getElementById("bank-note");
      const v = num(netEl && netEl.value);
      if (v == null || !netEl.value.trim()) return;
      const bank = effective();
      bank.log = bank.log.concat([{ d: L().etDateKey(new Date()), net: r2(v), note: noteEl ? String(noteEl.value || "").slice(0, 80) : "" }]);
      saveBank({ log: bank.log });
      app.render();
    });
    const undo = document.querySelector("[data-bank-undo]");
    if (undo) undo.addEventListener("click", () => {
      const bank = effective();
      bank.log = bank.log.slice(0, -1);
      saveBank({ log: bank.log });
      app.render();
    });
  }

  function helperModel(state, legs, tableMult) {
    const eff = effectiveMult(state.slipPayout, state.promo || "off", legs, state.boost || "", tableMult);
    const ch = combinedChance(legs);
    const single = (legs || []).length === 1 ? legChance(legs[0]) : null;
    const chance = (legs || []).length === 1 ? single : ch;
    const ev = edgeReport(chance, eff.mult);
    const snap = liveSnapshot();
    const stake = num(state.stake);
    const checks = [];
    if (snap.stop) {
      checks.push(`Unit ${money(snap.stop.unit)} · max per slip ${money(snap.stop.maxSlip)} · remaining stop ${snap.stop.remaining == null ? "—" : money(snap.stop.remaining)}`);
      if (snap.stop.hit) checks.push("Stop-loss already reached today.");
      else if (stake != null && snap.stop.remaining != null && stake > snap.stop.remaining + 1e-9) checks.push("This stake is larger than today's remaining stop-loss.");
      if (stake != null && snap.stop.maxSlip != null && stake > snap.stop.maxSlip + 1e-9) checks.push("This stake is over the 5% max per slip.");
    }
    return { eff, chance, ev, checks, promo: promoChoice(state.promo || "off", legs, state.boost || "") };
  }

  const U = {
    DEFAULTS, parsePays, payoutPreview, payoutLine, effective, storedSettings, saveBank, applySettings,
    netFor, weekNet, current, stopState, snapshot, liveSnapshot, ledgerNets,
    legChance, combinedChance, edgeReport, promoChoice, effectiveMult,
    preTipFlags, bookGaps, boardBanner, nflLookup, nflCardLine, nflPanel,
    propSnippet, gameSnippet, slipSnippet, askSnippet, copyText,
    renderBank, bindBank, helperModel, legSport,
    get lastCopied() { return lastCopied; },
  };
  root.PhoneUp = U;
  if (root.Views) {
    root.Views.screens.bankroll = {
      title: "Bankroll & Stop-Loss",
      icon: "💵",
      sub: "$75 start · 2% unit · 5% max · 10% daily stop",
      render: renderBank,
      bind: bindBank,
    };
  }
})(typeof window !== "undefined" ? window : globalThis);
