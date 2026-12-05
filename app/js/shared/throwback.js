/* Throwback: a free practice game for sharpening scoring reads. One file, shared by the phone app, the desktop
   app and the Streamlit site (copied unchanged by tools/sync-throwback.sh). Nothing here touches money.

   How a run works: each rung shows a points line ending in .5 and 10 cards. Every card is one real, hidden
   regular-season game of one real player, with 3 hints about THAT game (team pace, opponent defense, minutes)
   and 2 context clues (his season PPG, season + position). Rung 1: pick 2 cards from different teams, both
   must clear. Later rungs: pick 1. Lock, then the game is revealed and replayed. Cash out between rungs or
   climb. Practice points only.

   All numbers come from the compact file built by engine.throwback from saved ESPN box scores. A game with
   a missing field is not in the file. Replay is the real final box line built up bucket by bucket: our data
   has no play-by-play, so the order of the buckets is not the order they happened, and the screen says so. */
"use strict";
(function (root) {
  const LADDER = [2, 3, 5, 10, 20, 50, 100];     // practice multipliers, rung 1..7
  const STAKE = 100;                              // practice points
  const PICK_SECONDS = 30;
  const BOARD = 10;
  const SHORT_BY = 2;

  // ------------------------------------------------------------------ pure core
  function rngFrom(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const F = {}; // game field index
  function index(raw) {
    const fields = raw.fields;
    fields.forEach((k, i) => { F[k] = i; });
    const ps = raw.players.map((p, i) => ({ i, name: p[0], szn: p[1], pos: p[2] || null, ppg: p[3], games: p[4] }))
      .sort((a, b) => a.ppg - b.ppg);
    const nGames = ps.reduce((n, p) => n + p.games.length, 0);
    return { raw, ps, teams: raw.teams, seasons: raw.seasons, partial: raw.partial || [], nGames,
      nPlayers: new Set(ps.map((p) => p.name)).size, built: raw.built_et || "" };
  }
  function lowerBound(ps, v) { let lo = 0, hi = ps.length; while (lo < hi) { const m = (lo + hi) >> 1; if (ps[m].ppg < v) lo = m + 1; else hi = m; } return lo; }

  function card(data, p, g) {
    const tm = data.teams[p.szn] || {};
    const mine = tm[g[F.team]], opp = tm[g[F.opp]];
    return {
      key: `${p.i}:${g[F.d]}`, name: p.name, szn: p.szn, pos: p.pos, ppg: p.ppg, partial: data.partial.includes(p.szn),
      d: g[F.d], team: g[F.team], opp: g[F.opp], home: !!g[F.home], min: g[F.min], pts: g[F.pts], fgm: g[F.fgm], fga: g[F.fga],
      tpm: g[F.tpm], ftm: g[F.ftm], fta: g[F.fta], reb: g[F.reb], ast: g[F.ast], stl: g[F.stl], blk: g[F.blk], to: g[F.to],
      paceRank: mine[0], pace: mine[1], defRank: opp[2], def: opp[3], nTeams: mine[4],
    };
  }
  const cleared = (c, line) => c.pts > line;
  function verdict(c, line) { return c.pts > line ? "cleared" : line - c.pts <= SHORT_BY ? "short" : "bust"; }

  function buckets(c, line) {
    const m = c.min;
    return [
      m >= 36 ? "min:36+" : m >= 30 ? "min:30-35" : m >= 24 ? "min:24-29" : "min:<24",
      c.paceRank <= 10 ? "pace:fast" : c.paceRank <= 20 ? "pace:mid" : "pace:slow",
      c.defRank >= 21 ? "def:weak" : c.defRank >= 11 ? "def:mid" : "def:strong",
      c.ppg >= line ? "ppg:ge" : line - c.ppg <= 3 ? "ppg:near" : "ppg:low",
    ];
  }
  const BUCKET_LABEL = {
    "min:36+": "Minutes 36+", "min:30-35": "Minutes 30–35", "min:24-29": "Minutes 24–29", "min:<24": "Minutes under 24",
    "pace:fast": "Fast pace (top 10)", "pace:mid": "Average pace", "pace:slow": "Slow pace (bottom 10)",
    "def:weak": "Weak defense (bottom 10)", "def:mid": "Average defense", "def:strong": "Strong defense (top 10)",
    "ppg:ge": "Season PPG at or above the line", "ppg:near": "Season PPG 0–3 under the line", "ppg:low": "Season PPG 3+ under the line",
  };
  const BUCKET_GROUPS = [["Minutes", ["min:36+", "min:30-35", "min:24-29", "min:<24"]], ["Team pace", ["pace:fast", "pace:mid", "pace:slow"]],
    ["Opponent defense", ["def:weak", "def:mid", "def:strong"]], ["Season PPG vs the line", ["ppg:ge", "ppg:near", "ppg:low"]]];

  // A board: a points line ending in .5 and 10 cards. Cards are drawn from players whose season PPG is near
  // the line, one real game each, so the clear rate is whatever those players really do. The guarantee (rung 1:
  // at least 2 clearers on different teams; later: at least 1) swaps in real clearing games only when the
  // draw misses it. Boards with 9+ clearers are redrawn.
  function makeBoard(data, rung, rng) {
    const need = rung === 0 ? 2 : 1;
    const ps = data.ps;
    const lo0 = lowerBound(ps, 9), hi0 = lowerBound(ps, 30.01);
    for (let attempt = 0; attempt < 400; attempt++) {
      const anchor = ps[lo0 + Math.floor(rng() * (hi0 - lo0))];
      let line = Math.floor(anchor.ppg + (rng() * 6 - 3)) + 0.5;
      line = Math.max(9.5, Math.min(31.5, line));
      const span = attempt < 200 ? 5 : 8;
      const a = lowerBound(ps, line - span), b = lowerBound(ps, line + span);
      if (b - a < 40) continue;
      const used = new Set(), gids = new Set(), cards = [];
      const draw = (wantClear) => {
        for (let t = 0; t < 60; t++) {
          const p = ps[a + Math.floor(rng() * (b - a))];
          if (used.has(p.name)) continue;
          const g = p.games[Math.floor(rng() * p.games.length)];
          const key = g[F.d] + g[F.team];
          if (gids.has(key)) continue;
          if (wantClear != null && (g[F.pts] > line) !== wantClear) continue;
          return { p, g, key };
        }
        return null;
      };
      let ok = true;
      for (let i = 0; i < BOARD; i++) {
        const d = draw(null);
        if (!d) { ok = false; break; }
        used.add(d.p.name); gids.add(d.key); cards.push(d);
      }
      if (!ok) continue;
      const clearers = () => cards.filter((x) => x.g[F.pts] > line);
      const okClear = () => { const c = clearers(); return c.length >= need && (need < 2 || new Set(c.map((x) => x.g[F.team])).size >= 2); };
      let guard = 0;
      while (!okClear() && guard++ < 12) {
        const non = cards.map((x, i) => [x, i]).filter(([x]) => !(x.g[F.pts] > line));
        if (!non.length) break;
        const [old, i] = non[Math.floor(rng() * non.length)];
        used.delete(old.p.name); gids.delete(old.key);
        const d = draw(true);
        if (!d) { used.add(old.p.name); gids.add(old.key); continue; }
        used.add(d.p.name); gids.add(d.key); cards[i] = d;
      }
      const nClear = clearers().length;
      if (!okClear() || nClear > 8 || BOARD - nClear < 2) continue;
      return { line, rung, need, cards: cards.map((x) => card(data, x.p, x.g)), natural: null };
    }
    return null;
  }

  // Replay: the real box line, built up bucket by bucket (twos, threes, free throws spread evenly).
  function buildSteps(c) {
    const kinds = [["2", 2, c.fgm - c.tpm], ["3", 3, c.tpm], ["ft", 1, c.ftm]];
    const slots = [];
    kinds.forEach(([k, pts, n], ki) => { for (let j = 0; j < n; j++) slots.push([(j + 0.5) / n, ki, k, pts]); });
    slots.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
    let cum = 0;
    return slots.map(([, , k, pts]) => { cum += pts; return { k, pts, cum }; });
  }
  function decideIndex(steps, line) {
    if (!steps.length) return -1;
    const i = steps.findIndex((s) => s.cum > line);
    return i >= 0 ? i : steps.length - 1;
  }
  // Skip moves a card up to the moment before its deciding bucket, never past it.
  function skipTo(shown, decide) { return decide < 0 || shown > decide ? shown : decide; }

  function emptyStats() { return { v: 1, runs: 0, bestRung: 0, bestScore: 0, cashN: 0, cashSum: 0, busts: 0, timeouts: 0, tops: 0, buckets: {}, recent: [], timerOn: true }; }
  function addBucket(stats, key, picked, hit, seenClear) {
    const b = stats.buckets[key] || (stats.buckets[key] = { seen: 0, clr: 0, pick: 0, hit: 0 });
    b.seen++; if (seenClear) b.clr++;
    if (picked) { b.pick++; if (hit) b.hit++; }
  }

  const core = { LADDER, STAKE, PICK_SECONDS, BOARD, SHORT_BY, rngFrom, index, makeBoard, card, cleared, verdict, buckets, buildSteps, decideIndex,
    skipTo, emptyStats, addBucket, BUCKET_LABEL, BUCKET_GROUPS, F };
  if (typeof module !== "undefined" && module.exports) module.exports = core;
  if (!root || !root.document) return;

  // ------------------------------------------------------------------ UI (self-contained)
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ONE = (n) => (Number.isFinite(n) ? (Math.round(n * 10) / 10).toFixed(1) : "—");
  const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : "—");
  const mult = (m) => `${m}x`;
  const day = (iso) => { const d = new Date(`${iso}T12:00:00`); return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }); };

  let host = null, el = null, data = null, loadState = "idle", loadMsg = "";
  let stats = null;
  const S = { screen: "home", run: null, sel: [], tick: null, rp: null, rpTimer: null, msg: "" };

  function loadStats() {
    try { const v = host.storage.get("stats"); stats = Object.assign(emptyStats(), v ? JSON.parse(v) : {}); } catch { stats = emptyStats(); }
    stats.buckets = stats.buckets || {}; stats.recent = stats.recent || [];
  }
  function saveStats() { try { host.storage.set("stats", JSON.stringify(stats)); } catch { /* optional */ } }

  async function ensureData() {
    if (data || loadState === "loading") return;
    loadState = "loading"; loadMsg = ""; draw();
    try { data = index(await host.loadData()); loadState = "ready"; }
    catch (e) { loadState = "error"; loadMsg = String((e && e.message) || "The game data could not be loaded.").replace(/[A-Za-z0-9_]{30,}/g, "…"); }
    draw();
  }

  function newRun() {
    const seed = Number.isFinite(root.__tbSeed) ? root.__tbSeed >>> 0 : (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;   // __tbSeed: tests only
    S.run = { seed, rng: rngFrom(seed), rung: 0, bank: 0, score: 0, cleared: 0, picks: [], log: [], timerOn: stats.timerOn !== false, over: false, reason: "" };
    startRung();
  }
  function startRung() {
    const r = S.run;
    const board = makeBoard(data, r.rung, r.rng);
    if (!board) { S.msg = "Could not build a fair board from the data."; S.screen = "home"; S.run = null; return draw(); }
    r.board = board; S.sel = []; S.screen = "pick";
    r.deadline = r.timerOn ? Date.now() + PICK_SECONDS * 1000 : null;
    startTick(); draw();
  }
  function startTick() {
    stopTick();
    if (!S.run || !S.run.deadline) return;
    S.tick = setInterval(() => {
      if (!S.run || S.screen !== "pick") return stopTick();
      const left = Math.max(0, S.run.deadline - Date.now());
      const bar = el && el.querySelector("#tb-bar"), txt = el && el.querySelector("#tb-time");
      if (bar) bar.style.width = `${(100 * left) / (PICK_SECONDS * 1000)}%`;
      if (txt) txt.textContent = `${Math.ceil(left / 1000)}s`;
      if (left <= 0) timeUp();
    }, 200);
  }
  function stopTick() { if (S.tick) { clearInterval(S.tick); S.tick = null; } }
  function stopReplay() { if (S.rpTimer) { clearTimeout(S.rpTimer); S.rpTimer = null; } }
  function timeUp() {
    stopTick();
    const r = S.run; if (!r) return;
    r.over = true; r.reason = "time"; stats.timeouts++; finishRun(); S.screen = "end"; draw();
  }

  function need() { return S.run.board.need; }
  function pick(i) {
    const r = S.run; if (!r || S.screen !== "pick") return;
    const at = S.sel.indexOf(i);
    if (at >= 0) S.sel.splice(at, 1);
    else if (need() === 1) S.sel = [i];
    else { if (S.sel.length >= need()) S.sel.shift(); S.sel.push(i); }
    S.msg = ""; draw();
  }
  function lock() {
    const r = S.run; if (!r || S.screen !== "pick" || S.sel.length !== need()) return;
    const cs = S.sel.map((i) => r.board.cards[i]);
    if (need() === 2 && cs[0].team === cs[1].team) { S.msg = "Pick two cards from different teams."; return draw(); }
    if (r.deadline && Date.now() > r.deadline) return timeUp();
    stopTick();
    r.picks = S.sel.slice();
    const line = r.board.line;
    S.rp = { cards: cs.map((c) => { const steps = buildSteps(c); return { c, steps, d: decideIndex(steps, line), shown: 0, landed: false }; }), done: false, skipped: false };
    S.screen = "replay"; draw(); playReplay();
  }
  function playReplay() {
    stopReplay();
    const rp = S.rp; if (!rp) return;
    const most = Math.max(...rp.cards.map((x) => x.steps.length), 1);
    const ms = Math.max(140, Math.min(480, Math.round(6000 / most)));
    const step = () => {
      let moving = false;
      for (const x of rp.cards) {
        if (x.landed) continue;
        if (x.d < 0) { x.landed = true; continue; }
        if (x.shown <= x.d) { x.shown++; moving = true; }
        if (x.shown > x.d) x.landed = true;
      }
      refreshReplay();
      if (rp.cards.every((x) => x.landed)) {
        S.rpTimer = setTimeout(() => finishReplay(), rp.skipped ? 450 : 900);
      } else S.rpTimer = setTimeout(step, ms);
    };
    S.rpTimer = setTimeout(step, 500);
  }
  function skip() {
    const rp = S.rp; if (!rp || S.screen !== "replay") return;
    rp.skipped = true;
    for (const x of rp.cards) if (!x.landed && x.d >= 0) x.shown = Math.max(x.shown, x.d);   // up to the deciding bucket, never past it
    refreshReplay();
  }
  // update the replay cards in place so the Skip button is never rebuilt under a finger
  function refreshReplay() {
    const rp = S.rp, box = el && el.querySelector(".tb-rps");
    if (!rp || !S.run || !box) return draw();
    box.innerHTML = rp.cards.map((x) => replayCard(x, S.run.board.line)).join("");
    const sk = el.querySelector("[data-tb='skip']"); if (sk) sk.disabled = rp.cards.every((x) => x.landed);
  }
  function finishReplay() {
    stopReplay();
    const r = S.run, rp = S.rp; if (!rp) return;
    rp.done = true;
    for (const x of rp.cards) x.shown = x.steps.length;
    const line = r.board.line;
    const res = rp.cards.map((x) => verdict(x.c, line));
    const pts = rp.cards.reduce((s, x) => s + x.c.pts, 0);
    r.score += pts;
    const ok = res.every((v) => v === "cleared");
    // learning stats: every card on the board (seen) and the picks
    r.board.cards.forEach((c, i) => {
      const picked = r.picks.includes(i), clr = cleared(c, line);
      for (const k of buckets(c, line)) addBucket(stats, k, picked, clr, clr);
    });
    r.log.push({ rung: r.rung + 1, line, picks: rp.cards.map((x, j) => ({ name: x.c.name, pts: x.c.pts, v: res[j] })), ok });
    if (ok) {
      r.cleared = r.rung + 1; r.bank = STAKE * LADDER[r.rung];
      if (r.rung + 1 >= LADDER.length) { r.over = true; r.reason = "top"; r.cashed = r.bank; stats.tops++; stats.cashN++; stats.cashSum += r.bank; finishRun(); }
    } else { r.over = true; r.reason = "bust"; r.bank = 0; stats.busts++; finishRun(); }
    S.screen = "result"; draw();
  }
  function finishRun() {
    const r = S.run;
    stats.runs++;
    stats.bestRung = Math.max(stats.bestRung, r.cleared);
    r.newBest = r.score > stats.bestScore;
    stats.bestScore = Math.max(stats.bestScore, r.score);
    stats.recent.unshift({ at: new Date().toISOString().slice(0, 10), rung: r.cleared, score: r.score, end: r.reason, bank: r.reason === "cash" || r.reason === "top" ? r.cashed : 0 });
    stats.recent = stats.recent.slice(0, 12);
    saveStats();
  }
  function cash() {
    const r = S.run; if (!r || r.over || S.screen !== "result") return;
    r.over = true; r.reason = "cash"; r.cashed = r.bank; stats.cashN++; stats.cashSum += r.bank; finishRun(); S.screen = "end"; draw();
  }
  function climb() {
    const r = S.run; if (!r || r.over || S.screen !== "result") return;
    r.rung++; startRung();
  }

  // ---------------------------------------------------------------- views
  function ladder(r) {
    return `<div class="tb-ladder" aria-label="Ladder">${LADDER.map((m, i) => `<span class="${i === r.rung && !r.over ? "now" : i < r.cleared ? "done" : ""}"><small>${i + 1}</small>${mult(m)}</span>`).join("")}</div>`;
  }
  const PRACTICE = `<p class="tb-practice"><b>Practice only.</b> Points here are not money and nothing pays out.</p>`;
  function chipClass(kind, c) {
    if (kind === "pace") return c.paceRank <= 10 ? "up" : c.paceRank >= 21 ? "dn" : "";
    if (kind === "def") return c.defRank >= 21 ? "up" : c.defRank <= 10 ? "dn" : "";
    return c.min >= 36 ? "up" : c.min < 24 ? "dn" : "";
  }
  function cardHtml(c, i, line, sel, locked) {
    const paceW = c.paceRank <= 10 ? "Fast" : c.paceRank <= 20 ? "Avg" : "Slow";
    const defW = c.defRank >= 21 ? "Weak" : c.defRank >= 11 ? "Avg" : "Strong";
    return `<button type="button" class="tb-card ${sel ? "sel" : ""}" data-tb="pick" data-i="${i}" aria-pressed="${sel}" ${locked ? "disabled" : ""}>
      <span class="tb-name">${esc(c.name)}</span>
      <span class="tb-clues"><b>${ONE(c.ppg)}</b> PPG<small>${esc(c.szn)}${c.partial ? " (to date)" : ""}${c.pos ? ` · ${esc(c.pos)}` : ""} · ${esc(c.team)}</small></span>
      <span class="tb-hints">
        <span class="tb-h ${chipClass("pace", c)}"><small>Team pace</small><b>${paceW}</b><i>#${c.paceRank} of ${c.nTeams}</i></span>
        <span class="tb-h ${chipClass("def", c)}"><small>Opp defense</small><b>${defW}</b><i>#${c.defRank} of ${c.nTeams}</i></span>
        <span class="tb-h ${chipClass("min", c)}"><small>Minutes</small><b>${c.min}</b><i>played</i></span>
      </span></button>`;
  }
  function vHtml(v) { return `<span class="tb-v ${v}">${v === "cleared" ? "Line Cleared" : v === "short" ? "Just Short" : "Bust"}</span>`; }

  function homeView() {
    const cover = data ? `${data.seasons.length} seasons (${esc(data.seasons[0])} to ${esc(data.seasons[data.seasons.length - 1])}) · ${data.nPlayers.toLocaleString()} players · ${data.nGames.toLocaleString()} real games` : "";
    const s = stats;
    const status = loadState === "loading" ? `<p class="tb-note">Loading the game data…</p>`
      : loadState === "error" ? `<p class="tb-note bad">${esc(loadMsg)}</p><button type="button" class="tb-btn ghost" data-tb="retry">Try again</button>` : "";
    return `<div class="tb-head"><h2>Throwback</h2><span class="tb-pill">Practice</span></div>
      <p class="tb-lead">Sharpen your scoring reads on real games from the past. Every card is a real game with its date hidden.</p>
      ${PRACTICE}
      <ol class="tb-how">
        <li>Each rung shows a points line ending in .5 and 10 cards. Each card is one hidden game with 3 hints about that game (team pace, opponent defense, minutes) and 2 clues (season PPG; season and position).</li>
        <li>Rung 1: pick 2 cards from different teams. Both must clear the line. Later rungs: pick 1.</li>
        <li>Lock in to reveal the date and opponent and replay the game. Clear the rung to climb toward ${mult(LADDER[LADDER.length - 1])}, or cash out between rungs.</li>
        <li>Every board has at least 2 clearers (rung 1) or 1 (later rungs). Your run score is the real points your picks scored.</li>
      </ol>
      ${status}
      <label class="tb-toggle"><input type="checkbox" data-tb="timer" ${s.timerOn !== false ? "checked" : ""}> <span>Pick timer: ${PICK_SECONDS}s per rung. If it runs out, the run ends.</span></label>
      <div class="tb-actions"><button type="button" class="tb-btn primary" data-tb="start" ${data ? "" : "disabled"}>Start a run</button>
        <button type="button" class="tb-btn ghost" data-tb="stats">My stats</button></div>
      ${S.msg ? `<p class="tb-note bad">${esc(S.msg)}</p>` : ""}
      <div class="tb-tiles"><div><small>Runs</small><b>${s.runs}</b></div><div><small>Best rung</small><b>${s.bestRung ? `${s.bestRung} · ${mult(LADDER[s.bestRung - 1])}` : "—"}</b></div>
        <div><small>Best run score</small><b>${s.bestScore || "—"}</b></div></div>
      ${cover ? `<p class="tb-note">${cover}. Regular season only. Hints come from box scores; pace is a possession estimate (shots, free throws, turnovers) ranked among the league's teams.</p>` : ""}`;
  }
  function pickView() {
    const r = S.run, b = r.board;
    const left = r.deadline ? Math.max(0, r.deadline - Date.now()) : null;
    const n = S.sel.length;
    return `<div class="tb-top"><div><small>Rung ${r.rung + 1} of ${LADDER.length}</small><b>${mult(LADDER[r.rung])}</b></div>
        <div class="tb-line"><small>Points line</small><b>${b.line}</b></div>
        <div class="tb-bankc"><small>Banked</small><b>${r.bank ? `${r.bank} pts` : "—"}</b></div></div>
      ${ladder(r)}
      ${left == null ? `<div class="tb-timer off">Timer off</div>` : `<div class="tb-timer"><div id="tb-bar" style="width:${(100 * left) / (PICK_SECONDS * 1000)}%"></div><span id="tb-time">${Math.ceil(left / 1000)}s</span></div>`}
      <p class="tb-ask">${b.need === 2 ? "Pick <b>2</b> cards from different teams. Both must score more than the line." : "Pick <b>1</b> card that scores more than the line."}</p>
      <div class="tb-grid">${b.cards.map((c, i) => cardHtml(c, i, b.line, S.sel.includes(i), false)).join("")}</div>
      ${S.msg ? `<p class="tb-note bad">${esc(S.msg)}</p>` : ""}
      <div class="tb-dock"><button type="button" class="tb-btn primary" data-tb="lock" ${n === b.need ? "" : "disabled"}>Lock in (${n}/${b.need})</button></div>
      ${PRACTICE}`;
  }
  function replayCard(x, line) {
    const shown = x.steps.slice(0, x.shown);
    const cum = shown.length ? shown[shown.length - 1].cum : 0;
    const n2 = shown.filter((s) => s.k === "2").length, n3 = shown.filter((s) => s.k === "3").length, nf = shown.filter((s) => s.k === "ft").length;
    const final = x.shown >= x.steps.length;
    const c = x.c;
    const hot = x.landed && !final;
    const pctBar = Math.min(100, (100 * cum) / (line * 1.4));
    return `<div class="tb-rp ${hot ? "hot" : ""}"><div class="tb-rph"><b>${esc(c.name)}</b><small>${esc(day(c.d))} · ${c.home ? "vs" : "at"} ${esc(c.opp)}</small></div>
      <div class="tb-big ${cum > line ? "over" : ""}">${cum}<small>pts</small></div>
      <div class="tb-meter"><i style="width:${pctBar}%"></i><u style="left:${(100 * line) / (line * 1.4)}%"></u></div>
      <div class="tb-box"><span><b>${n2 + n3}${final ? `/${c.fga}` : ""}</b> FG</span><span><b>${n3}</b> 3PM</span><span><b>${nf}${final ? `/${c.fta}` : ""}</b> FT</span>
        ${final ? `<span><b>${c.reb}</b> REB</span><span><b>${c.ast}</b> AST</span><span><b>${c.min}</b> MIN</span>` : ""}</div>
      ${x.landed ? `<div class="tb-verdict">${vHtml(verdict(c, line))}</div>` : ""}</div>`;
  }
  function replayView() {
    const r = S.run, rp = S.rp, line = r.board.line;
    return `<div class="tb-top"><div><small>Rung ${r.rung + 1}</small><b>${mult(LADDER[r.rung])}</b></div><div class="tb-line"><small>Points line</small><b>${line}</b></div>
        <div class="tb-bankc"><small>Banked</small><b>${r.bank ? `${r.bank} pts` : "—"}</b></div></div>
      ${ladder(r)}
      <div class="tb-rps">${rp.cards.map((x) => replayCard(x, line)).join("")}</div>
      <p class="tb-note">Replay builds the real final box line (twos, threes, free throws) bucket by bucket. Our data has no play-by-play, so the order is not the order they happened.</p>
      <div class="tb-dock"><button type="button" class="tb-btn ghost" data-tb="skip" ${rp.cards.every((x) => x.landed) ? "disabled" : ""}>Skip to the deciding moment</button></div>`;
  }
  function reviewHtml(r) {
    const b = r.board, line = b.line;
    return `<h3 class="tb-h3">The whole board</h3><div class="tb-review">${b.cards.map((c, i) => {
      const v = verdict(c, line), mine = r.picks.includes(i);
      return `<div class="tb-rv ${mine ? "mine" : ""}"><span><b>${esc(c.name)}</b>${mine ? " <em>your pick</em>" : ""}<small>${esc(day(c.d))} · ${c.home ? "vs" : "at"} ${esc(c.opp)} · ${c.min} min · ${esc(c.szn)}</small></span><span class="tb-rvp"><b>${c.pts}</b> ${vHtml(v)}</span></div>`;
    }).join("")}</div>`;
  }
  function resultView() {
    const r = S.run, last = r.log[r.log.length - 1];
    const nextM = r.rung + 1 < LADDER.length ? LADDER[r.rung + 1] : null;
    let body;
    if (last.ok && !r.over) {
      body = `<div class="tb-banner good"><b>Rung ${last.rung} cleared</b><span>You are at ${mult(LADDER[r.rung])} · ${r.bank} practice pts banked</span></div>
        <div class="tb-actions"><button type="button" class="tb-btn primary" data-tb="climb">Climb to rung ${r.rung + 2} (${mult(nextM)})</button>
        <button type="button" class="tb-btn ghost" data-tb="cash">Cash out ${r.bank} practice pts</button></div>
        <p class="tb-note">Cash out is only offered between rungs. A bust on the next rung ends the run with nothing banked.</p>`;
    } else if (last.ok) {
      body = `<div class="tb-banner good"><b>Top of the ladder: ${mult(LADDER[LADDER.length - 1])}</b><span>${r.cashed} practice pts cashed out</span></div>`;
    } else {
      body = `<div class="tb-banner bad"><b>Run over</b><span>${r.log.length === 1 ? "Rung 1 needs both picks to clear." : `You reached rung ${r.cleared} (${r.cleared ? mult(LADDER[r.cleared - 1]) : "—"}).`} Nothing banked.</span></div>`;
    }
    return `<div class="tb-top"><div><small>Rung ${last.rung}</small><b>${mult(LADDER[last.rung - 1])}</b></div><div class="tb-line"><small>Points line</small><b>${last.line}</b></div>
        <div class="tb-bankc"><small>Run score</small><b>${r.score}</b></div></div>
      <div class="tb-picks">${last.picks.map((p) => `<div class="tb-pk"><b>${esc(p.name)}</b><span>${p.pts} pts</span>${vHtml(p.v)}</div>`).join("")}</div>
      ${body}
      ${r.over ? `<div class="tb-actions"><button type="button" class="tb-btn primary" data-tb="end">See run summary</button></div>` : ""}
      ${reviewHtml(r)}${PRACTICE}`;
  }
  function endView() {
    const r = S.run;
    const why = r.reason === "time" ? "Time ran out on the pick." : r.reason === "bust" ? "A pick missed the line." : r.reason === "cash" ? "You cashed out." : "You topped the ladder.";
    return `<div class="tb-head"><h2>Run summary</h2><span class="tb-pill">Practice</span></div>
      <div class="tb-banner ${r.reason === "cash" || r.reason === "top" ? "good" : "bad"}"><b>${why}</b><span>${r.reason === "cash" || r.reason === "top" ? `${r.cashed} practice pts cashed out at ${mult(LADDER[r.cleared - 1])}` : "Nothing banked"}</span></div>
      <div class="tb-tiles"><div><small>Run score</small><b>${r.score}</b></div><div><small>Rungs cleared</small><b>${r.cleared}</b></div><div><small>Personal best</small><b>${stats.bestScore}</b></div></div>
      ${r.newBest && r.score > 0 ? `<p class="tb-note good">New personal best run score.</p>` : ""}
      <p class="tb-note">Run score = the real points your picks scored, added up across the rungs you played.</p>
      <div class="tb-actions"><button type="button" class="tb-btn primary" data-tb="start">New run</button><button type="button" class="tb-btn ghost" data-tb="stats">My stats</button>
        <button type="button" class="tb-btn ghost" data-tb="home">Back</button></div>${PRACTICE}`;
  }
  function statsView() {
    const s = stats;
    const avg = s.cashN ? Math.round(s.cashSum / s.cashN) : null;
    const rows = BUCKET_GROUPS.map(([title, keys]) => `<h3 class="tb-h3">${title}</h3><table class="tb-table"><thead><tr><th>Hint</th><th>Cleared when shown</th><th>Your picks</th></tr></thead><tbody>${keys.map((k) => {
      const b = s.buckets[k] || { seen: 0, clr: 0, pick: 0, hit: 0 };
      return `<tr><td>${BUCKET_LABEL[k]}</td><td>${b.seen ? `${b.clr}/${b.seen} · ${pct(b.clr, b.seen)}` : "—"}</td><td>${b.pick ? `${b.hit}/${b.pick} · ${pct(b.hit, b.pick)}` : "—"}</td></tr>`;
    }).join("")}</tbody></table>`).join("");
    return `<div class="tb-head"><h2>My stats</h2><span class="tb-pill">This device</span></div>
      <div class="tb-tiles"><div><small>Runs</small><b>${s.runs}</b></div><div><small>Best rung</small><b>${s.bestRung ? `${s.bestRung} · ${mult(LADDER[s.bestRung - 1])}` : "—"}</b></div>
        <div><small>Avg cash-out</small><b>${avg == null ? "—" : `${avg} pts`}</b></div><div><small>Best run score</small><b>${s.bestScore || "—"}</b></div>
        <div><small>Cash-outs</small><b>${s.cashN}</b></div><div><small>Busts · timeouts</small><b>${s.busts} · ${s.timeouts}</b></div></div>
      <p class="tb-note">"Cleared when shown" counts every card that appeared on a board you finished, so it shows which hints really matter. "Your picks" is how your own choices did. Small samples are noise.</p>
      ${rows}
      ${s.recent.length ? `<h3 class="tb-h3">Recent runs</h3><table class="tb-table"><thead><tr><th>Day</th><th>Rungs</th><th>Score</th><th>Ended</th></tr></thead><tbody>${s.recent.map((x) => `<tr><td>${esc(x.at)}</td><td>${x.rung}</td><td>${x.score}</td><td>${x.end === "cash" ? `cashed ${x.bank}` : x.end === "top" ? `top ${x.bank}` : x.end === "time" ? "time up" : "bust"}</td></tr>`).join("")}</tbody></table>` : ""}
      <div class="tb-actions"><button type="button" class="tb-btn ghost" data-tb="home">Back</button><button type="button" class="tb-btn ghost" data-tb="reset">Reset my stats</button></div>`;
  }

  function draw() {
    if (!el) return;
    let html;
    if (S.screen === "pick" && S.run) html = pickView();
    else if (S.screen === "replay" && S.run && S.rp) html = replayView();
    else if (S.screen === "result" && S.run) html = resultView();
    else if (S.screen === "end" && S.run) html = endView();
    else if (S.screen === "stats") html = statsView();
    else html = homeView();
    const keep = el.scrollTop;
    el.innerHTML = `<div class="tbk">${html}</div>`;
    el.scrollTop = keep;
  }

  function onClick(e) {
    const t = e.target.closest("[data-tb]");
    if (!t || !el.contains(t)) return;
    const a = t.dataset.tb;
    if (a === "timer") { stats.timerOn = t.checked; saveStats(); return; }
    if (a === "pick") return pick(Number(t.dataset.i));
    if (a === "lock") return lock();
    if (a === "skip") return skip();
    if (a === "climb") return climb();
    if (a === "cash") return cash();
    if (a === "end") { S.screen = "end"; return draw(); }
    if (a === "start") { if (!data) return; return newRun(); }
    if (a === "retry") { loadState = "idle"; return ensureData(); }
    if (a === "stats") { S.screen = "stats"; return draw(); }
    if (a === "home") { S.screen = "home"; S.run = null; S.rp = null; stopTick(); stopReplay(); return draw(); }
    if (a === "reset") { if (root.confirm && !root.confirm("Reset your Throwback stats on this device?")) return; stats = emptyStats(); saveStats(); return draw(); }
  }

  function mount(node, h) {
    host = h; el = node;
    if (!stats) loadStats();
    el.classList.add("tb-root");
    if (!el.__tb) { el.addEventListener("click", onClick); el.addEventListener("change", onClick); el.__tb = true; }
    // coming back to a pick screen whose timer ran out while we were away
    if (S.screen === "pick" && S.run && S.run.deadline && Date.now() > S.run.deadline) timeUp();
    else { if (S.screen === "pick") startTick(); draw(); }
    ensureData();
  }
  root.Throwback = { mount, core, state: S, _stats: () => stats, _reset() { stats = null; data = null; loadState = "idle"; S.screen = "home"; S.run = null; S.rp = null; stopTick(); stopReplay(); } };
})(typeof window !== "undefined" ? window : globalThis);
