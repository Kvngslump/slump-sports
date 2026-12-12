/* Phone Ask: this app's own analysis for a prop, a game line, best edges, a safe 2-pick list or a game's
   injuries; with a Gemini key saved on this phone, an AI explanation (Google Search for late news) is added
   on top, using the desktop's model chain and backoff (gemini-client.js). Any Gemini error falls back to the
   app's own analysis. Numbers come only from the feed; EV is "—" without a real price at your book. */
"use strict";
(function () {
  const L = window.Lib;
  const KEY = "slump.geminiKey";
  const FOLLOW = ["MLB", "NBA", "NFL"];
  const ui = { gameId: null, propId: null, side: null, gl: null, suggest: null, question: "", answer: null, ai: null, keyMsg: "", keyOk: null, keyBusy: "" };
  let seq = 0;
  const G = () => window.GeminiClient;
  const getKey = () => { try { return localStorage.getItem(KEY) || ""; } catch { return ""; } };
  const hasKey = () => !!(G() && G().validKey(getKey()));
  const sideWord = (s) => ({ over: "More", under: "Less", yes: "Yes", no: "No" }[s] || L.sideLabel(s));
  const signed = (v) => (L.num(v) == null ? "—" : `${v > 0 ? "+" : ""}${v}`);
  const MODEL = { unproven: true, note: "Projections and the game model have not beaten the market.", guard: "5-85%" };
  const GAME_MARKETS = ["SPREAD", "GAME_TOTAL", "TEAM_TOTAL"];

  function feed(app) { return app.state.feed || {}; }
  function priced(p, s, book) { return !!(s && L.num(s.price) != null && (s.user_price || (p.line_source || "Underdog") === book)); }
  function games(app) {
    const f = feed(app);
    const today = f.board_date || L.etDateKey(new Date().toISOString());
    const rank = (g) => FOLLOW.indexOf(g.sport);
    return (f.games || []).filter((g) => !g.start || L.etDateKey(g.start) === today)
      .sort((a, b) => rank(a) - rank(b) || String(a.start || "").localeCompare(String(b.start || "")));
  }
  const gameById = (app, id) => (feed(app).games || []).find((g) => g.id === id) || null;
  const propById = (app, id) => (feed(app).props || []).find((p) => p.id === id) || null;
  const gameOfProp = (app, p) => gameById(app, `${p.sport}|${p.game}`);

  // ---------- the app's own analysis ----------
  function propBits(app, p, side) {
    const s = p.sides && p.sides[side];
    const info = p.info || {};
    const ev = priced(p, s, app.state.book) ? L.num(s.ev) : null;
    const bits = [`${p.player} · ${p.sport} ${p.game || ""}`.trim(), `${sideWord(side)} ${L.fmt(p.line)} ${L.statTitle(p)}`];
    bits.push(L.num(p.mean) != null ? `Projection ${L.fmt(p.mean)} (${p.mean_src || "unproven"})` : "No projection for this line");
    if (s && L.num(s.prob) != null) bits.push(`Hit ${L.pct(L.guard(s.prob), 1)} guarded${L.num(s.prob_raw) != null ? ` · ${L.pct(s.prob_raw, 1)} raw` : ""}${s.score != null ? ` · score ${s.score}/100` : ""}${s.grade ? ` · ${s.grade}` : ""}`);
    bits.push(ev == null ? `EV — (no real ${app.state.book} price)` : `EV ${ev >= 0 ? "+" : ""}${(ev * 100).toFixed(1)}% · break-even ${L.pct(s.breakeven, 1)} · ${s.price_label || signed(s.price)}`);
    if (L.num(info.hit10) != null && info.n10) bits.push(`Last ${info.n10}: over this line in ${Math.round(info.hit10 * info.n10)} of ${info.n10} (avg ${info.avg10 != null ? L.fmt(info.avg10) : "—"})`);
    if (L.num(info.opp_rank) != null) bits.push(`Opp defense rank #${info.opp_rank} of ${info.n_teams || "—"}`);
    if (L.num(info.min_recent) != null) bits.push(`Minutes recent ${L.fmt(info.min_recent)} · season ${info.min_season != null ? L.fmt(info.min_season) : "—"}`);
    const inj = p.injury && (typeof p.injury === "object" ? p.injury.status : p.injury);
    if (inj) bits.push(`Injury status: ${inj}`);
    if (s && s.ask && s.ask.score) bits.push(`Checklist ${s.ask.passed}/6 · ${s.ask.score}${s.ask.meets ? " (meets the bar)" : " (below the bar)"}`);
    if (s && s.why) bits.push(s.why);
    return bits;
  }
  const glView = (g, gl) => L.gameLegView(g, gl);
  function analyzeProp(app, p, side) { return { title: `${p.player} ${sideWord(side)} ${L.fmt(p.line)} ${L.statShort(p.stat)}`, text: propBits(app, p, side) }; }
  function analyzeGameLeg(app, g, gl) {
    const v = glView(g, gl);
    if (!v) return { title: "Game line", text: ["data unavailable for that line."] };
    const o = g.odds || {};
    return { title: v.label, text: [
      `${g.away} @ ${g.home} · ${L.etTime(g.start)}`,
      v.prob != null ? `Game model ${L.pct(L.guard(v.prob), 1)} guarded · unproven` : "No game-model read for this line",
      `Market: spread ${o.spread_home != null ? `${g.home} ${signed(o.spread_home)}` : "—"} · total ${o.total ?? "—"} · ML ${g.away} ${signed(o.ml_away)} / ${g.home} ${signed(o.ml_home)}${o.provider ? ` (${o.provider})` : ""}`,
      "EV — (pick'em payout tables don't cover game lines; type your app's payout on the slip).",
    ] };
  }
  function analyzeBestEdges(app) {
    const rows = [];
    for (const p of feed(app).props || []) {
      if (GAME_MARKETS.includes(p.stat)) continue;
      for (const side of ["over", "under"]) {
        const s = p.sides && p.sides[side];
        if (!s || !priced(p, s, app.state.book) || L.num(s.ev) == null || s.ev <= 0) continue;
        rows.push({ p, side, s, ev: s.ev, chance: L.guard(s.prob) });
      }
    }
    rows.sort((a, b) => b.ev - a.ev || (b.chance || 0) - (a.chance || 0));
    if (!rows.length) return { title: "Best edges tonight", text: [`No priced +EV legs at ${app.state.book} on today's board. EV is — without a real price at your book.`] };
    return { title: "Best edges tonight", text: [`${rows.length} priced +EV side(s) at ${app.state.book}, best first. Chances guarded 5–85%, model unproven.`],
      rows: rows.slice(0, 12).map((x) => `${x.p.player} ${sideWord(x.side)} ${L.fmt(x.p.line)} ${L.statShort(x.p.stat)} · ${L.pct(x.chance, 1)} · EV +${(x.ev * 100).toFixed(1)}% · ${x.p.game}`) };
  }
  function analyzeSafest(app) {
    const pool = [];
    for (const p of feed(app).props || []) {
      if (GAME_MARKETS.includes(p.stat)) continue;
      if (p.injury && /^(out|inactive)/i.test(String(p.injury.status || p.injury))) continue;
      for (const side of ["over", "under"]) {
        const s = p.sides && p.sides[side];
        if (!s || s.alt || L.num(s.prob) == null) continue;
        const gp = p.info && p.info.games;
        if (gp != null && gp < 10) continue;
        pool.push({ p, side, chance: L.guard(s.prob) });
      }
    }
    pool.sort((a, b) => b.chance - a.chance);
    const picked = [];
    for (const x of pool) { if (picked.length >= 2) break; if (!picked.some((y) => y.p.player === x.p.player)) picked.push(x); }
    if (picked.length < 2) return { title: "Safest 2-pick list", text: ["Not enough board legs with a chance and 10+ games."] };
    return { title: "Safest 2-pick list", text: ["The two highest guarded chances on different players (10+ games when the log says). Combined chance assumes independent legs. Nothing is placed."],
      rows: picked.map((x) => `${x.p.player} ${sideWord(x.side)} ${L.fmt(x.p.line)} ${L.statShort(x.p.stat)} · ${L.pct(x.chance, 1)} · ${x.p.game}`).concat([`All hit (if independent): ${L.pct(picked[0].chance * picked[1].chance, 1)}`]) };
  }
  function analyzeInjuries(app, g) {
    if (!g) return { title: "Injuries", text: ["Pick a game first."] };
    const lines = L.injuryLines(feed(app), g);
    return { title: `Injuries · ${g.game}`, text: lines && lines.length ? lines : ["Injury report: data unavailable."] };
  }
  function matchSuggest(q) {
    const t = String(q || "").toLowerCase();
    if (/^break down /.test(t)) return null;
    if (/best edges?|plus[ -]?ev|highest ev/.test(t)) return "best-edges";
    if (/safest|2[ -]?pick|two[ -]?pick/.test(t)) return "safest-2";
    if (/\binjur/.test(t) || /who.?s out|ruled out|who benefits/.test(t)) return "injuries";
    return null;
  }
  function findGameInQuestion(app, q) {
    const t = String(q || "").toLowerCase();
    if (t.length < 3) return null;
    return games(app).find((g) => t.includes(String(g.game || "").toLowerCase()) || t.includes(`${g.away} @ ${g.home}`.toLowerCase())) || null;
  }
  function topPlays(app) {
    const rows = [];
    for (const p of feed(app).props || []) {
      if (L.periodSplit(p.stat) || GAME_MARKETS.includes(p.stat)) continue;
      const side = L.bestSide(p);
      const s = side && p.sides && p.sides[side];
      if (!s || L.num(s.prob) == null) continue;
      rows.push({ p, side, s, score: s.score || 0, chance: L.guard(s.prob) });
    }
    rows.sort((a, b) => b.score - a.score || (b.chance || 0) - (a.chance || 0));
    return rows;
  }
  function boardBrief(app) {
    const plays = topPlays(app).slice(0, 6);
    const text = plays.length
      ? ["No single prop matched. Highest-scored plays on today's board (each chance guarded 5–85%, model unproven):"]
      : ["No props with a model chance on today's board."];
    return { title: "Tonight's board", text, rows: plays.map((x) => `${x.p.player} ${sideWord(x.side)} ${L.fmt(x.p.line)} ${L.statShort(x.p.stat)} · ${L.pct(x.chance, 0)} · score ${x.s.score ?? "—"} · ${x.p.game || x.p.sport}`) };
  }
  function boardSummary(app) {
    const plays = topPlays(app).slice(0, 15).map((x) => ({
      player: x.p.player, team: x.p.team, opponent: x.p.opp, game: x.p.game, sport: x.p.sport,
      market: L.statTitle(x.p), line: x.p.line, side: sideWord(x.side), chance_guarded: x.chance,
      score_0_100: x.s.score ?? null, grade: x.s.grade || null, projection: L.num(x.p.mean),
      ev_display: priced(x.p, x.s, app.state.book) && L.num(x.s.ev) != null ? `${x.s.ev >= 0 ? "+" : ""}${(x.s.ev * 100).toFixed(1)}%` : "—",
    }));
    const gs = games(app).slice(0, 20).map((g) => ({ matchup: `${g.away} @ ${g.home}`, sport: g.sport, start: g.start || null,
      spread_home: g.odds ? L.num(g.odds.spread_home) : null, total: g.odds ? L.num(g.odds.total) : null }));
    return { kind: "board_summary", board_date: feed(app).board_date || null, book_default: app.state.book, books_allowed: L.ENABLED_APPS.slice(),
      note: "No single prop or game was picked. These are the app's highest-scored plays and tonight's games. Chances are guarded 5-85%. Models are unproven.",
      numbers_table_shown_to_user: [], top_plays_by_app_score: plays, games_tonight: gs, model: MODEL };
  }
  function findProp(app, q) {
    const t = String(q || "").toLowerCase();
    if (t.length < 4) return null;
    let best = null;
    for (const p of feed(app).props || []) {
      if (GAME_MARKETS.includes(p.stat) || !p.player) continue;
      try {
        const name = p.player.toLowerCase(), last = name.split(" ").slice(-1)[0];
        const hit = t.includes(name) ? 2 : last.length > 3 && new RegExp(`\\b${last.replace(/[^a-z]/g, "")}\\b`).test(t) ? 1 : 0;
        if (!hit) continue;
        const bits = [p.stat, L.statTitle(p), L.statShort(p.stat)].filter(Boolean).map((x) => String(x).toLowerCase().replace(/[^a-z0-9 ]/g, "")).filter(Boolean);
        const statHit = bits.length && new RegExp(`\\b(${bits.join("|")})\\b`).test(t) ? 1 : 0;
        const sc = hit * 10 + statHit * 3 + (L.bestScore(p) || 0) / 100;
        if (!best || sc > best.sc) best = { p, sc };
      } catch { /* a bad stat name must not stop Ask */ }
    }
    return best && best.p;
  }
  function analyze(app) {
    const g = ui.gameId ? gameById(app, ui.gameId) : null;
    if (ui.suggest === "best-edges") return analyzeBestEdges(app);
    if (ui.suggest === "safest-2") return analyzeSafest(app);
    if (ui.suggest === "injuries") return analyzeInjuries(app, g);
    if (ui.gl) { const gg = gameById(app, ui.gl.gameId); return gg ? analyzeGameLeg(app, gg, ui.gl) : null; }
    let p = ui.propId ? propById(app, ui.propId) : null;
    if (!p && ui.question) { p = findProp(app, ui.question); if (p) { ui.propId = p.id; ui.side = /\b(under|less)\b/i.test(ui.question) ? "under" : /\b(over|more)\b/i.test(ui.question) ? "over" : L.bestSide(p); } }
    if (p) return analyzeProp(app, p, ui.side && p.sides && p.sides[ui.side] ? ui.side : L.bestSide(p));
    if (g) return { title: g.game, text: L.gameNotes(feed(app), g).slice(0, 6) };
    return boardBrief(app);
  }

  // ---------- what Gemini gets (same shape as desktop) ----------
  function espnInjuries(app, g) { return { source: "ESPN injury report in the feed", teams: L.injuryLines(feed(app), g) || [] }; }
  function gameFacts(app, g) {
    const o = g.odds || {}, sc = g.script || {};
    const keep = (obj, keys) => { const r = {}; for (const k of keys) if (obj && obj[k] != null) r[k] = obj[k]; return r; };
    return { matchup: `${g.away} @ ${g.home}`, sport: g.sport, start: g.start || null,
      market_lines: keep(o, ["spread_home", "total", "ml_home", "ml_away", "provider"]),
      game_model_unproven: keep(sc, ["mean_home", "mean_away"]), game_model_probs: sc.probs || null,
      game_model_pick: sc.bottom ? { label: sc.bottom.label, chance: sc.bottom.prob } : null,
      team_totals: g.team_total ? keep(g.team_total, ["home_line", "away_line"]) : null,
      notes: L.gameNotes(feed(app), g).filter((t) => !/injury report \(ESPN\)|no one listed/i.test(t)).slice(0, 5) };
  }
  function propContext(app, p, side) {
    const s = p.sides && p.sides[side];
    const info = p.info || {};
    const book = app.state.book;
    const g = gameOfProp(app, p);
    const isPriced = priced(p, s, book);
    const ev = isPriced ? L.num(s.ev) : null;
    const evText = ev == null ? "—" : `${ev >= 0 ? "+" : ""}${(ev * 100).toFixed(1)}%`;
    const chance = s && L.num(s.prob) != null ? L.guard(s.prob) : null;
    const raw = s && L.num(s.prob_raw) != null ? s.prob_raw : null;
    const pl = (feed(app).players || {})[L.playerKeyOf(p)];
    const vals = pl ? L.statValues(pl, p.stat) || [] : [];
    const line = L.num(p.line);
    let windows = null;
    if (line != null && vals.length) {
      windows = {};
      for (const [k, n] of [["L5", 5], ["L10", 10], ["L20", 20], ["season", vals.length]]) {
        const v = vals.slice(-n).filter((x) => L.num(x) != null);
        if (v.length) windows[k] = `${v.filter((x) => (side === "under" ? x < line : x > line)).length} of ${v.length}`;
      }
    }
    const o = (g && g.odds) || {};
    const refs = (p.alts || []).filter((a) => L.num(a.line) === line).slice(0, 6).map((a) => ({ book: a.book, line: a.line, over: a.over, under: a.under }));
    return {
      kind: "prop",
      question_focus: { player: p.player, team: p.team, opponent: p.opp, game: p.game, sport: p.sport, market: L.statTitle(p), line: p.line, side: sideWord(side), start: p.start || null },
      book_default: book, books_allowed: L.ENABLED_APPS.slice(),
      numbers_table_shown_to_user: [
        { label: "Projection vs line", app: p.mean != null ? `${L.fmt(p.mean)} (${p.mean_src || "unproven model"})` : "no projection", book: line != null ? `${line} line (data source)` : "no line" },
        { label: `${sideWord(side)} hit chance`, app: chance != null ? `${L.pct(chance, 1)} guarded${raw != null ? ` · ${L.pct(raw, 1)} raw` : ""} · unproven` : "—",
          book: isPriced ? `${book} ${s.price_label || signed(s.price)} · break-even ${L.pct(s.breakeven, 1)}` : `no ${book} price${s && s.mult ? ` · data-source multiplier ${s.mult}x` : ""}` },
        { label: "EV", app: evText, book: isPriced ? "real price on file" : "— (no real price)" },
      ],
      app_numbers: { projection: L.num(p.mean), projection_source: p.mean_src || null, spread_sd: L.num(p.sd), chance_guarded: chance, chance_raw: raw,
        score_0_100: s ? s.score ?? null : null, grade: s ? s.grade || null : null, ev_pct: ev == null ? null : Math.round(ev * 1000) / 10, ev_display: evText,
        checklist_passed_of_6: s && s.ask ? s.ask.passed ?? null : null },
      book_odds: { selected_book_price: isPriced ? { book, price: s.price, label: s.price_label || null, break_even: s.breakeven } : null,
        data_source: { source: p.line_source || "Underdog", line: p.line, multiplier: s ? s.mult || null : null, price_in_feed: s && L.num(s.price) != null ? s.price : null },
        reference_books_same_line: refs, line_move: p.move ? { open: p.move.open, now: p.move.now, moves: p.move.moves } : null },
      hit_rates_at_this_line: windows,
      recent_form: info.n10 ? { last10_hits: info.hit10 != null ? Math.round(info.hit10 * info.n10) : null, last10_games: info.n10, last10_avg: info.avg10 ?? null, games_logged: info.games ?? null, rest_days: info.rest ?? null } : null,
      matchup_defense: info.opp_rank != null ? { opponent_defense_rank_vs_position: info.opp_rank, of_teams: info.n_teams || null, note: "rank 1 = toughest" } : null,
      usage_and_minutes: { minutes_recent: info.min_recent ?? null, minutes_season: info.min_season ?? null },
      blowout_and_game_script: g ? { spread_home: L.num(o.spread_home), total: L.num(o.total), game_model_pick: gameFacts(app, g).game_model_pick } : null,
      injuries_espn_today: g ? espnInjuries(app, g) : { source: "none", teams: [] },
      this_player_status_on_report: p.injury ? (typeof p.injury === "object" ? p.injury.status : p.injury) : null,
      model: MODEL,
    };
  }
  function gameContext(app, g, gl) {
    const v = gl ? glView(g, gl) : null;
    const table = v ? [
      { label: v.label, app: v.prob != null ? `${L.pct(L.guard(v.prob), 1)} game-model chance · unproven` : "no model read", book: v.price != null ? `market ${signed(v.price)}` : "no market price in the feed" },
      { label: "EV", app: "—", book: `— (no real ${app.state.book} price)` },
    ] : [];
    return { kind: gl ? "game_line" : "game", question_focus: v ? { pick: v.label } : null, book_default: app.state.book, books_allowed: L.ENABLED_APPS.slice(),
      numbers_table_shown_to_user: table, ev_display: "—", game: gameFacts(app, g), injuries_espn_today: espnInjuries(app, g), model: MODEL };
  }
  function aiContext(app, analysis) {
    const base = analysis ? { app_analysis: { title: analysis.title, lines: (analysis.text || []).slice(0, 14), rows: (analysis.rows || []).slice(0, 14) } } : {};
    const g = ui.gameId ? gameById(app, ui.gameId) : null;
    let c = null;
    if (ui.suggest === "best-edges" || ui.suggest === "safest-2") c = { kind: ui.suggest === "best-edges" ? "best_edges" : "safest_two_leg_list", book_default: app.state.book, books_allowed: L.ENABLED_APPS.slice(), numbers_table_shown_to_user: [], model: MODEL };
    else if (ui.suggest === "injuries" && g) c = { ...gameContext(app, g, null), kind: "injuries_in_game" };
    else if (ui.gl) { const gg = gameById(app, ui.gl.gameId); if (gg) c = gameContext(app, gg, ui.gl); }
    else {
      const p = ui.propId ? propById(app, ui.propId) : null;
      if (p) c = propContext(app, p, ui.side && p.sides && p.sides[ui.side] ? ui.side : L.bestSide(p));
      else if (g) c = gameContext(app, g, null);
      else c = boardSummary(app);
    }
    return c ? { ...c, ...base } : null;
  }
  function runAI(app, analysis) {
    seq++;
    if (!hasKey()) { ui.ai = null; return; }
    const ctx = aiContext(app, analysis);
    if (!ctx) { ui.ai = { ok: false, soft: true, message: "Pick a game, a prop, or a suggested question so Gemini has this app's numbers to explain." }; return; }
    const my = seq;
    ui.ai = { loading: true, ctx };
    G().generate(getKey(), ui.question || analysis.title, ctx).then((r) => {
      if (my !== seq) return;
      ui.ai = r && r.ok ? { ok: true, text: r.text, sources: r.sources || [], queries: r.queries || [], grounded: !!r.grounded, truncated: !!r.truncated, model: r.model, cached: !!r.cached, ctx }
        : { ok: false, message: L.redact((r && r.message) || "Gemini didn't answer.") };
      if (app.state.screen === "ask") app.render();
    }, () => { if (my !== seq) return; ui.ai = { ok: false, message: "Couldn't reach Gemini." }; if (app.state.screen === "ask") app.render(); });
  }

  // ---------- rendering ----------
  function formatAnswer(text) {
    return String(text || "").replace(/\*\*/g, "").replace(/^#+\s*/gm, "").split(/\r?\n/).map((r) => r.trim()).filter(Boolean).map((t) =>
      /^[-•*]\s+/.test(t) ? `<div class="ai-bullet">${L.esc(t.replace(/^[-•*]\s+/, ""))}</div>`
        : t.length <= 70 && /:$/.test(t) ? `<div class="ai-head">${L.esc(t)}</div>` : `<p class="ai-para">${L.esc(t)}</p>`).join("");
  }
  function numbersHtml(ctx) {
    const rows = (ctx && ctx.numbers_table_shown_to_user) || [];
    if (!rows.length) return "";
    return `<div class="ai-numbers"><div class="ai-nrow ai-nhead"><span></span><span>App (unproven)</span><span>Book / market</span></div>
      ${rows.map((r) => `<div class="ai-nrow"><span>${L.esc(r.label)}</span><b>${L.esc(r.app)}</b><b>${L.esc(r.book)}</b></div>`).join("")}</div>`;
  }
  function aiHtml() {
    const r = ui.ai;
    if (!r) return "";
    if (r.loading) return `<div class="ask-card"><div class="ask-h"><b>AI explanation</b><span class="pill">Gemini · asking…</span></div>${numbersHtml(r.ctx)}<p class="note" style="margin:0">Asking Gemini with Google Search for late news. The app's own analysis is above.</p></div>`;
    if (!r.ok) return `<div class="ask-card warn">${L.esc(r.message)}${r.soft ? "" : " The app's own analysis is above."}</div>`;
    return `<div class="ask-card"><div class="ask-h"><b>AI explanation</b><span class="pill">Gemini${r.grounded ? " + Search" : ""}${r.cached ? " · cached" : ""}</span></div>
      ${numbersHtml(r.ctx)}<div class="ai-text">${formatAnswer(r.text)}</div>
      ${r.truncated ? `<p class="note" style="margin:0">The answer was cut off at the length limit.</p>` : ""}
      ${r.sources.length ? `<p class="note" style="margin:6px 0 0">Sources Gemini used: ${r.sources.map(L.esc).join(" · ")}</p>` : ""}
      <p class="note" style="margin:6px 0 0">AI text can be wrong. The table is this app's data; models are unproven; nothing is placed.</p></div>`;
  }
  function answerHtml(a) {
    if (!a) return "";
    return `<div class="ask-card"><div class="ask-h"><b>${L.esc(a.title || "Analysis")}</b><span class="pill">app analysis · unproven</span></div>
      ${(a.text || []).map((t) => `<p class="ask-line">${L.esc(t)}</p>`).join("")}
      ${a.rows && a.rows.length ? `<div class="ask-rows">${a.rows.map((r) => `<div class="ask-row">${L.esc(r)}</div>`).join("")}</div>` : ""}</div>`;
  }
  function glButtons(g) {
    const o = g.odds || {};
    const out = [];
    const add = (market, side, label) => { const on = ui.gl && ui.gl.gameId === g.id && ui.gl.market === market && ui.gl.side === side;
      out.push(`<button type="button" class="chip ${on ? "on" : ""}" data-ask-gl="${L.esc(g.id)}|${market}|${side}">${L.esc(label)}</button>`); };
    const sh = L.num(o.spread_home);
    if (sh != null) { add("spread", "away", `${g.away} ${signed(-sh)}`); add("spread", "home", `${g.home} ${signed(sh)}`); }
    if (L.num(o.total) != null) { add("total", "over", `Over ${o.total}`); add("total", "under", `Under ${o.total}`); }
    if (L.num(o.ml_away) != null) add("ml", "away", `${g.away} ML ${signed(o.ml_away)}`);
    if (L.num(o.ml_home) != null) add("ml", "home", `${g.home} ML ${signed(o.ml_home)}`);
    return out.length ? `<div class="chips wrap">${out.join("")}</div>` : `<p class="note">No spread / total / moneyline posted for this game.</p>`;
  }
  function render(app) {
    const gs = games(app);
    const g = ui.gameId ? gameById(app, ui.gameId) : null;
    const sugg = [["best-edges", "Best edges tonight"], ["safest-2", "Safest 2-pick list"]].concat(g ? [["injuries", `Injuries in ${g.game}`]] : []);
    return `<div class="page-head"><h2>Ask</h2><span class="pill">${hasKey() ? "Gemini on" : "app analysis"}</span></div>
      <p class="page-sub">Answers use this app's numbers only. ${hasKey() ? "Your Gemini key adds an AI explanation with Google Search for late news." : "Add a Gemini key in Settings for an AI explanation on top."} Models unproven · analysis only.</p>
      <div class="chips" role="group" aria-label="Tonight's games">${gs.length ? gs.map((x) => `<button type="button" class="chip ${ui.gameId === x.id ? "on" : ""}" data-ask-game="${L.esc(x.id)}">${L.esc(x.sport)} ${L.esc(x.game)}</button>`).join("") : `<span class="note">No games on today's board.</span>`}</div>
      <div class="chips wrap">${sugg.map(([id, label]) => `<button type="button" class="chip ${ui.suggest === id ? "on" : ""}" data-ask-suggest="${id}">${L.esc(label)}</button>`).join("")}</div>
      ${g ? `<h4 class="lab-h" style="margin:4px 16px">Game lines · ${L.esc(g.game)}</h4>${glButtons(g)}` : ""}
      <div class="field"><label for="ask-q">Question</label><textarea id="ask-q" rows="2" placeholder="e.g. Embiid rebounds under, or Break down PHI @ ATL">${L.esc(ui.question)}</textarea></div>
      <div class="actions"><button type="button" class="primary" data-ask-run>Ask</button><button type="button" class="ghost" data-ask-clear>Clear</button><button type="button" class="ghost" data-grok-copy="ask">Copy for Grok Bot</button></div>
      <div id="ask-answer-anchor"></div>
      ${answerHtml(ui.answer)}${aiHtml()}
      ${!hasKey() ? `<div class="actions"><button type="button" class="ghost" data-go="settings">Add a Gemini key</button></div>` : ""}`;
  }
  function bind() {
    const q = document.getElementById("ask-q");
    if (q) q.addEventListener("input", (e) => { ui.question = e.target.value; });
  }
  function run(app) {
    ui.answer = analyze(app);
    runAI(app, ui.answer);
    app.render();
    const el = document.getElementById("ask-answer-anchor");
    if (el && el.scrollIntoView) el.scrollIntoView({ block: "nearest" });
  }
  function onClick(t, app) {
    const d = t.dataset;
    if (d.askGame) { ui.gameId = ui.gameId === d.askGame ? null : d.askGame; ui.gl = null; ui.suggest = null; ui.answer = null; ui.ai = null; seq++; app.render(); return true; }
    if (d.askSuggest) {
      ui.suggest = d.askSuggest; ui.gl = null; ui.propId = null;
      ui.question = d.askSuggest === "best-edges" ? "Best edges tonight" : d.askSuggest === "safest-2" ? "Safest 2-pick list" : `Who benefits from injuries in ${(gameById(app, ui.gameId) || {}).game || "this game"}`;
      run(app); return true;
    }
    if (d.askGl) {
      const parts = d.askGl.split("|"); const side = parts.pop(), market = parts.pop(), gameId = parts.join("|");
      ui.gl = { gameId, market, side }; ui.suggest = null; ui.propId = null;
      const v = glView(gameById(app, gameId), ui.gl);
      ui.question = v ? `Break down ${v.label}: game-model chance, market line, injuries, edge` : "";
      run(app); return true;
    }
    if ("askRun" in d) {
      const el = document.getElementById("ask-q");
      if (el) ui.question = el.value;
      const sug = matchSuggest(ui.question);
      const named = sug === "injuries" ? (gameById(app, ui.gameId) || findGameInQuestion(app, ui.question)) : null;
      if (sug === "injuries" && !named) { ui.suggest = null; ui.gl = null; }
      else if (sug) {
        ui.suggest = sug; ui.gl = null; ui.propId = null; ui.side = null;
        if (sug === "injuries" && named) ui.gameId = named.id;
      } else {
        ui.suggest = null; ui.gl = null;
        if (ui.question !== ui.lastPrefill) { ui.propId = null; ui.side = null; }
      }
      run(app); return true;
    }
    if ("askClear" in d) { Object.assign(ui, { gameId: null, propId: null, side: null, gl: null, suggest: null, question: "", answer: null, ai: null, lastPrefill: null }); seq++; app.render(); return true; }
    if (d.askProp) {
      const i = d.askProp.lastIndexOf("|");
      const p = propById(app, d.askProp.slice(0, i)); const side = d.askProp.slice(i + 1);
      if (!p) return true;
      Object.assign(ui, { propId: p.id, side, gl: null, suggest: null, gameId: `${p.sport}|${p.game}` });
      ui.question = `Break down ${p.player} ${L.statTitle(p)} ${L.fmt(p.line)} ${sideWord(side)}${p.opp ? ` vs ${p.opp}` : ""}: projection, hit rates, matchup, injuries, edge`;
      ui.lastPrefill = ui.question;
      ui.answer = analyze(app); runAI(app, ui.answer);
      app.go("ask"); return true;
    }
    // settings: key
    if ("gemSave" in d) {
      const el = document.getElementById("gemini-key");
      const v = G() ? G().normalizeKey(el ? el.value : "") : "";
      if (el) el.value = "";
      if (!v) { ui.keyOk = false; ui.keyMsg = "Paste your key into the box first."; }
      else if (!G().validKey(v)) { ui.keyOk = false; ui.keyMsg = "That doesn't look like a Gemini key."; }
      else { try { localStorage.setItem(KEY, v); ui.keyOk = true; ui.keyMsg = "Key saved on this phone."; G().clearAnswerCache(); } catch { ui.keyOk = false; ui.keyMsg = "Couldn't save the key on this phone."; } }
      app.render(); return true;
    }
    if ("gemRemove" in d) { try { localStorage.removeItem(KEY); } catch { /* */ } if (G()) G().clearAnswerCache(); ui.keyOk = null; ui.keyMsg = "Key removed from this phone."; ui.ai = null; app.render(); return true; }
    if ("gemTest" in d) {
      if (!hasKey() || ui.keyBusy) return true;
      ui.keyBusy = "Testing…"; app.render();
      G().testKey(getKey()).then((r) => { ui.keyBusy = ""; ui.keyOk = !!r.ok; ui.keyMsg = L.redact(r.message || (r.ok ? "Key works." : "That didn't work.")); app.render(); },
        () => { ui.keyBusy = ""; ui.keyOk = false; ui.keyMsg = "Couldn't reach Gemini."; app.render(); });
      return true;
    }
    return false;
  }
  function settingsHtml() {
    const k = getKey();
    const l4 = G() && k ? G().last4(k) : "";
    return `<div class="settings-card">
      <h3>Gemini key for Ask</h3>
      <p>${hasKey() ? `<b class="good">Key saved</b>${l4 ? ` · ends …${L.esc(l4)}` : ""}` : "<b>No key yet</b>"}</p>
      <div class="field" style="margin:0 0 10px"><label for="gemini-key">${hasKey() ? "Paste a new key to replace it" : "Paste your Gemini API key"}</label>
        <input id="gemini-key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="AIza… or AQ.…"></div>
      <div class="actions" style="padding:0 0 8px"><button type="button" class="primary" data-gem-save>Save</button>
        <button type="button" class="ghost" data-gem-test ${hasKey() && !ui.keyBusy ? "" : "disabled"}>${ui.keyBusy ? L.esc(ui.keyBusy) : "Test key"}</button>
        <button type="button" class="ghost" data-gem-remove ${hasKey() ? "" : "disabled"}>Remove</button></div>
      ${ui.keyMsg ? `<p class="${ui.keyOk === false ? "bad" : ui.keyOk ? "good" : ""}" role="status">${L.esc(ui.keyMsg)}</p>` : ""}
      <p>The key stays on this phone (browser storage), is never shown again or logged, and is only sent to Google's Gemini API. Free keys: aistudio.google.com.</p>
    </div>`;
  }

  window.Ask = { render, bind, onClick, settingsHtml, analyze: (app) => analyze(app), aiContext: (app, a) => aiContext(app, a), ui, hasKey,
    SEL: "[data-ask-game],[data-ask-suggest],[data-ask-gl],[data-ask-run],[data-ask-clear],[data-ask-prop],[data-gem-save],[data-gem-remove],[data-gem-test]" };
  if (window.Views) Views.screens.ask = { title: "Ask", icon: "💬", sub: "Break down a prop, game line or tonight's edges · Gemini optional", render, bind };
})();
