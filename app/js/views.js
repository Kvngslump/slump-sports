/* Extra phone screens: Top Picks, Game Lines, Line movement.
   Each screen reads only the feed. Missing values show "—" or "data unavailable". Analysis only. */
"use strict";
(function () {
  const L = window.Lib;
  const UNAV = "data unavailable";
  const GAME_STATS = new Set(["SPREAD", "GAME_TOTAL", "TEAM_TOTAL"]);
  const vs = (() => { try { return JSON.parse(localStorage.getItem("slump.views") || "{}"); } catch { return {}; } })();
  const v = {
    tpSport: vs.tpSport || "All", tpMin: [75, 85, 90].includes(vs.tpMin) ? vs.tpMin : 75, tpEv: !!vs.tpEv,
    glSport: vs.glSport || "", lmSport: vs.lmSport || "", lmShow: 40, open: new Set(),
  };
  const save = () => { try { localStorage.setItem("slump.views", JSON.stringify({ tpSport: v.tpSport, tpMin: v.tpMin, tpEv: v.tpEv, glSport: v.glSport, lmSport: v.lmSport })); } catch { /* optional */ } };
  const chip = (attr, val, on, label) => `<button type="button" class="chip ${on ? "on" : ""}" ${attr}="${L.esc(val)}">${L.esc(label)}</button>`;
  const cls = (p) => { const g = L.guard(p); return g == null ? "" : g >= 0.55 ? "good" : g <= 0.45 ? "bad" : ""; };
  function sportsIn(list) { return L.ENABLED_SPORTS.filter((s) => list.some((x) => x.sport === s)); }
  function realPrice(s) { return s && L.num(s.price) != null && s.price_label ? s.price_label : null; }

  // ---------------- Top Picks ----------------
  function topPicks(feed) {
    const out = [];
    for (const p of feed.props || []) {
      if (GAME_STATS.has(p.stat)) continue;
      if (v.tpSport !== "All" && p.sport !== v.tpSport) continue;
      for (const side of ["over", "under"]) {
        const s = p.sides && p.sides[side];
        if (!s || L.num(s.score) == null || s.score < v.tpMin) continue;
        if (v.tpEv && !(L.num(s.ev) != null && s.ev > 0 && realPrice(s))) continue;
        out.push({ p, side, s });
      }
    }
    out.sort((a, b) => b.s.score - a.s.score || (L.guard(b.s.prob) || 0) - (L.guard(a.s.prob) || 0));
    // One pick per player keeps the list varied; the player page has the rest.
    const seen = new Set();
    return out.filter((x) => { const k = L.playerKeyOf(x.p); if (seen.has(k)) return false; seen.add(k); return true; });
  }
  function renderTopPicks(app) {
    const feed = app.state.feed;
    const all = (feed.props || []).filter((p) => !GAME_STATS.has(p.stat));
    const rows = topPicks(feed);
    const inSlip = (id, side) => app.state.slip.some((l) => l.propId === id && l.side === side);
    return `<div class="page-head"><h2>Top Picks</h2><span class="pill">unproven</span></div>
      <p class="page-sub">Highest-scoring side per player across today's board. Score is the app's grade, not a promise. Hit % is guarded 5–85%.</p>
      <div class="chips">${["All", ...sportsIn(all)].map((s) => chip("data-tp-sport", s, v.tpSport === s, s)).join("")}</div>
      <div class="chips">${[75, 85, 90].map((n) => chip("data-tp-min", n, v.tpMin === n, `Score ${n}+`)).join("")}
        ${chip("data-tp-ev", "1", v.tpEv, "+EV with a real price")}</div>
      <p class="sub">${rows.length} picks</p>
      ${rows.length ? `<div class="list">${rows.slice(0, 60).map(({ p, side, s }) => {
        const v = app.viewOf ? app.viewOf(p, side) : { line: p.line, s };
        const sv = v.s || s;
        const price = realPrice(sv);
        const on = app.state.slip.some((l) => l.propId === p.id && l.side === side && Math.abs((L.num(l.line) ?? p.line) - v.line) < 1e-9);
        return `<div class="row-card">
          <button type="button" class="row-main" data-open-player="${L.esc(L.playerKeyOf(p))}">
            <span class="rc-score">${L.esc(sv.score)}</span>
            <span class="rc-txt"><b>${L.esc(p.player)}</b>
              <span>${L.esc(L.sideLabel(side))} ${L.esc(L.fmt(v.line))} ${L.esc(L.statShort(p.stat))} · ${L.esc(p.sport)} · ${L.esc(p.game || "")}</span>
              <span>hit <b class="${cls(sv.prob)}">${L.esc(L.pct(L.guard(sv.prob), 0))}</b> guarded${sv.grade ? " · " + L.esc(sv.grade) : ""}${price ? ` · ${L.esc(price)}` : ""}${price && L.num(sv.ev) != null ? ` · EV <b class="${sv.ev >= 0 ? "good" : "bad"}">${sv.ev >= 0 ? "+" : ""}${(sv.ev * 100).toFixed(0)}%</b>` : ""}</span></span>
          </button>
          <button type="button" class="row-add ${on ? "on" : ""}" data-toggle-leg="${L.esc(p.id)}|${side}" aria-label="${on ? "Remove from slip" : "Add to slip"}">${on ? "✓" : "+"}</button>
        </div>`;
      }).join("")}</div>` : `<div class="empty"><b>No picks at this score</b>Try a lower minimum score${v.tpEv ? " or turn off +EV" : ""}.</div>`}`;
  }

  // ---------------- Game Lines ----------------
  function teamBadge(t) {
    if (!t) return `<span class="tb">—</span>`;
    const logo = t.logo && /^https:\/\/a\.espncdn\.com\//.test(t.logo) ? t.logo : "";
    return `<span class="tb" style="background:${L.esc(L.hex(t.color))}">${logo ? `<img src="${L.esc(logo)}" alt="" loading="lazy" onerror="this.remove()">` : ""}<b>${L.esc(t.abbr || "?")}</b></span>`;
  }
  function amer(v0) { return L.num(v0) == null ? "—" : `${v0 > 0 ? "+" : ""}${Math.round(v0)}`; }
  function signed(v0) { return L.num(v0) == null ? "—" : `${v0 > 0 ? "+" : ""}${L.fmt(v0)}`; }
  function bookLines(feed, g) {
    return (feed.props || []).filter((p) => GAME_STATS.has(p.stat) && p.sport === g.sport && p.game === g.game);
  }
  function glChips(app, g) {
    const o = g.odds || {};
    const on = (m, sd) => (app.state.slip || []).some((l) => l.gl === g.id && l.market === m && l.side === sd);
    const chips = [];
    const add = (m, sd, label) => chips.push(`<button type="button" class="chip ${on(m, sd) ? "on" : ""}" data-toggle-gl="${L.esc(g.id)}|${m}|${sd}" aria-pressed="${on(m, sd)}">${on(m, sd) ? "✓ " : "+ "}${L.esc(label)}</button>`);
    const sh = L.num(o.spread_home);
    if (sh != null) { add("spread", "away", `${g.away} ${signed(-sh)}`); add("spread", "home", `${g.home} ${signed(sh)}`); }
    if (L.num(o.total) != null) { add("total", "over", `Over ${o.total}`); add("total", "under", `Under ${o.total}`); }
    if (L.num(o.ml_away) != null) add("ml", "away", `${g.away} ML ${signed(o.ml_away)}`);
    if (L.num(o.ml_home) != null) add("ml", "home", `${g.home} ML ${signed(o.ml_home)}`);
    return chips.length ? `<h4 class="lab-h">Add a game line to your slip</h4><div class="gl-add">${chips.join("")}</div><p class="note" style="margin:0 0 8px">Game legs carry no chance in the slip summary. You type the payout your app shows.</p>` : "";
  }
  function gameCard(feed, g, app) {
    const t = g.teams || {};
    const o = g.odds || {};
    const sc = g.script || {};
    const pr = sc.probs || {};
    const open = v.open.has(g.id);
    const tt = g.team_total || {};
    const l10 = (x) => (x && L.num(x.n) && x.n > 0 ? `${x.hits}/${x.n} over ${L.fmt(x.line)} L10` : "—");
    const model = g.model_ok && sc.bottom ? `${L.esc(sc.bottom.label)} · <b class="${cls(sc.bottom.prob)}">${L.esc(L.pct(L.guard(sc.bottom.prob), 0))}</b> guarded` : UNAV;
    const lines = bookLines(feed, g);
    const live = g.espn && g.espn.state === "in" ? `<span class="pill" style="color:#22c55e;border-color:#22c55e">Live</span>` : "";
    const scoreTxt = g.espn && ["in", "post"].includes(g.espn.state) && t.home && t.away ? ` · ${L.esc(t.away.score ?? "—")}–${L.esc(t.home.score ?? "—")}` : "";
    return `<article class="game">
      <button type="button" class="game-head" data-gl-open="${L.esc(g.id)}" aria-expanded="${open}">
        <span class="teams">${teamBadge(t.away)}<span class="at">@</span>${teamBadge(t.home)}</span>
        <span class="gh-txt"><b>${L.esc(g.game)}</b><small>${L.esc(L.etTime(g.start) || "time —")}${g.espn && g.espn.detail && g.espn.state !== "pre" ? " · " + L.esc(g.espn.detail) : ""}${scoreTxt}</small></span>
        ${live}<span class="mi-go">${open ? "▾" : "▸"}</span>
      </button>
      <div class="kv">
        <div><span>Spread</span><b>${L.esc(o.details || "—")}</b></div>
        <div><span>Total</span><b>${L.esc(L.fmt(o.total))}</b></div>
        <div><span>ML ${L.esc((t.away || {}).abbr || "away")}/${L.esc((t.home || {}).abbr || "home")}</span><b>${L.esc(amer(o.ml_away))} / ${L.esc(amer(o.ml_home))}</b></div>
      </div>
      <div class="gm-model">Game model: ${model}</div>
      ${open ? `<div class="game-more">
        <div class="actions" style="padding:0 0 8px"><button type="button" class="ghost" data-grok-copy="game" data-grok-id="${L.esc(g.id)}">Copy for Grok Bot</button></div>
        ${o.sources ? `<p class="note" style="margin:0 0 8px">Odds: ${L.esc(L.text(o.sources))}${o.close ? " · closing" : ""}</p>` : ""}
        ${g.model_ok && pr && Object.keys(pr).length ? `<div class="kv kv3">
          <div><span>${L.esc((t.home || {}).abbr || "Home")} cover</span><b class="${cls(pr.home_cover)}">${L.esc(L.pct(L.guard(pr.home_cover), 0))}</b></div>
          <div><span>Over ${L.esc(L.fmt(o.total))}</span><b class="${cls(pr.over)}">${L.esc(L.pct(L.guard(pr.over), 0))}</b></div>
          <div><span>${L.esc((t.home || {}).abbr || "Home")} win</span><b class="${cls(pr.home_win)}">${L.esc(L.pct(L.guard(pr.home_win), 0))}</b></div>
          <div><span>Proj ${L.esc((t.away || {}).abbr || "away")}</span><b>${L.esc(L.fmt(sc.mean_away))}</b></div>
          <div><span>Proj ${L.esc((t.home || {}).abbr || "home")}</span><b>${L.esc(L.fmt(sc.mean_home))}</b></div>
          <div><span>Unproven</span><b>5–85%</b></div></div>` : `<p class="note">Game model: ${UNAV} for this game.</p>`}
        <div class="kv"><div><span>${L.esc((t.away || {}).abbr || "Away")} team total</span><b>${L.esc(L.fmt(tt.away_line))}</b><small>${L.esc(l10(tt.away_l10))}</small></div>
          <div><span>${L.esc((t.home || {}).abbr || "Home")} team total</span><b>${L.esc(L.fmt(tt.home_line))}</b><small>${L.esc(l10(tt.home_l10))}</small></div></div>
        ${glChips(app, g)}
        ${lines.length ? `<h4 class="lab-h">Book lines on the board</h4><div class="log"><table><thead><tr><th>Line</th><th>Over</th><th>Under</th></tr></thead><tbody>
          ${lines.map((p) => `<tr><td>${L.esc(p.player)} ${L.esc(p.stat === "SPREAD" ? signed(p.line) : L.fmt(p.line))}<br><small style="color:var(--dim)">${L.esc(p.stat_name || p.stat)} · ${L.esc(p.line_source || "—")}</small></td>
            <td>${L.esc(amer(p.sides && p.sides.over && p.sides.over.price))}</td><td>${L.esc(amer(p.sides && p.sides.under && p.sides.under.price))}</td></tr>`).join("")}</tbody></table></div>` : ""}
        ${L.gameNotes(feed, g).length ? `<h4 class="lab-h">Game notes</h4>${L.gameNotes(feed, g).map((x) => `<p class="prop-why">${L.esc(x)}</p>`).join("")}` : ""}
        ${g.weather ? `<p class="note">Weather: ${L.esc(L.text(g.weather))}</p>` : ""}
      </div>` : ""}
    </article>`;
  }
  function renderGames(app) {
    const feed = app.state.feed;
    const games = (feed.games || []).slice().sort((a, b) => String(a.start || "").localeCompare(String(b.start || "")));
    const sports = sportsIn(games);
    if (!v.glSport || !sports.includes(v.glSport)) v.glSport = sports.includes(app.state.sport) ? app.state.sport : sports[0] || "";
    const list = games.filter((g) => g.sport === v.glSport);
    return `<div class="page-head"><h2>Game Lines</h2><span class="pill">unproven</span></div>
      <p class="page-sub">Spread, total and moneyline from the feed's odds. Game-model chances are guarded 5–85% and have not beaten the market. Tap a game for details.</p>
      <div class="chips">${(sports.length ? sports : L.ENABLED_SPORTS).map((s) => chip("data-gl-sport", s, v.glSport === s, s)).join("")}</div>
      ${list.length ? list.map((g) => gameCard(feed, g, app)).join("") : `<div class="empty"><b>No ${L.esc(v.glSport || "")} games on this board</b>${UNAV}.</div>`}`;
  }

  // ---------------- Line movement ----------------
  function spark(hist) {
    const pts = (hist || []).map((h) => L.num(h[1])).filter((x) => x != null);
    if (pts.length < 2) return "";
    const W = 90, H = 28, min = Math.min(...pts), max = Math.max(...pts), rng = max - min || 1;
    const d = pts.map((y, i) => `${(i / (pts.length - 1)) * W},${H - 3 - ((y - min) / rng) * (H - 6)}`).join(" ");
    return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><polyline points="${d}" fill="none" stroke="#3b82f6" stroke-width="1.6"/></svg>`;
  }
  // Ported from desktop linemoves.js (mirrors engine/line_moves.py): score = 10 × move toward the side
  // + 100 × (Pinnacle no-vig − our implied) when both prices are real. Used only for sports the feed's
  // ranked rows don't cover.
  function moveAgainst(side, a, b) {
    if (L.num(a) == null || L.num(b) == null) return null;
    return side === "over" ? b - a : side === "under" ? a - b : null;
  }
  function rankFromProps(props) {
    const rows = [];
    for (const p of props || []) {
      const m = p.move || {};
      if (L.num(m.open) == null || L.num(m.now) == null || GAME_STATS.has(p.stat)) continue;
      for (const side of ["over", "under"]) {
        const s = (p.sides || {})[side];
        if (!s) continue;
        const e = s.edge || {};
        const mv = moveAgainst(side, m.open, m.now);
        const pin = L.num(s.fair ?? e.fair ?? e.pin_fair), our = L.num(s.implied);
        const gap = pin != null && our != null ? pin - our : null;
        if (mv == null && gap == null) continue;
        const flags = [];
        if (Math.abs(m.now - m.open) >= 1) flags.push("steep");
        if (m.fast) flags.push("fast");
        if (L.num(e.sharp_line) != null && Math.abs(e.sharp_line - p.line) >= 0.5) flags.push("across_books");
        rows.push({ id: p.id, sport: p.sport, player: p.player, stat: p.stat, team: p.team, opp: p.opp, side, line: p.line,
          open: m.open, now: m.now, moves: m.moves || 0, hist: m.hist || [], last_seen: m.last_seen, flags,
          score: Math.round(((mv != null ? 10 * mv : 0) + (gap != null ? 100 * gap : 0)) * 100) / 100 });
      }
    }
    return rows;
  }
  function moveRows(feed) {
    const lm = feed.line_moves;
    const ranked = lm && Array.isArray(lm.rows) ? lm.rows : [];
    const covered = new Set(ranked.map((r) => r.sport));
    const extra = rankFromProps((feed.props || []).filter((p) => !covered.has(p.sport)));
    return ranked.concat(extra).sort((a, b) => (b.score ?? -1e9) - (a.score ?? -1e9));
  }
  function seenStamp(s) {
    if (!s) return "—";
    const iso = /T\d\d:\d\dZ$/.test(s) ? s.replace(/Z$/, ":00Z") : s;
    return L.etStamp(iso);
  }
  function renderMoves(app) {
    const feed = app.state.feed;
    const rows0 = moveRows(feed).filter((r) => L.sportEnabled(r.sport) && !L.isPaused(r));
    const sports = sportsIn(rows0);
    if (!v.lmSport || !sports.includes(v.lmSport)) v.lmSport = sports.includes(app.state.sport) ? app.state.sport : sports[0] || "";
    const rows = rows0.filter((r) => r.sport === v.lmSport);
    const lm = feed.line_moves || {};
    const flagTxt = { steep: "steep", fast: "fast", across_books: "books disagree" };
    return `<div class="page-head"><h2>Line movement</h2></div>
      <p class="page-sub">${L.esc(lm.refresh || "Updates from Underdog board snapshots during the day, not real time.")}</p>
      <div class="chips">${(sports.length ? sports : L.ENABLED_SPORTS).map((s) => chip("data-lm-sport", s, v.lmSport === s, s)).join("")}</div>
      <p class="sub">${rows.length} sides with an open and a current line. ${L.esc(lm.note || "Analysis only, nothing is placed.")}</p>
      ${rows.length ? `<div class="list">${rows.slice(0, v.lmShow).map((r) => {
        const d = L.num(r.now) != null && L.num(r.open) != null ? r.now - r.open : null;
        const pk = r.id && r.id.split("|").length > 1 ? `${r.sport}|${r.id.split("|")[1]}` : "";
        return `<div class="row-card">
          <button type="button" class="row-main" ${pk ? `data-open-player="${L.esc(pk)}"` : ""}>
            <span class="rc-score">${r.score == null ? "—" : L.esc(L.fmt(r.score, 0))}</span>
            <span class="rc-txt"><b>${L.esc(r.player)} ${L.esc(L.sideLabel(r.side))} ${L.esc(L.fmt(r.line))} ${L.esc(L.statShort(r.stat))}</b>
              <span>${L.esc(L.fmt(r.open))} → ${L.esc(L.fmt(r.now))} <b class="mv">${d == null ? "" : `(${d > 0 ? "+" : ""}${L.fmt(d)})`}</b> · ${r.moves == null ? "—" : L.esc(r.moves)} ${r.moves === 1 ? "move" : "moves"}${(r.flags || []).length ? " · " + r.flags.map((f) => L.esc(flagTxt[f] || f)).join(", ") : ""}</span>
              <span>${[r.team, r.opp].filter(Boolean).map(L.esc).join(" vs ")}${r.team || r.opp ? " · " : ""}last seen ${L.esc(seenStamp(r.last_seen))}</span></span>
            <span class="spark">${spark(r.hist)}</span>
          </button>
        </div>`;
      }).join("")}</div>
      ${rows.length > v.lmShow ? `<div class="actions"><button type="button" class="ghost" data-lm-more>Show more (${rows.length - v.lmShow} left)</button></div>` : ""}`
      : `<div class="empty"><b>No line moves for ${L.esc(v.lmSport || "this sport")}</b>${UNAV} — no props with a line history on this board.</div>`}
      <p class="note">Score comes from the feed: line move toward this side, plus a price gap vs Pinnacle no-vig only where both prices are real. It is unproven.</p>`;
  }

  function onClick(t, app) {
    const d = t.dataset;
    if (d.tpSport) { v.tpSport = d.tpSport; }
    else if (d.tpMin) { v.tpMin = Number(d.tpMin); }
    else if (d.tpEv) { v.tpEv = !v.tpEv; }
    else if (d.glSport) { v.glSport = d.glSport; }
    else if (d.glOpen) { v.open.has(d.glOpen) ? v.open.delete(d.glOpen) : v.open.add(d.glOpen); }
    else if (d.lmSport) { v.lmSport = d.lmSport; v.lmShow = 40; }
    else if ("lmMore" in d) { v.lmShow += 40; }
    else return false;
    save();
    app.render();
    return true;
  }
  const SEL = "[data-tp-sport],[data-tp-min],[data-tp-ev],[data-gl-sport],[data-gl-open],[data-lm-sport],[data-lm-more]";

  window.Views = {
    SEL, onClick,
    screens: {
      picks: { title: "Top Picks", icon: "🏆", sub: "Best-scoring side per player, all sports", render: renderTopPicks },
      games: { title: "Game Lines", icon: "🏟️", sub: "Spread, total, moneyline, game model (unproven)", render: renderGames },
      moves: { title: "Line movement", icon: "📈", sub: "Opens and moves from Underdog snapshots", render: renderMoves },
    },
  };
})();
