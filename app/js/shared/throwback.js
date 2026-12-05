/* Throwback: a free practice game for sharpening scoring reads. One file, shared by the phone app, the desktop
   app and the Streamlit site (copied unchanged by tools/sync-throwback.sh). Nothing here touches money.

   How a run works: each rung shows a line ending in .5 and 10 cards. Pick 2 cards from different teams on
   rung 1 (both must clear), 1 card on later rungs. Lock in, watch the replay (Skip never passes the deciding
   moment), climb toward 100x or cash out between rungs. Practice points only.

   Two modes. REAL GAMES: every card is one real, hidden regular-season game of a real player, with hints about
   THAT game from saved ESPN box scores (the file built by engine.throwback). Our data has no play-by-play, so the
   replay builds the real final box line up bucket by bucket and says so. SIM: every card is a real player's real
   per-minute rates (shots, makes, threes, free throws, rebounds, assists) dropped into a generated matchup
   (pace, opponent defense, projected minutes, home or away). The game is simulated shot by shot with a
   crypto-seeded random generator, so it is random and every run differs. Sim results are labelled simulated, never
   real. Model assumptions that are not measured in our data (game margin spread, blowout and foul risk) are
   listed on the home screen. */
"use strict";
(function (root) {
  const LADDER = [2, 3, 5, 10, 20, 50, 100];     // practice multipliers, rung 1..7
  const STAKE = 100;                              // practice points
  const PICK_SECONDS = 30;                        // default (Standard); see DIFFS
  const BOARD = 10;
  const SHORT_BY = 2;                             // PTS (see STATS for the others)
  const SIMS_PREVIEW = 1000;

  // The five stats you can play. near = "season average within this many under the line" for the hint bucket.
  const STATS = {
    PTS: { label: "PTS", avg: "PPG", near: 3, short: 2, anchor: [9, 30], line: [9.5, 31.5], wob: 3, span: 5, shiftUnit: 1 },
    REB: { label: "REB", avg: "RPG", near: 1.5, short: 1, anchor: [3.5, 12.5], line: [3.5, 12.5], wob: 1.5, span: 2.5, shiftUnit: 0 },
    AST: { label: "AST", avg: "APG", near: 1.5, short: 1, anchor: [2.5, 9.5], line: [2.5, 9.5], wob: 1.2, span: 2, shiftUnit: 0 },
    "3PM": { label: "3PM", avg: "3PM/g", near: 1, short: 1, anchor: [1.0, 3.8], line: [0.5, 4.5], wob: 0.7, span: 0.9, shiftUnit: 0 },
    PRA: { label: "PRA", avg: "PRA avg", near: 4, short: 2, anchor: [15, 40], line: [14.5, 42.5], wob: 4, span: 7, shiftUnit: 2 },
  };
  const STAT_IDS = ["PTS", "REB", "AST", "3PM", "PRA"];
  // Difficulty: hints shown per card, pick timer, line placement (Sim: percentile of the sim; Real: a notch).
  const DIFFS = {
    easy: { label: "Easy", hints: 3, secs: 45, q: 0.35, shift: -1 },
    std: { label: "Standard", hints: 3, secs: 30, q: 0.5, shift: 0 },
    hard: { label: "Hard", hints: 2, secs: 15, q: 0.65, shift: 1 },
  };
  const DEFAULTS = { mode: "real", stat: "PTS", diff: "std", timerOn: true, preview: false };

  // Sim assumptions that our box scores do not measure. They are shown to the player.
  const SIM = { MARGIN_SD: 12.5, BLOWOUT_AT: 18, FOUL_P: 0.11, FOUL_CUT: [0.62, 0.82], MIN_CAL: 1.05 };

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
  // sfc32 seeded with 128 bits from the platform's crypto source: every run is different.
  function sfc32(a, b, c, d) {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    const next = () => {
      const t = (((a + b) >>> 0) + d) >>> 0;
      d = (d + 1) >>> 0; a = b ^ (b >>> 9); b = (c + (c << 3)) >>> 0; c = ((c << 21) | (c >>> 11)); c = (c + t) >>> 0;
      return t / 4294967296;
    };
    for (let i = 0; i < 15; i++) next();
    return next;
  }
  function cryptoRng() {
    let w = null;
    try { const c = (typeof globalThis !== "undefined" && globalThis.crypto) || (root && root.crypto); w = new Uint32Array(4); c.getRandomValues(w); } catch { w = null; }
    if (!w) w = new Uint32Array([Date.now() >>> 0, (Math.random() * 4294967296) >>> 0, (Math.random() * 4294967296) >>> 0, (performance && performance.now ? performance.now() * 1000 : 7) >>> 0]);
    return { rng: sfc32(w[0], w[1], w[2], w[3]), crypto: true };
  }
  const gauss = (rng) => { let u = 0; while (u === 0) u = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng()); };
  function poisson(lam, rng) {
    if (lam <= 0) return 0;
    if (lam > 30) return Math.max(0, Math.round(lam + Math.sqrt(lam) * gauss(rng)));
    const L = Math.exp(-lam); let k = 0, p = 1;
    do { k++; p *= rng(); } while (p > L);
    return k - 1;
  }
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  const F = {}; // game field index
  const statOf = (g, stat) => (stat === "PTS" ? g[F.pts] : stat === "REB" ? g[F.reb] : stat === "AST" ? g[F.ast] : stat === "3PM" ? g[F.tpm] : g[F.pts] + g[F.reb] + g[F.ast]);

  function index(raw) {
    const fields = raw.fields;
    fields.forEach((k, i) => { F[k] = i; });
    const byStat = {};
    const ps = raw.players.map((p, i) => {
      const games = p[4], n = games.length || 1;
      const avg = {};
      for (const s of STAT_IDS) avg[s] = Math.round((games.reduce((t, g) => t + statOf(g, s), 0) / n) * 10) / 10;
      return { i, name: p[0], szn: p[1], pos: p[2] || null, ppg: avg.PTS, avg, games };
    });
    for (const s of STAT_IDS) byStat[s] = ps.slice().sort((a, b) => a.avg[s] - b.avg[s]);
    // league tables per season: pace/defense value at each rank (for generated Sim scenarios), season averages
    const lg = {};
    for (const [szn, tm] of Object.entries(raw.teams || {})) {
      const rows = Object.values(tm);
      const byPace = rows.slice().sort((a, b) => a[0] - b[0]).map((r) => r[1]);
      const byDef = rows.slice().sort((a, b) => a[2] - b[2]).map((r) => r[3]);
      const mean = (xs) => xs.reduce((t, x) => t + x, 0) / (xs.length || 1);
      lg[szn] = { n: rows.length, byPace, byDef, avgPace: mean(byPace), avgDef: mean(byDef) };
    }
    // home vs away scoring pace per minute, measured on every game in the file
    let hp = 0, hm = 0, ap = 0, am = 0;
    for (const p of ps) for (const g of p.games) { if (g[F.home]) { hp += g[F.pts]; hm += g[F.min]; } else { ap += g[F.pts]; am += g[F.min]; } }
    const homeF = hm && am && hp && ap ? Math.sqrt((hp / hm) / (ap / am)) : 1;
    const nGames = ps.reduce((n, p) => n + p.games.length, 0);
    return { raw, ps, byStat, lg, homeF, teams: raw.teams, seasons: raw.seasons, partial: raw.partial || [], nGames,
      nPlayers: new Set(ps.map((p) => p.name)).size, built: raw.built_et || "" };
  }
  function lowerBound(arr, v, stat) { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m].avg[stat] < v) lo = m + 1; else hi = m; } return lo; }

  const shortBy = (stat) => (STATS[stat] || STATS.PTS).short;
  const valOf = (c) => c.val;
  const cleared = (c, line) => c.val > line;
  function verdict(c, line, stat) { return c.val > line ? "cleared" : line - c.val <= shortBy(stat || c.stat) ? "short" : "bust"; }

  // ---- real card: one real game of one real player
  function card(data, p, g, stat) {
    stat = stat || "PTS";
    const tm = data.teams[p.szn] || {};
    const mine = tm[g[F.team]], opp = tm[g[F.opp]];
    return {
      key: `${p.i}:${g[F.d]}`, mode: "real", stat, name: p.name, szn: p.szn, pos: p.pos, ppg: p.avg.PTS, avg: p.avg[stat], partial: data.partial.includes(p.szn),
      d: g[F.d], team: g[F.team], opp: g[F.opp], home: !!g[F.home], min: g[F.min], pts: g[F.pts], fgm: g[F.fgm], fga: g[F.fga],
      tpm: g[F.tpm], ftm: g[F.ftm], fta: g[F.fta], reb: g[F.reb], ast: g[F.ast], stl: g[F.stl], blk: g[F.blk], to: g[F.to],
      val: statOf(g, stat), paceRank: mine[0], pace: mine[1], defRank: opp[2], def: opp[3], nTeams: mine[4], hide: -1,
    };
  }

  // ---- sim: a player's real rates, a generated scenario, a shot-by-shot game
  function profile(p) {
    if (p.prof) return p.prof;
    let min = 0, fga = 0, fgm = 0, tpm = 0, fta = 0, ftm = 0, reb = 0, ast = 0, m2 = 0;
    for (const g of p.games) { min += g[F.min]; fga += g[F.fga]; fgm += g[F.fgm]; tpm += g[F.tpm]; fta += g[F.fta]; ftm += g[F.ftm]; reb += g[F.reb]; ast += g[F.ast]; }
    const n = p.games.length, mpg = min / n;
    for (const g of p.games) m2 += (g[F.min] - mpg) * (g[F.min] - mpg);
    const sd = Math.sqrt(m2 / n);
    // team of record: the one he played for most
    const tc = {}; for (const g of p.games) tc[g[F.team]] = (tc[g[F.team]] || 0) + 1;
    const team = Object.keys(tc).sort((a, b) => tc[b] - tc[a])[0];
    return (p.prof = {
      mpg, sdMin: clamp(sd * 0.7, 2.2, 5.5), starter: mpg >= 26, team,
      fgaPm: fga / min, fg: clamp(fgm / fga, 0.2, 0.75), p3: fgm ? clamp(tpm / fgm, 0, 0.95) : 0,
      ftaPm: fta / min, ft: fta ? clamp(ftm / fta, 0.3, 0.98) : 0.75, rebPm: reb / min, astPm: ast / min,
    });
  }
  // A matchup: pace rank, opponent defense rank, projected minutes, home or away. The hints on the card ARE these inputs.
  function scenario(data, p, rng) {
    const lg = data.lg[p.szn], pr = profile(p);
    const paceRank = 1 + Math.floor(rng() * lg.n), defRank = 1 + Math.floor(rng() * lg.n);
    const proj = Math.round(clamp(pr.mpg + (rng() + rng() + rng() - 1.5) * 5, 14, 40));
    return { paceRank, defRank, nTeams: lg.n, pace: lg.byPace[paceRank - 1], def: lg.byDef[defRank - 1], paceF: lg.byPace[paceRank - 1] / lg.avgPace,
      defF: clamp(lg.byDef[defRank - 1] / lg.avgDef, 0.88, 1.12), proj, home: rng() < 0.5 };
  }
  // One simulated game. With events: the time-ordered shot/free-throw/rebound/assist list for the replay.
  function simGame(data, pr, sc, rng, withEvents) {
    let m = (sc.proj + gauss(rng) * pr.sdMin) * SIM.MIN_CAL, note = "";
    const margin = gauss(rng) * SIM.MARGIN_SD;
    if (pr.starter && Math.abs(margin) >= SIM.BLOWOUT_AT) { m -= clamp((Math.abs(margin) - 14) * 0.9 * (0.6 + rng() * 0.8), 0, 10); note = "blowout rest"; }
    if (rng() < SIM.FOUL_P) { m *= SIM.FOUL_CUT[0] + rng() * (SIM.FOUL_CUT[1] - SIM.FOUL_CUT[0]); note = note || "foul trouble"; }
    m = clamp(m, 5, 46);
    const hf = sc.home ? data.homeF : 1 / data.homeF;
    const scale = m * sc.paceF * hf;
    const form = Math.exp(0.1 * gauss(rng));
    const pFG = clamp(pr.fg * sc.defF * (1 + 0.07 * gauss(rng)), 0.2, 0.78);
    const pFT = clamp(pr.ft + 0.03 * gauss(rng), 0.3, 0.98);
    const nFGA = poisson(pr.fgaPm * scale * form, rng), nFTA = poisson(pr.ftaPm * scale, rng);
    const nREB = poisson(pr.rebPm * scale, rng), nAST = poisson(pr.astPm * scale, rng);
    let fgm = 0, tpm = 0, ftm = 0;
    const ev = withEvents ? [] : null;
    for (let i = 0; i < nFGA; i++) {
      const made = rng() < pFG, three = made && rng() < pr.p3;
      if (made) { fgm++; if (three) tpm++; }
      if (ev) ev.push({ t: rng() * m, k: !made ? "miss" : three ? "3" : "2" });
    }
    for (let i = 0; i < nFTA; i++) {
      const made = rng() < pFT; if (made) ftm++;
      if (ev) ev.push({ t: rng() * m, k: made ? "ft" : "ftm" });
    }
    if (ev) { for (let i = 0; i < nREB; i++) ev.push({ t: rng() * m, k: "reb" }); for (let i = 0; i < nAST; i++) ev.push({ t: rng() * m, k: "ast" }); ev.sort((a, b) => a.t - b.t); }
    const pts = 2 * (fgm - tpm) + 3 * tpm + ftm;
    return { min: Math.round(m), pts, fgm, fga: nFGA, tpm, ftm, fta: nFTA, reb: nREB, ast: nAST, note, ev };
  }
  const simVal = (g, stat) => (stat === "PTS" ? g.pts : stat === "REB" ? g.reb : stat === "AST" ? g.ast : stat === "3PM" ? g.tpm : g.pts + g.reb + g.ast);
  function simCard(data, p, rng, stat, hideRng) {
    const pr = profile(p), sc = scenario(data, p, rng), g = simGame(data, pr, sc, rng, true);
    return { key: `${p.i}:sim:${Math.floor(rng() * 1e9)}`, mode: "sim", stat, name: p.name, szn: p.szn, pos: p.pos, ppg: p.avg.PTS, avg: p.avg[stat], partial: data.partial.includes(p.szn),
      team: pr.team, home: sc.home, min: sc.proj, played: g.min, note: g.note, pts: g.pts, fgm: g.fgm, fga: g.fga, tpm: g.tpm, ftm: g.ftm, fta: g.fta, reb: g.reb, ast: g.ast,
      val: simVal(g, stat), paceRank: sc.paceRank, pace: sc.pace, defRank: sc.defRank, def: sc.def, nTeams: sc.nTeams, scen: sc, pi: p.i, events: g.ev, hide: hideRng ? Math.floor(hideRng() * 3) : -1 };
  }
  // Share of SIMS_PREVIEW fresh sims of this card's scenario that clear the line. A learning aid.
  function simPct(data, c, line, seed) {
    const p = data.ps[c.pi], pr = profile(p), rng = rngFrom(seed >>> 0), stat = c.stat;
    let k = 0;
    for (let i = 0; i < SIMS_PREVIEW; i++) if (simVal(simGame(data, pr, c.scen, rng, false), stat) > line) k++;
    return Math.round((100 * k) / SIMS_PREVIEW);
  }
  function ensurePct(data, c, line) { if (c.mode === "sim" && c.pct == null) c.pct = simPct(data, c, line, hashKey(c.key)); return c.pct; }
  function hashKey(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

  function buckets(c, line) {
    const m = c.min, st = STATS[c.stat || "PTS"];
    return [
      m >= 36 ? "min:36+" : m >= 30 ? "min:30-35" : m >= 24 ? "min:24-29" : "min:<24",
      c.paceRank <= 10 ? "pace:fast" : c.paceRank <= 20 ? "pace:mid" : "pace:slow",
      c.defRank >= 21 ? "def:weak" : c.defRank >= 11 ? "def:mid" : "def:strong",
      c.avg >= line ? "avg:ge" : line - c.avg <= st.near ? "avg:near" : "avg:low",
    ];
  }
  const BUCKET_LABEL = {
    "min:36+": "Minutes 36+", "min:30-35": "Minutes 30–35", "min:24-29": "Minutes 24–29", "min:<24": "Minutes under 24",
    "pace:fast": "Fast pace (top 10)", "pace:mid": "Average pace", "pace:slow": "Slow pace (bottom 10)",
    "def:weak": "Weak defense (bottom 10)", "def:mid": "Average defense", "def:strong": "Strong defense (top 10)",
    "avg:ge": "Season average at or above the line", "avg:near": "Season average just under the line", "avg:low": "Season average well under the line",
  };
  const BUCKET_GROUPS = [["Minutes", ["min:36+", "min:30-35", "min:24-29", "min:<24"]], ["Team pace", ["pace:fast", "pace:mid", "pace:slow"]],
    ["Opponent defense", ["def:weak", "def:mid", "def:strong"]], ["Season average vs the line", ["avg:ge", "avg:near", "avg:low"]]];
  const HINT_KIND = ["pace", "def", "min"];
  // which bucket families a player could actually read on this card (Hard hides one hint)
  const visibleBuckets = (c, line) => buckets(c, line).filter((k) => !(c.hide >= 0 && k.startsWith(HINT_KIND[c.hide] + ":")));

  // ---- boards
  // Real: players whose season average of the chosen stat is near the line, one real game each. Sim: the line is
  // a percentile (difficulty) of the sim's own distribution for an anchor player; cards are near-line players
  // in generated scenarios, each simulated once up front (that exact game is what you replay). Both guarantee
  // clearers (rung 1: 2+ on different teams; later: 1+) and redraw boards with 9+ clearers or fewer than 2 misses.
  function okClear(cards, line, need) {
    const c = cards.filter((x) => x.val > line);
    return c.length >= need && (need < 2 || new Set(c.map((x) => x.team)).size >= 2);
  }
  function makeBoard(data, rung, rng, opt) {
    opt = Object.assign({ mode: "real", stat: "PTS", diff: "std" }, opt || {});
    return opt.mode === "sim" ? makeSimBoard(data, rung, rng, opt) : makeRealBoard(data, rung, rng, opt);
  }
  function hideRngFor(opt, rng) { return DIFFS[opt.diff].hints < 3 ? rng : null; }
  function makeRealBoard(data, rung, rng, opt) {
    const need = rung === 0 ? 2 : 1, stat = opt.stat, st = STATS[stat], df = DIFFS[opt.diff];
    const ps = data.byStat[stat];
    const lo0 = lowerBound(ps, st.anchor[0], stat), hi0 = lowerBound(ps, st.anchor[1] + 0.01, stat);
    if (hi0 - lo0 < 40) return null;
    const hr = hideRngFor(opt, rng);
    for (let attempt = 0; attempt < 400; attempt++) {
      const anchor = ps[lo0 + Math.floor(rng() * (hi0 - lo0))];
      let line = Math.floor(anchor.avg[stat] + (rng() * 2 - 1) * st.wob) + 0.5 + df.shift * st.shiftUnit;
      line = clamp(line, st.line[0], st.line[1]);
      const span = st.span * (attempt < 200 ? 1 : 1.6);
      const a = lowerBound(ps, line - span, stat), b = lowerBound(ps, line + span, stat);
      if (b - a < 40) continue;
      const used = new Set(), gids = new Set(), cards = [];
      const draw = (wantClear) => {
        for (let t = 0; t < 60; t++) {
          const p = ps[a + Math.floor(rng() * (b - a))];
          if (used.has(p.name)) continue;
          const g = p.games[Math.floor(rng() * p.games.length)];
          const key = g[F.d] + g[F.team];
          if (gids.has(key)) continue;
          if (wantClear != null && (statOf(g, stat) > line) !== wantClear) continue;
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
      const v = (x) => statOf(x.g, stat);
      const good = () => { const c = cards.filter((x) => v(x) > line); return c.length >= need && (need < 2 || new Set(c.map((x) => x.g[F.team])).size >= 2); };
      let guard = 0;
      while (!good() && guard++ < 12) {
        const non = cards.map((x, i) => [x, i]).filter(([x]) => !(v(x) > line));
        if (!non.length) break;
        const [old, i] = non[Math.floor(rng() * non.length)];
        used.delete(old.p.name); gids.delete(old.key);
        const d = draw(true);
        if (!d) { used.add(old.p.name); gids.add(old.key); continue; }
        used.add(d.p.name); gids.add(d.key); cards[i] = d;
      }
      const nClear = cards.filter((x) => v(x) > line).length;
      if (!good() || nClear > 8 || BOARD - nClear < 2) continue;
      return { line, rung, need, mode: "real", stat, diff: opt.diff, cards: cards.map((x) => { const c = card(data, x.p, x.g, stat); if (hr) c.hide = Math.floor(hr() * 3); return c; }) };
    }
    return null;
  }
  function makeSimBoard(data, rung, rng, opt) {
    const need = rung === 0 ? 2 : 1, stat = opt.stat, st = STATS[stat], df = DIFFS[opt.diff];
    const ps = data.byStat[stat];
    const lo0 = lowerBound(ps, st.anchor[0], stat), hi0 = lowerBound(ps, st.anchor[1] + 0.01, stat);
    if (hi0 - lo0 < 40) return null;
    const hr = hideRngFor(opt, rng);
    for (let attempt = 0; attempt < 300; attempt++) {
      const anchor = ps[lo0 + Math.floor(rng() * (hi0 - lo0))];
      const apr = profile(anchor), asc = scenario(data, anchor, rng);
      const dist = []; for (let i = 0; i < 200; i++) dist.push(simVal(simGame(data, apr, asc, rng, false), stat));
      dist.sort((x, y) => x - y);
      const line = clamp(dist[Math.floor(df.q * (dist.length - 1))] + 0.5, st.line[0], st.line[1]);
      const span = st.span * (attempt < 150 ? 1 : 1.6);
      const a = lowerBound(ps, line - span, stat), b = lowerBound(ps, line + span, stat);
      if (b - a < 40) continue;
      const used = new Set(), cards = [];
      for (let t = 0; t < 400 && cards.length < BOARD; t++) {
        const p = ps[a + Math.floor(rng() * (b - a))];
        if (used.has(p.name)) continue;
        used.add(p.name); cards.push(simCard(data, p, rng, stat, hr));
      }
      if (cards.length < BOARD) continue;
      const nClear = cards.filter((c) => c.val > line).length;
      if (!okClear(cards, line, need) || nClear > 8 || BOARD - nClear < 2) continue;
      return { line, rung, need, mode: "sim", stat, diff: opt.diff, cards };
    }
    return null;
  }

  // ---- replay steps (shared by both modes): each step adds v to the running total of the chosen stat
  const KIND_VAL = { "2": 2, "3": 3, ft: 1, reb: 1, ast: 1, miss: 0, ftm: 0 };
  function relevant(k, stat) {
    if (stat === "PTS") return k === "2" || k === "3" || k === "ft" || k === "miss" || k === "ftm";
    if (stat === "REB") return k === "reb";
    if (stat === "AST") return k === "ast";
    if (stat === "3PM") return k === "3";
    return k === "2" || k === "3" || k === "ft" || k === "reb" || k === "ast";
  }
  function stepValue(k, stat) { return stat === "3PM" ? (k === "3" ? 1 : 0) : KIND_VAL[k]; }
  function buildSteps(c) {
    const stat = c.stat || "PTS";
    if (c.mode === "sim") {
      let cum = 0, minute = 0;
      return c.events.filter((e) => relevant(e.k, stat)).map((e) => { const v = stepValue(e.k, stat); cum += v; minute = Math.max(1, Math.round(e.t)); return { k: e.k, v, pts: v, cum, minute }; });
    }
    const kinds = stat === "PTS" ? [["2", c.fgm - c.tpm], ["3", c.tpm], ["ft", c.ftm]]
      : stat === "REB" ? [["reb", c.reb]] : stat === "AST" ? [["ast", c.ast]] : stat === "3PM" ? [["3", c.tpm]]
      : [["2", c.fgm - c.tpm], ["3", c.tpm], ["ft", c.ftm], ["reb", c.reb], ["ast", c.ast]];
    const slots = [];
    kinds.forEach(([k, n], ki) => { for (let j = 0; j < n; j++) slots.push([(j + 0.5) / n, ki, k]); });
    slots.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
    let cum = 0;
    return slots.map(([, , k]) => { const v = stepValue(k, stat); cum += v; return { k, v, pts: v, cum }; });
  }
  function decideIndex(steps, line) {
    if (!steps.length) return -1;
    const i = steps.findIndex((s) => s.cum > line);
    return i >= 0 ? i : steps.length - 1;
  }
  // Skip moves a card up to the moment before its deciding step, never past it.
  function skipTo(shown, decide) { return decide < 0 || shown > decide ? shown : decide; }

  // ---- stats (two tallies, one per mode) and achievements
  const emptyTally = () => ({ runs: 0, bestRung: 0, bestScore: 0, cashN: 0, cashSum: 0, busts: 0, timeouts: 0, tops: 0, buckets: {}, recent: [] });
  function emptyStats() { return { v: 2, real: emptyTally(), sim: emptyTally(), set: Object.assign({}, DEFAULTS), streak: { cur: 0, best: 0 }, ach: {}, played: {} }; }
  function migrate(v) {
    const s = emptyStats();
    if (!v || typeof v !== "object") return s;
    if (v.v === 2) {
      s.real = Object.assign(emptyTally(), v.real); s.sim = Object.assign(emptyTally(), v.sim);
      s.set = Object.assign({}, DEFAULTS, v.set); s.streak = Object.assign({ cur: 0, best: 0 }, v.streak); s.ach = v.ach || {}; s.played = v.played || {};
    } else {   // v1 (real games only)
      s.real = Object.assign(emptyTally(), v, { v: undefined }); delete s.real.v; delete s.real.timerOn;
      s.set.timerOn = v.timerOn !== false;
      for (const k of Object.keys(s.real.buckets || {})) if (k.startsWith("ppg:")) { s.real.buckets["avg:" + k.slice(4)] = s.real.buckets[k]; delete s.real.buckets[k]; }
    }
    for (const t of [s.real, s.sim]) { t.buckets = t.buckets || {}; t.recent = t.recent || []; }
    if (!STATS[s.set.stat]) s.set.stat = "PTS"; if (!DIFFS[s.set.diff]) s.set.diff = "std"; if (s.set.mode !== "sim") s.set.mode = "real";
    return s;
  }
  function addBucket(tally, key, picked, hit, seenClear) {
    const b = tally.buckets[key] || (tally.buckets[key] = { seen: 0, clr: 0, pick: 0, hit: 0 });
    b.seen++; if (seenClear) b.clr++;
    if (picked) { b.pick++; if (hit) b.hit++; }
  }
  const ACHIEVEMENTS = [
    { id: "first", label: "First clear", note: "Clear any rung." },
    { id: "r3", label: "Rung 3", note: "Clear 3 rungs in one run." },
    { id: "r5", label: "Rung 5", note: "Clear 5 rungs in one run." },
    { id: "top", label: "Top of the ladder", note: "Clear all 7 rungs (100x)." },
    { id: "cash10", label: "Cool head", note: "Cash out at 10x or higher." },
    { id: "streak5", label: "Five in a row", note: "Clear 5 rungs in a row (across runs)." },
    { id: "hard", label: "Hard mode", note: "Clear a rung on Hard." },
    { id: "sim1", label: "Sim clear", note: "Clear a rung in Sim." },
    { id: "allstats", label: "All five stats", note: "Clear a rung on PTS, REB, AST, 3PM and PRA." },
    { id: "runs10", label: "Ten runs", note: "Finish 10 runs." },
  ];
  // after a replay finishes (ok = rung cleared) or a run ends; returns the ids unlocked just now
  function awards(stats, ev) {
    const got = [], today = new Date().toISOString().slice(0, 10);
    const give = (id) => { if (!stats.ach[id]) { stats.ach[id] = today; got.push(id); } };
    if (ev.type === "rung" && ev.ok) {
      give("first");
      if (ev.cleared >= 3) give("r3"); if (ev.cleared >= 5) give("r5"); if (ev.cleared >= 7) give("top");
      if (stats.streak.best >= 5) give("streak5");
      if (ev.diff === "hard") give("hard");
      if (ev.mode === "sim") give("sim1");
      stats.played[ev.stat] = (stats.played[ev.stat] || 0) + 1;
      if (STAT_IDS.every((s) => stats.played[s])) give("allstats");
    }
    if (ev.type === "cash" && ev.mult >= 10) give("cash10");
    if (ev.type === "run" && stats.real.runs + stats.sim.runs >= 10) give("runs10");
    return got;
  }

  const core = { LADDER, STAKE, PICK_SECONDS, BOARD, SHORT_BY, SIMS_PREVIEW, STATS, STAT_IDS, DIFFS, DEFAULTS, SIM, ACHIEVEMENTS, rngFrom, sfc32, cryptoRng, gauss, index, makeBoard,
    card, cleared, verdict, buckets, visibleBuckets, buildSteps, decideIndex, skipTo, emptyStats, migrate, addBucket, awards, BUCKET_LABEL, BUCKET_GROUPS, F,
    profile, scenario, simGame, simCard, simPct, ensurePct, simVal, statOf };
  if (typeof module !== "undefined" && module.exports) module.exports = core;
  if (!root || !root.document) return;

  // ------------------------------------------------------------------ UI (self-contained)
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ONE = (n) => (Number.isFinite(n) ? (Math.round(n * 10) / 10).toFixed(1) : "—");
  const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : "—");
  const mult = (m) => `${m}x`;
  const day = (iso) => { const d = new Date(`${iso}T12:00:00`); return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }); };
  const EVLABEL = { "2": "Two-pointer made", "3": "Three-pointer made", miss: "Missed shot", ft: "Free throw made", ftm: "Free throw missed", reb: "Rebound", ast: "Assist" };

  let host = null, el = null, data = null, loadState = "idle", loadMsg = "";
  let stats = null;
  const S = { screen: "home", run: null, sel: [], tick: null, rp: null, rpTimer: null, msg: "", statsMode: "real" };

  function loadStats() {
    try { const v = host.storage.get("stats"); stats = migrate(v ? JSON.parse(v) : null); } catch { stats = emptyStats(); }
  }
  function saveStats() { try { host.storage.set("stats", JSON.stringify(stats)); } catch { /* optional */ } }
  const set = () => stats.set;
  const tally = (mode) => stats[mode === "sim" ? "sim" : "real"];

  async function ensureData() {
    if (data || loadState === "loading") return;
    loadState = "loading"; loadMsg = ""; draw();
    try { data = index(await host.loadData()); loadState = "ready"; }
    catch (e) { loadState = "error"; loadMsg = String((e && e.message) || "The game data could not be loaded.").replace(/[A-Za-z0-9_]{30,}/g, "…"); }
    draw();
  }

  function newRun() {
    const s = set();
    const rg = Number.isFinite(root.__tbSeed) ? { rng: rngFrom(root.__tbSeed >>> 0), crypto: false } : cryptoRng();   // __tbSeed: tests only
    S.run = { rng: rg.rng, seeded: rg.crypto ? "crypto" : "fixed", opt: { mode: s.mode, stat: s.stat, diff: s.diff, timerOn: s.timerOn !== false, preview: !!s.preview && s.mode === "sim" },
      secs: DIFFS[s.diff].secs, rung: 0, bank: 0, score: 0, cleared: 0, picks: [], log: [], over: false, reason: "", newAch: [] };
    startRung();
  }
  function startRung() {
    const r = S.run;
    const board = makeBoard(data, r.rung, r.rng, r.opt);
    if (!board) { S.msg = "Could not build a fair board from the data."; S.screen = "home"; S.run = null; return draw(); }
    r.board = board; S.sel = []; S.screen = "pick";
    if (r.opt.preview) board.cards.forEach((c) => ensurePct(data, c, board.line));
    r.deadline = r.opt.timerOn ? Date.now() + r.secs * 1000 : null;
    startTick(); draw();
  }
  function startTick() {
    stopTick();
    if (!S.run || !S.run.deadline) return;
    S.tick = setInterval(() => {
      if (!S.run || S.screen !== "pick") return stopTick();
      const left = Math.max(0, S.run.deadline - Date.now());
      const bar = el && el.querySelector("#tb-bar"), txt = el && el.querySelector("#tb-time");
      if (bar) bar.style.width = `${(100 * left) / (S.run.secs * 1000)}%`;
      if (txt) txt.textContent = `${Math.ceil(left / 1000)}s`;
      if (left <= 0) timeUp();
    }, 200);
  }
  function stopTick() { if (S.tick) { clearInterval(S.tick); S.tick = null; } }
  function stopReplay() { if (S.rpTimer) { clearTimeout(S.rpTimer); S.rpTimer = null; } }
  function timeUp() {
    stopTick();
    const r = S.run; if (!r) return;
    r.over = true; r.reason = "time"; tally(r.opt.mode).timeouts++; stats.streak.cur = 0; finishRun(); S.screen = "end"; draw();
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
    cs.forEach((c) => ensurePct(data, c, line));
    S.rp = { cards: cs.map((c) => { const steps = buildSteps(c); return { c, steps, d: decideIndex(steps, line), shown: 0, landed: false }; }), done: false, skipped: false };
    S.screen = "replay"; draw(); playReplay();
  }
  function playReplay() {
    stopReplay();
    const rp = S.rp; if (!rp) return;
    const most = Math.max(...rp.cards.map((x) => x.steps.length), 1);
    const ms = Math.max(120, Math.min(480, Math.round(6000 / most)));
    const step = () => {
      for (const x of rp.cards) {
        if (x.landed) continue;
        if (x.d < 0) { x.landed = true; continue; }
        if (x.shown <= x.d) x.shown++;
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
    for (const x of rp.cards) if (!x.landed && x.d >= 0) x.shown = Math.max(x.shown, x.d);   // up to the deciding step, never past it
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
    const line = r.board.line, t = tally(r.opt.mode);
    const res = rp.cards.map((x) => verdict(x.c, line));
    r.score += rp.cards.reduce((s, x) => s + x.c.val, 0);
    const ok = res.every((v) => v === "cleared");
    // learning stats: every card on the board that you could read (seen) and your picks
    r.board.cards.forEach((c, i) => {
      const picked = r.picks.includes(i), clr = cleared(c, line);
      for (const k of visibleBuckets(c, line)) addBucket(t, k, picked, clr, clr);
    });
    r.log.push({ rung: r.rung + 1, line, picks: rp.cards.map((x, j) => ({ name: x.c.name, val: x.c.val, v: res[j] })), ok });
    if (ok) {
      r.cleared = r.rung + 1; r.bank = STAKE * LADDER[r.rung]; stats.streak.cur++; stats.streak.best = Math.max(stats.streak.best, stats.streak.cur);
    } else { stats.streak.cur = 0; }
    r.newAch.push(...awards(stats, { type: "rung", ok, cleared: r.cleared, diff: r.opt.diff, mode: r.opt.mode, stat: r.opt.stat }));
    if (ok) {
      if (r.rung + 1 >= LADDER.length) { r.over = true; r.reason = "top"; r.cashed = r.bank; t.tops++; t.cashN++; t.cashSum += r.bank; finishRun(); }
    } else { r.over = true; r.reason = "bust"; r.bank = 0; t.busts++; finishRun(); }
    saveStats();
    S.screen = "result"; draw();
  }
  function finishRun() {
    const r = S.run, t = tally(r.opt.mode);
    t.runs++;
    t.bestRung = Math.max(t.bestRung, r.cleared);
    r.newBest = r.score > t.bestScore;
    t.bestScore = Math.max(t.bestScore, r.score);
    t.recent.unshift({ at: new Date().toISOString().slice(0, 10), rung: r.cleared, score: r.score, end: r.reason, bank: r.reason === "cash" || r.reason === "top" ? r.cashed : 0, stat: r.opt.stat, diff: r.opt.diff });
    t.recent = t.recent.slice(0, 12);
    r.newAch.push(...awards(stats, { type: "run" }));
    if (r.reason === "top") r.newAch.push(...awards(stats, { type: "cash", mult: LADDER[r.cleared - 1] }));
    saveStats();
  }
  function cash() {
    const r = S.run; if (!r || r.over || S.screen !== "result") return;
    const t = tally(r.opt.mode);
    r.over = true; r.reason = "cash"; r.cashed = r.bank; t.cashN++; t.cashSum += r.bank;
    r.newAch.push(...awards(stats, { type: "cash", mult: LADDER[r.cleared - 1] }));
    finishRun(); S.screen = "end"; draw();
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
  const SIMNOTE = `<p class="tb-practice sim"><b>Simulated.</b> These games are generated from real player rates. They are not real games and the results are random.</p>`;
  const modeLabel = (o) => `${o.mode === "sim" ? "Sim" : "Real games"} · ${o.stat} · ${DIFFS[o.diff].label}`;
  function chipClass(kind, c) {
    if (kind === "pace") return c.paceRank <= 10 ? "up" : c.paceRank >= 21 ? "dn" : "";
    if (kind === "def") return c.defRank >= 21 ? "up" : c.defRank <= 10 ? "dn" : "";
    return c.min >= 36 ? "up" : c.min < 24 ? "dn" : "";
  }
  function hintTile(kind, c) {
    const idx = HINT_KIND.indexOf(kind);
    if (c.hide === idx) return `<span class="tb-h hid"><small>${kind === "pace" ? "Team pace" : kind === "def" ? "Opp defense" : "Minutes"}</small><b>?</b><i>hidden</i></span>`;
    if (kind === "pace") return `<span class="tb-h ${chipClass("pace", c)}"><small>Team pace</small><b>${c.paceRank <= 10 ? "Fast" : c.paceRank <= 20 ? "Avg" : "Slow"}</b><i>#${c.paceRank} of ${c.nTeams}</i></span>`;
    if (kind === "def") return `<span class="tb-h ${chipClass("def", c)}"><small>Opp defense</small><b>${c.defRank >= 21 ? "Weak" : c.defRank >= 11 ? "Avg" : "Strong"}</b><i>#${c.defRank} of ${c.nTeams}</i></span>`;
    return `<span class="tb-h ${chipClass("min", c)}"><small>Minutes</small><b>${c.min}</b><i>${c.mode === "sim" ? "projected" : "played"}</i></span>`;
  }
  function cardHtml(c, i, line, sel, locked, preview) {
    const st = STATS[c.stat];
    const sim = c.mode === "sim";
    return `<button type="button" class="tb-card ${sel ? "sel" : ""}" data-tb="pick" data-i="${i}" aria-pressed="${sel}" ${locked ? "disabled" : ""}>
      <span class="tb-name">${esc(c.name)}</span>
      <span class="tb-clues"><b>${ONE(c.avg)}</b> ${esc(st.avg)}<small>${esc(c.szn)}${c.partial ? " (to date)" : ""}${c.pos ? ` · ${esc(c.pos)}` : ""} · ${esc(c.team)}${sim ? ` · ${c.home ? "Home" : "Away"}` : ""}</small></span>
      <span class="tb-hints">${HINT_KIND.map((k) => hintTile(k, c)).join("")}</span>
      ${preview && sim && c.pct != null ? `<span class="tb-pv">Clears in <b>${c.pct}%</b> of ${SIMS_PREVIEW.toLocaleString()} sims</span>` : ""}</button>`;
  }
  function vHtml(v) { return `<span class="tb-v ${v}">${v === "cleared" ? "Line Cleared" : v === "short" ? "Just Short" : "Bust"}</span>`; }

  function seg(k, opts, cur) {
    return `<div class="tb-seg" role="group" aria-label="${esc(k)}">${opts.map(([v, label]) => `<button type="button" class="tb-sg ${cur === v ? "on" : ""}" data-tb="set" data-k="${k}" data-v="${esc(v)}" aria-pressed="${cur === v}">${esc(label)}</button>`).join("")}</div>`;
  }
  const diffNote = (s) => { const d = DIFFS[s.diff]; return `${d.label}: ${d.hints === 3 ? "all 3 hints" : "2 of 3 hints"} per card, ${d.secs}s timer, ${s.mode === "sim" ? `line at the ${Math.round(d.q * 100)}th percentile of the sim` : d.shift === 0 ? "line at the usual spot" : d.shift < 0 ? "line a notch lower (PTS and PRA)" : "line a notch higher (PTS and PRA)"}.`; };
  function homeView() {
    const s = set(), sim = s.mode === "sim", t = tally(s.mode), st = STATS[s.stat];
    const cover = data ? `${data.seasons.length} seasons (${esc(data.seasons[0])} to ${esc(data.seasons[data.seasons.length - 1])}) · ${data.nPlayers.toLocaleString()} players · ${data.nGames.toLocaleString()} real games` : "";
    const status = loadState === "loading" ? `<p class="tb-note">Loading the game data…</p>`
      : loadState === "error" ? `<p class="tb-note bad">${esc(loadMsg)}</p><button type="button" class="tb-btn ghost" data-tb="retry">Try again</button>` : "";
    const how = sim ? `
        <li>Each rung shows a ${esc(st.label)} line ending in .5 and 10 cards. Each card is a real player in a generated matchup: 3 hints (team pace, opponent defense, projected minutes) and clues (season ${esc(st.avg)}, season and position, home or away). The hints are the exact inputs to the simulation.</li>
        <li>Rung 1: pick 2 cards from different teams. Both must clear the line. Later rungs: pick 1.</li>
        <li>Lock in to watch the simulated game, shot by shot. Actual minutes vary from the projection (blowouts, foul trouble). Clear the rung to climb toward ${mult(LADDER[LADDER.length - 1])}, or cash out between rungs.</li>
        <li>The line comes from the sim's own distribution. Every board has at least 2 clearers (rung 1) or 1 (later rungs). Run score is the total ${esc(st.label)} your picks produced.</li>`
      : `
        <li>Each rung shows a ${esc(st.label)} line ending in .5 and 10 cards. Each card is one hidden real game with 3 hints about that game (team pace, opponent defense, minutes) and 2 clues (season ${esc(st.avg)}; season and position).</li>
        <li>Rung 1: pick 2 cards from different teams. Both must clear the line. Later rungs: pick 1.</li>
        <li>Lock in to reveal the date and opponent and replay the game. Clear the rung to climb toward ${mult(LADDER[LADDER.length - 1])}, or cash out between rungs.</li>
        <li>Every board has at least 2 clearers (rung 1) or 1 (later rungs). Run score is the real ${esc(st.label)} your picks produced.</li>`;
    const assume = sim ? `<details class="tb-det"><summary>How the sim works</summary>
        <p class="tb-note">Real inputs, from each player's saved box scores that season: minutes per game and how much they vary, shot attempts per minute, field-goal percentage, share of makes that were threes, free-throw attempts per minute and percentage, rebounds and assists per minute. The matchup scales attempts by pace and shooting by opponent defense (points allowed per 100 possessions), and applies the home and away scoring split measured across every game in the file (${data ? ONE(100 * (data.homeF - 1) * 2) : "—"}% between home and away).</p>
        <p class="tb-note">Assumptions our data does not measure: game margin spread (${SIM.MARGIN_SD} points), a blowout rest rule for starters when the margin passes ${SIM.BLOWOUT_AT}, and a ${Math.round(SIM.FOUL_P * 100)}% chance of foul trouble that cuts minutes. Shot zones and three-point attempts are not in our data, so threes are modeled as a share of made shots. Rest days are not modeled. Results are simulated, never real games.</p></details>` : "";
    return `<div class="tb-head"><h2>Throwback</h2><span class="tb-pill">Practice</span></div>
      <p class="tb-lead">${sim ? "Read generated matchups built from real player rates, then watch the game get simulated." : "Sharpen your reads on real games from the past. Every card is a real game with its date hidden."}</p>
      ${PRACTICE}
      <div class="tb-opt"><small>Mode</small>${seg("mode", [["real", "Real games"], ["sim", "Sim"]], s.mode)}</div>
      <div class="tb-opt"><small>Stat</small>${seg("stat", STAT_IDS.map((x) => [x, x]), s.stat)}</div>
      <div class="tb-opt"><small>Difficulty</small>${seg("diff", Object.keys(DIFFS).map((k) => [k, DIFFS[k].label]), s.diff)}<p class="tb-note">${esc(diffNote(s))}</p></div>
      <ol class="tb-how">${how}</ol>
      ${assume}
      ${status}
      <label class="tb-toggle"><input type="checkbox" data-tb="timer" ${s.timerOn !== false ? "checked" : ""}> <span>Pick timer: ${DIFFS[s.diff].secs}s per rung. If it runs out, the run ends.</span></label>
      ${sim ? `<label class="tb-toggle"><input type="checkbox" data-tb="preview" ${s.preview ? "checked" : ""}> <span>Sim preview (learning aid): show how often each card's matchup clears in ${SIMS_PREVIEW.toLocaleString()} sims before you lock in.</span></label>` : ""}
      <div class="tb-actions"><button type="button" class="tb-btn primary" data-tb="start" ${data ? "" : "disabled"}>Start a run</button>
        <button type="button" class="tb-btn ghost" data-tb="stats">My stats</button></div>
      ${S.msg ? `<p class="tb-note bad">${esc(S.msg)}</p>` : ""}
      <div class="tb-tiles"><div><small>Runs</small><b>${t.runs}</b></div><div><small>Best rung</small><b>${t.bestRung ? `${t.bestRung} · ${mult(LADDER[t.bestRung - 1])}` : "—"}</b></div>
        <div><small>Best run score</small><b>${t.bestScore || "—"}</b></div><div><small>Clear streak</small><b>${stats.streak.cur} · best ${stats.streak.best}</b></div></div>
      ${cover ? `<p class="tb-note">${cover}. Regular season only. Hints come from box scores; pace is a possession estimate (shots, free throws, turnovers) ranked among the league's teams.</p>` : ""}`;
  }
  function pickView() {
    const r = S.run, b = r.board;
    const left = r.deadline ? Math.max(0, r.deadline - Date.now()) : null;
    const n = S.sel.length, st = STATS[r.opt.stat];
    return `<div class="tb-top"><div><small>Rung ${r.rung + 1} of ${LADDER.length}</small><b>${mult(LADDER[r.rung])}</b></div>
        <div class="tb-line"><small>${esc(st.label)} line</small><b>${b.line}</b></div>
        <div class="tb-bankc"><small>Banked</small><b>${r.bank ? `${r.bank} pts` : "—"}</b></div></div>
      ${ladder(r)}
      <div class="tb-modebar"><span class="tb-pill ${r.opt.mode === "sim" ? "sim" : ""}">${esc(modeLabel(r.opt))}</span>${r.opt.mode === "sim" ? `<span class="tb-pill sim">Simulated matchups</span>` : ""}</div>
      ${left == null ? `<div class="tb-timer off">Timer off</div>` : `<div class="tb-timer"><div id="tb-bar" style="width:${(100 * left) / (r.secs * 1000)}%"></div><span id="tb-time">${Math.ceil(left / 1000)}s</span></div>`}
      <p class="tb-ask">${b.need === 2 ? `Pick <b>2</b> cards from different teams. Both must score more than the line.` : `Pick <b>1</b> card that scores more than the line.`}</p>
      <div class="tb-grid">${b.cards.map((c, i) => cardHtml(c, i, b.line, S.sel.includes(i), false, r.opt.preview)).join("")}</div>
      ${S.msg ? `<p class="tb-note bad">${esc(S.msg)}</p>` : ""}
      <div class="tb-dock"><button type="button" class="tb-btn primary" data-tb="lock" ${n === b.need ? "" : "disabled"}>Lock in (${n}/${b.need})</button></div>
      ${r.opt.mode === "sim" ? SIMNOTE : ""}`;
  }
  function boxHtml(x) {
    const c = x.c, stat = c.stat, sim = c.mode === "sim";
    const shown = x.steps.slice(0, x.shown), n = (k) => shown.filter((s) => s.k === k).length;
    const final = x.shown >= x.steps.length;
    const fgm = n("2") + n("3"), fga = fgm + n("miss"), tpm = n("3"), ftm = n("ft"), fta = ftm + n("ftm"), reb = n("reb"), ast = n("ast");
    const b = (v, label) => `<span><b>${v}</b> ${label}</span>`;
    let out = "";
    if (stat === "PTS") out = sim ? b(`${fgm}/${fga}`, "FG") + b(tpm, "3PM") + b(`${ftm}/${fta}`, "FT") : b(`${fgm}${final ? `/${c.fga}` : ""}`, "FG") + b(tpm, "3PM") + b(`${ftm}${final ? `/${c.fta}` : ""}`, "FT");
    else if (stat === "REB") out = b(reb, "REB"); else if (stat === "AST") out = b(ast, "AST"); else if (stat === "3PM") out = b(tpm, "3PM");
    else out = b(2 * (fgm - tpm) + 3 * tpm + ftm, "PTS") + b(reb, "REB") + b(ast, "AST");
    if (final) {
      if (stat === "PTS") out += b(c.reb, "REB") + b(c.ast, "AST");
      out += b(sim ? c.played : c.min, "MIN");
    }
    return `<div class="tb-box">${out}</div>`;
  }
  function replayCard(x, line) {
    const shown = x.steps.slice(0, x.shown);
    const cum = shown.length ? shown[shown.length - 1].cum : 0;
    const final = x.shown >= x.steps.length;
    const c = x.c, sim = c.mode === "sim", st = STATS[c.stat];
    const hot = x.landed && !final;
    const pctBar = Math.min(100, (100 * cum) / (line * 1.4));
    const last = shown.length ? shown[shown.length - 1] : null;
    const head = sim ? `<b>${esc(c.name)}</b><small><span class="tb-sim-badge">Simulated</span> ${c.home ? "Home" : "Away"} · projected ${c.min} min${final || x.landed ? ` · played ${c.played}${c.note ? ` (${esc(c.note)})` : ""}` : ""}</small>`
      : `<b>${esc(c.name)}</b><small>${esc(day(c.d))} · ${c.home ? "vs" : "at"} ${esc(c.opp)}</small>`;
    return `<div class="tb-rp ${hot ? "hot" : ""}"><div class="tb-rph">${head}</div>
      <div class="tb-big ${cum > line ? "over" : ""}">${cum}<small>${esc(st.label.toLowerCase())}</small></div>
      <div class="tb-meter"><i style="width:${pctBar}%"></i><u style="left:${(100 * line) / (line * 1.4)}%"></u></div>
      ${sim ? `<div class="tb-ev">${last ? `Min ${last.minute || ""} · ${esc(EVLABEL[last.k] || "")}` : "Tip-off"}</div>` : ""}
      ${boxHtml(x)}
      ${x.landed ? `<div class="tb-verdict">${vHtml(verdict(c, line))}${sim && c.pct != null ? `<small>Clears in ${c.pct}% of ${SIMS_PREVIEW.toLocaleString()} sims</small>` : ""}</div>` : ""}</div>`;
  }
  function replayView() {
    const r = S.run, rp = S.rp, line = r.board.line, st = STATS[r.opt.stat];
    return `<div class="tb-top"><div><small>Rung ${r.rung + 1}</small><b>${mult(LADDER[r.rung])}</b></div><div class="tb-line"><small>${esc(st.label)} line</small><b>${line}</b></div>
        <div class="tb-bankc"><small>Banked</small><b>${r.bank ? `${r.bank} pts` : "—"}</b></div></div>
      ${ladder(r)}
      <div class="tb-rps">${rp.cards.map((x) => replayCard(x, line)).join("")}</div>
      <p class="tb-note">${r.opt.mode === "sim" ? "Simulated game, shot by shot. It is random: this exact game was generated for this card and is not a real game." : "Replay builds the real final box line bucket by bucket. Our data has no play-by-play, so the order is not the order they happened."}</p>
      <div class="tb-dock"><button type="button" class="tb-btn ghost" data-tb="skip" ${rp.cards.every((x) => x.landed) ? "disabled" : ""}>Skip to the deciding moment</button></div>`;
  }
  function reviewHtml(r) {
    const b = r.board, line = b.line, sim = r.opt.mode === "sim";
    return `<h3 class="tb-h3">The whole board</h3><div class="tb-review">${b.cards.map((c, i) => {
      const v = verdict(c, line), mine = r.picks.includes(i);
      if (sim) ensurePct(data, c, line);
      const sub = sim ? `Simulated · ${c.home ? "home" : "away"} · ${c.played} min${c.note ? ` (${esc(c.note)})` : ""} · ${esc(c.szn)}${c.pct != null ? ` · ${c.pct}% of sims clear` : ""}`
        : `${esc(day(c.d))} · ${c.home ? "vs" : "at"} ${esc(c.opp)} · ${c.min} min · ${esc(c.szn)}`;
      return `<div class="tb-rv ${mine ? "mine" : ""}"><span><b>${esc(c.name)}</b>${mine ? " <em>your pick</em>" : ""}<small>${sub}</small></span><span class="tb-rvp"><b>${c.val}</b> ${vHtml(v)}</span></div>`;
    }).join("")}</div>`;
  }
  function resultView() {
    const r = S.run, last = r.log[r.log.length - 1], st = STATS[r.opt.stat];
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
    return `<div class="tb-top"><div><small>Rung ${last.rung}</small><b>${mult(LADDER[last.rung - 1])}</b></div><div class="tb-line"><small>${esc(st.label)} line</small><b>${last.line}</b></div>
        <div class="tb-bankc"><small>Run score</small><b>${r.score}</b></div></div>
      <div class="tb-modebar"><span class="tb-pill ${r.opt.mode === "sim" ? "sim" : ""}">${esc(modeLabel(r.opt))}</span>${r.opt.mode === "sim" ? `<span class="tb-pill sim">Simulated, not real games</span>` : ""}</div>
      <div class="tb-picks">${last.picks.map((p) => `<div class="tb-pk"><b>${esc(p.name)}</b><span>${p.val} ${esc(st.label.toLowerCase())}</span>${vHtml(p.v)}</div>`).join("")}</div>
      ${body}
      ${r.over ? `<div class="tb-actions"><button type="button" class="tb-btn primary" data-tb="end">See run summary</button></div>` : ""}
      ${reviewHtml(r)}${r.opt.mode === "sim" ? SIMNOTE : ""}${PRACTICE}`;
  }
  const achLabel = (id) => (ACHIEVEMENTS.find((a) => a.id === id) || { label: id }).label;
  function endView() {
    const r = S.run, t = tally(r.opt.mode), st = STATS[r.opt.stat];
    const why = r.reason === "time" ? "Time ran out on the pick." : r.reason === "bust" ? "A pick missed the line." : r.reason === "cash" ? "You cashed out." : "You topped the ladder.";
    return `<div class="tb-head"><h2>Run summary</h2><span class="tb-pill ${r.opt.mode === "sim" ? "sim" : ""}">${esc(modeLabel(r.opt))}</span></div>
      <div class="tb-banner ${r.reason === "cash" || r.reason === "top" ? "good" : "bad"}"><b>${why}</b><span>${r.reason === "cash" || r.reason === "top" ? `${r.cashed} practice pts cashed out at ${mult(LADDER[r.cleared - 1])}` : "Nothing banked"}</span></div>
      <div class="tb-tiles"><div><small>Run score</small><b>${r.score}</b></div><div><small>Rungs cleared</small><b>${r.cleared}</b></div><div><small>Personal best</small><b>${t.bestScore}</b></div><div><small>Clear streak</small><b>${stats.streak.cur} · best ${stats.streak.best}</b></div></div>
      ${r.newBest && r.score > 0 ? `<p class="tb-note good">New personal best run score.</p>` : ""}
      ${r.newAch.length ? `<p class="tb-note good">New achievement${r.newAch.length > 1 ? "s" : ""}: ${r.newAch.map((id) => `<b>${esc(achLabel(id))}</b>`).join(", ")}</p>` : ""}
      <p class="tb-note">Run score = the total ${esc(st.label)} your picks produced across the rungs you played${r.opt.mode === "sim" ? " (simulated)" : ""}.</p>
      <div class="tb-actions"><button type="button" class="tb-btn primary" data-tb="start">New run</button><button type="button" class="tb-btn ghost" data-tb="stats">My stats</button>
        <button type="button" class="tb-btn ghost" data-tb="home">Back</button></div>${r.opt.mode === "sim" ? SIMNOTE : ""}${PRACTICE}`;
  }
  function statsView() {
    const mode = S.statsMode, s = tally(mode);
    const avg = s.cashN ? Math.round(s.cashSum / s.cashN) : null;
    const rows = BUCKET_GROUPS.map(([title, keys]) => `<h3 class="tb-h3">${title}</h3><table class="tb-table"><thead><tr><th>Hint</th><th>Cleared when shown</th><th>Your picks</th></tr></thead><tbody>${keys.map((k) => {
      const b = s.buckets[k] || { seen: 0, clr: 0, pick: 0, hit: 0 };
      return `<tr><td>${BUCKET_LABEL[k]}</td><td>${b.seen ? `${b.clr}/${b.seen} · ${pct(b.clr, b.seen)}` : "—"}</td><td>${b.pick ? `${b.hit}/${b.pick} · ${pct(b.hit, b.pick)}` : "—"}</td></tr>`;
    }).join("")}</tbody></table>`).join("");
    const ach = ACHIEVEMENTS.map((a) => `<div class="tb-ach ${stats.ach[a.id] ? "got" : ""}"><b>${esc(a.label)}</b><small>${stats.ach[a.id] ? `Unlocked ${esc(stats.ach[a.id])}` : esc(a.note)}</small></div>`).join("");
    return `<div class="tb-head"><h2>My stats</h2><span class="tb-pill">This device</span></div>
      ${seg("smode", [["real", "Real games"], ["sim", "Sim"]], mode).replace(/data-tb="set" data-k="smode"/g, 'data-tb="smode"')}
      <div class="tb-tiles"><div><small>Runs</small><b>${s.runs}</b></div><div><small>Best rung</small><b>${s.bestRung ? `${s.bestRung} · ${mult(LADDER[s.bestRung - 1])}` : "—"}</b></div>
        <div><small>Avg cash-out</small><b>${avg == null ? "—" : `${avg} pts`}</b></div><div><small>Best run score</small><b>${s.bestScore || "—"}</b></div>
        <div><small>Cash-outs</small><b>${s.cashN}</b></div><div><small>Busts · timeouts</small><b>${s.busts} · ${s.timeouts}</b></div>
        <div><small>Clear streak</small><b>${stats.streak.cur}</b></div><div><small>Best streak</small><b>${stats.streak.best}</b></div></div>
      <p class="tb-note">${mode === "sim" ? "Sim tallies are separate from Real games. " : ""}"Cleared when shown" counts every card that appeared on a board you finished (only hints you could read), so it shows which hints really matter. "Your picks" is how your own choices did. Small samples are noise.</p>
      ${rows}
      ${s.recent.length ? `<h3 class="tb-h3">Recent runs</h3><table class="tb-table"><thead><tr><th>Day</th><th>Stat</th><th>Rungs</th><th>Score</th><th>Ended</th></tr></thead><tbody>${s.recent.map((x) => `<tr><td>${esc(x.at)}</td><td>${esc(x.stat || "PTS")}</td><td>${x.rung}</td><td>${x.score}</td><td>${x.end === "cash" ? `cashed ${x.bank}` : x.end === "top" ? `top ${x.bank}` : x.end === "time" ? "time up" : "bust"}</td></tr>`).join("")}</tbody></table>` : ""}
      <h3 class="tb-h3">Achievements</h3><div class="tb-achs">${ach}</div>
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
    if (a === "timer") { set().timerOn = t.checked; saveStats(); return draw(); }
    if (a === "preview") { set().preview = t.checked; saveStats(); return; }
    if (a === "set") { set()[t.dataset.k] = t.dataset.v; saveStats(); S.msg = ""; return draw(); }
    if (a === "smode") { S.statsMode = t.dataset.v === "sim" ? "sim" : "real"; return draw(); }
    if (a === "pick") return pick(Number(t.dataset.i));
    if (a === "lock") return lock();
    if (a === "skip") return skip();
    if (a === "climb") return climb();
    if (a === "cash") return cash();
    if (a === "end") { S.screen = "end"; return draw(); }
    if (a === "start") { if (!data) return; return newRun(); }
    if (a === "retry") { loadState = "idle"; return ensureData(); }
    if (a === "stats") { S.screen = "stats"; S.statsMode = S.run ? S.run.opt.mode : set().mode; return draw(); }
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
