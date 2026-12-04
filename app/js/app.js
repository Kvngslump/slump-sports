/* Phone-first Slump Sports shell: board cards, player detail, slip, settings. */
"use strict";

const UI_KEY = "slump.ui";
const PAY_KEY = "slump.userPayouts";

const saved = (() => { try { return JSON.parse(localStorage.getItem(UI_KEY) || "{}"); } catch { return {}; } })();
const userPayouts = (() => { try { return JSON.parse(localStorage.getItem(PAY_KEY) || "{}"); } catch { return {}; } })();

const state = {
  screen: "board",
  sport: Lib.sportEnabled(saved.sport) ? saved.sport : "NBA",
  book: Lib.ENABLED_APPS.includes(saved.book) ? saved.book : "Onyx Odds",
  market: saved.market || "Popular",
  search: "",
  slip: Array.isArray(saved.slip) ? saved.slip : [],
  slipPayout: typeof saved.slipPayout === "string" ? saved.slipPayout : "",
  stake: typeof saved.stake === "number" && saved.stake > 0 ? saved.stake : 1,
  payEdit: false,
  slipType: saved.slipType === "flex" ? "flex" : "power",
  playerKey: null,
  sheet: null,
  feed: null,
  fetchedAt: "",
  source: "",
  status: "",
  loading: false,
};

function persist() {
  try {
    localStorage.setItem(UI_KEY, JSON.stringify({
      sport: state.sport, book: state.book, market: state.market,
      slip: state.slip, slipPayout: state.slipPayout, stake: state.stake, slipType: state.slipType,
    }));
  } catch { /* optional */ }
  try { localStorage.setItem(PAY_KEY, JSON.stringify(userPayouts)); } catch { /* optional */ }
}

function toast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = Lib.redact(msg);
  el.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove("show"), 2800);
}

function routeFromHash() {
  const h = (location.hash || "#/board").replace(/^#/, "");
  const parts = h.split("/").filter(Boolean);
  const page = parts[0] || "board";
  if (page === "player" && parts[1]) {
    state.screen = "player";
    state.playerKey = decodeURIComponent(parts.slice(1).join("/"));
  } else if (page === "lab") {
    state.screen = "lab";
    if (parts[1] && window.Lab) { const id = decodeURIComponent(parts.slice(1).join("/")); if (routeFromHash._lab !== id) { routeFromHash._lab = id; Lab.open(id); } }
  } else if (page === "slip") state.screen = "slip";
  else if (page === "settings") state.screen = "settings";
  else if (page === "more") state.screen = "more";
  else if (window.Views && Views.screens[page]) state.screen = page;
  else state.screen = "board";
}
function go(screen, extra) {
  if (screen === "player" && extra) {
    state.playerKey = extra;
    location.hash = `#/player/${encodeURIComponent(extra)}`;
  } else {
    if (screen !== "player") state.playerKey = null;
    location.hash = `#/${screen}`;
  }
}

function index() {
  const f = state.feed;
  const byPlayer = {};
  const games = {};
  if (!f) return { byPlayer, games, props: [] };
  for (const g of f.games || []) games[`${g.sport}|${g.game || g.id}`] = g;
  for (const p of f.props || []) {
    const k = Lib.playerKeyOf(p);
    (byPlayer[k] = byPlayer[k] || []).push(p);
    if (p.game) games[`${p.sport}|${p.game}`] = games[`${p.sport}|${p.game}`] || { sport: p.sport, game: p.game, start: p.start };
  }
  return { byPlayer, games, props: f.props || [] };
}

const GAME_MARKETS = new Set(["GAME_TOTAL", "SPREAD", "TEAM_TOTAL", "ML", "MONEYLINE", "MONEY_LINE"]);
function isPlayerProp(p) { return p && !GAME_MARKETS.has(p.stat); }

function marketsFor(props) {
  const set = new Set();
  for (const p of props) if (p.stat && isPlayerProp(p)) set.add(p.stat);
  const order = ["PTS", "REB", "AST", "PRA", "PR", "PA", "3PM", "FANTASY", "PASS_YDS", "RUSH_YDS", "REC_YDS", "RECEPTIONS"];
  const rest = [...set].filter((s) => !order.includes(s)).sort();
  return ["Popular", ...order.filter((s) => set.has(s)), ...rest];
}

function playerCards(idx) {
  const props = (idx.props || []).filter((p) => p.sport === state.sport && isPlayerProp(p));
  const by = {};
  for (const p of props) {
    if (state.market && state.market !== "Popular" && p.stat !== state.market) continue;
    const k = Lib.playerKeyOf(p);
    const cur = by[k];
    if (!cur || Lib.bestScore(p) > Lib.bestScore(cur)) by[k] = p;
  }
  const q = state.search.trim().toLowerCase();
  let list = Object.values(by);
  if (q) list = list.filter((p) => `${p.player} ${p.team} ${p.opp}`.toLowerCase().includes(q));
  list.sort((a, b) => Lib.bestScore(b) - Lib.bestScore(a));
  return list;
}

function injuryLabel(p, feed) {
  if (p.injury) return Lib.text(p.injury.status || p.injury);
  const inj = feed && feed.injuries && feed.injuries[Lib.playerKeyOf(p)];
  return inj ? Lib.text(inj.status || inj) : "";
}

function hitClass(prob) {
  const g = Lib.guard(prob);
  if (g == null) return "";
  if (g >= 0.55) return "good";
  if (g <= 0.45) return "bad";
  return "";
}

function cardHtml(p, feed) {
  const side = Lib.bestSide(p);
  const s = side && p.sides[side];
  const gp = s ? Lib.guard(s.prob) : null;
  const color = Lib.teamColor(feed && feed.games, p.sport, p.team);
  const when = p.start ? Lib.etTime(p.start) : "";
  const vs = p.game || [p.team, p.opp].filter(Boolean).join(" vs ");
  const mv = p.move && Lib.num(p.move.open) != null && Lib.num(p.move.now) != null ? p.move.now - p.move.open : null;
  const arrow = mv == null ? "" : mv > 0 ? "↑" : mv < 0 ? "↓" : "→";
  const arrowCls = mv == null ? "" : mv > 0 ? "up" : mv < 0 ? "down" : "";
  const inj = injuryLabel(p, feed);
  const l10 = Lib.hitLine(p.info);
  const pl = feed && feed.players && feed.players[Lib.playerKeyOf(p)];
  const pos = pl && pl.pos ? pl.pos : "";
  const key = Lib.playerKeyOf(p);
  return `<button type="button" class="card" data-open-player="${Lib.esc(key)}" aria-label="Open ${Lib.esc(p.player)}">
    <div class="card-top">
      ${inj ? `<span class="inj">${Lib.esc(inj)}</span>` : ""}
      <span class="ini" style="background:${Lib.esc(color)}">${Lib.esc(Lib.initials(p.player))}</span>
      <span class="score-pill">${s && s.score != null ? Lib.esc(s.score) : "—"}</span>
    </div>
    <div class="card-body">
      <div class="card-name">${Lib.esc(p.player)} ${pos ? `<small>${Lib.esc(pos)}</small>` : ""}</div>
      <div class="card-meta">${Lib.esc(vs)}${when ? " · " + Lib.esc(when) : ""}</div>
      <div class="card-line">
        <span class="arrow ${arrowCls}">${arrow}</span>
        <span class="card-num">${Lib.esc(Lib.fmt(p.line))}</span>
        <span class="card-stat">${Lib.esc(Lib.statShort(p.stat))}</span>
      </div>
      <div class="card-hit">${Lib.esc(Lib.sideLabel(side))} · hit <b class="${hitClass(gp)}">${Lib.esc(Lib.pct(gp, 0))}</b> guarded${l10 ? " · " + Lib.esc(l10) : ""}</div>
    </div>
    <div class="card-foot">
      <span class="${side === "over" ? "on" : ""}">↑ More</span>
      <span class="${side === "under" ? "on" : ""}">↓ Less</span>
    </div>
  </button>`;
}

function renderBoard() {
  const f = state.feed;
  if (!f) return renderNeedFeed();
  const idx = index();
  const sportProps = (f.props || []).filter((p) => p.sport === state.sport);
  const mk = marketsFor(sportProps);
  const cards = playerCards(idx);
  const sports = Lib.ENABLED_SPORTS.filter((s) => s === state.sport || (f.props || []).some((p) => p.sport === s) || s === "MLB");
  return `${topbar("Board")}
    <p class="disclaimer">Projections and the game model have not beaten the market. Treat them as unproven. Analysis only — nothing is placed. Hit % is guarded 5–85%.</p>
    <div class="chips" role="tablist" aria-label="Sport">
      ${sports.map((s) => `<button type="button" class="chip ${state.sport === s ? "on" : ""}" data-set-sport="${s}" aria-pressed="${state.sport === s}">${s}</button>`).join("")}
    </div>
    <div class="filters-row">
      <input class="search" id="board-search" type="search" placeholder="Search a player" value="${Lib.esc(state.search)}" />
      <button type="button" class="ghost" data-open-sheet="filters" style="flex:0 0 auto;min-width:44px">Filters</button>
    </div>
    <div class="chips" aria-label="Market">
      ${mk.slice(0, 12).map((m) => `<button type="button" class="chip ${state.market === m ? "on" : ""}" data-set-market="${Lib.esc(m)}">${m === "Popular" ? "Popular" : Lib.esc(Lib.statShort(m))}</button>`).join("")}
    </div>
    <p class="sub">${cards.length} players · each card is that player's best ${state.market === "Popular" ? "" : Lib.esc(Lib.statShort(state.market)) + " "}pick by score · prices only where real</p>
    ${cards.length ? `<div class="grid">${cards.slice(0, 80).map((p) => cardHtml(p, f)).join("")}</div>`
      : `<div class="empty"><b>${state.sport === "MLB" ? "MLB is out of season on this board" : "No picks in this market"}</b>data unavailable or nothing matches these filters.</div>`}`;
}

function recentLog(pl, stat) {
  const log = (pl && pl.log) || [];
  if (!log.length) return `<div class="empty">Recent games are data unavailable for this player.</div>`;
  const code = stat || "PTS";
  const rows = log.slice(0, 10).map((g) => {
    const v = g.s && g.s[code];
    return `<tr><td>${Lib.esc(g.d || "—")}</td><td>${g.home ? "vs" : "@"} ${Lib.esc(g.opp || "—")}</td><td>${v == null ? "—" : Lib.esc(Lib.fmt(v, 1))}</td><td>${g.min == null ? "—" : Lib.esc(Lib.fmt(g.min, 0)) + "m"}</td></tr>`;
  }).join("");
  return `<div class="log"><table><thead><tr><th>Date</th><th>Opp</th><th>${Lib.esc(Lib.statShort(code))}</th><th>Min</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function renderPlayer() {
  const f = state.feed;
  if (!f) return renderNeedFeed();
  const key = state.playerKey;
  const props = (f.props || []).filter((p) => Lib.playerKeyOf(p) === key);
  const p0 = props[0];
  const pl = f.players && f.players[key];
  if (!p0 && !pl) {
    return `${topbar("Player", { back: true })}<div class="empty"><b>Player not on this board</b>data unavailable.</div>`;
  }
  const name = (p0 && p0.player) || (pl && pl.name) || key;
  const pos = pl && pl.pos ? pl.pos : "";
  const vs = p0 ? (p0.game || [p0.team, p0.opp].filter(Boolean).join(" vs ")) : (pl && pl.team) || "";
  const when = p0 && p0.start ? Lib.etTime(p0.start) : "";
  const inj = p0 ? injuryLabel(p0, f) : "";
  const propsHtml = props.sort((a, b) => Lib.bestScore(b) - Lib.bestScore(a)).map((p) => {
    const inSlip = (side) => state.slip.some((l) => l.propId === p.id && l.side === side);
    const sideBtn = (side) => {
      const s = p.sides && p.sides[side];
      if (!s) return `<div class="side-btn" aria-disabled="true"><span class="lbl">${Lib.esc(Lib.sideLabel(side))}</span><span class="hit">—</span><span class="sc">data unavailable</span></div>`;
      const gp = Lib.guard(s.prob);
      const on = inSlip(side);
      return `<button type="button" class="side-btn ${on ? "on" : ""}" data-toggle-leg="${Lib.esc(p.id)}|${side}">
        <span class="lbl">${Lib.esc(Lib.sideLabel(side))}${on ? " · on slip" : ""}</span>
        <span class="hit ${hitClass(gp)}">${Lib.esc(Lib.pct(gp, 0))}</span>
        <span class="sc">score ${s.score != null ? Lib.esc(s.score) : "—"} · ${s.grade ? Lib.esc(s.grade) : "—"}</span>
      </button>`;
    };
    const why = (Lib.bestSide(p) && p.sides[Lib.bestSide(p)].why) || "";
    return `<article class="prop">
      <div class="prop-top"><div class="prop-stat">${Lib.esc(p.stat_name || Lib.statShort(p.stat))}</div><div class="prop-line">${Lib.esc(Lib.fmt(p.line))}</div></div>
      ${p.line_source ? `<div class="card-meta">Line from ${Lib.esc(p.line_source)}</div>` : ""}
      <div class="sides">${sideBtn("over")}${sideBtn("under")}</div>
      ${why ? `<p class="prop-why">${Lib.esc(why)}</p>` : ""}
      ${p.sport === "NBA" && !["SPREAD", "GAME_TOTAL", "TEAM_TOTAL"].includes(p.stat) ? `<button type="button" class="ghost lab-link" data-open-lab="${Lib.esc(p.id)}">🔬 Open in Prop Lab · graph & shot chart</button>` : ""}
      ${window.Ask ? `<button type="button" class="ghost lab-link" data-ask-prop="${Lib.esc(p.id)}|${Lib.bestSide(p) || "over"}">💬 Ask about this prop</button>` : ""}
    </article>`;
  }).join("");
  const mainStat = (props[0] && props[0].stat) || "PTS";
  return `${topbar("Player", { back: true })}
    <div class="page-head"><h2>${Lib.esc(name)} ${pos ? `<small style="color:var(--muted);font-size:14px">${Lib.esc(pos)}</small>` : ""}</h2></div>
    <p class="page-sub">${Lib.esc(vs)}${when ? " · " + Lib.esc(when) : ""}${inj ? " · " + Lib.esc(inj) : ""} · tap More/Less to add or remove a slip leg. Chances are guarded 5–85%. Model unproven.</p>
    ${propsHtml || `<div class="empty"><b>No props</b>data unavailable for this player on today's board.</div>`}
    <h3 class="page-sub" style="font-size:14px;color:var(--text);font-weight:800">Recent games</h3>
    ${recentLog(pl, mainStat)}`;
}

function gameById(id) { return (state.feed && state.feed.games || []).find((g) => g.id === id) || null; }
function slipLegs() {
  const f = state.feed;
  const out = [];
  for (const l of state.slip) {
    if (l.gl) {
      const g = gameById(l.gl);
      const v = Lib.gameLegView(g, l);
      if (v) out.push({ ...l, g, v, prob: null, text: v.label, key: `${l.gl}|${l.market}|${l.side}` });
      continue;
    }
    const p = (f && f.props || []).find((x) => x.id === l.propId);
    if (!p || !p.sides || !p.sides[l.side]) continue;
    const s = p.sides[l.side];
    out.push({ ...l, p, s, prob: s.prob, text: Lib.pickText(p, l.side), key: `${p.id}|${l.side}` });
  }
  return out;
}

const PAY_SIZES = [2, 3, 4, 5, 6, 7, 8];
const posNum = (v) => { const x = Number(String(v == null ? "" : v).replace(/x$/i, "").trim()); return Number.isFinite(x) && x > 0 ? x : null; };
// "3:2.25, 2:1.25" -> {"3": 2.25, "2": 1.25}; hits must be 1..n; bad parts are dropped.
function parseFlex(text, n) {
  const out = {};
  String(text || "").split(/[,;]/).forEach((part) => {
    const m = part.match(/^\s*(\d+)\s*[:=]\s*([\d.]+)\s*x?\s*$/i);
    if (!m) return;
    const h = Number(m[1]), v = posNum(m[2]);
    if (h >= 1 && h <= n && v != null) out[String(h)] = v;
  });
  return Object.keys(out).length ? out : null;
}
function tableFromForm(vals) {
  const power = {}, flex = {};
  PAY_SIZES.forEach((n) => {
    const p = posNum(vals[`power-${n}`]); if (p != null) power[String(n)] = p;
    const f = parseFlex(vals[`flex-${n}`], n); if (f) flex[String(n)] = f;
  });
  if (!Object.keys(power).length && !Object.keys(flex).length) return null;
  return { power: Object.keys(power).length ? power : null, flex: Object.keys(flex).length ? flex : null, updated: new Date().toISOString() };
}
function payoutEditorHtml(book) {
  const u = userPayouts[book] || {};
  const feedT = state.feed && state.feed.payouts && state.feed.payouts[book];
  const flexText = (n) => { const f = u.flex && u.flex[String(n)]; return f ? Object.entries(f).map(([h, m]) => `${h}:${m}`).join(", ") : ""; };
  const ph = (n) => (feedT && feedT.power && feedT.power[String(n)] != null ? `feed: ${feedT.power[String(n)]}` : "e.g. 3");
  const fph = (n) => { const f = feedT && feedT.flex && feedT.flex[String(n)]; return f ? `feed: ${Object.entries(f).map(([h, m]) => `${h}:${m}`).join(", ")}` : "hits:pays, e.g. 3:2.25, 2:1.25"; };
  return `<div class="settings-card" id="pay-editor">
    <h3>${Lib.esc(book)} payout table</h3>
    <p>Type what ${Lib.esc(book)} pays, read off your own slips. Leave a box empty if you don't know it. Nothing is guessed. Saved on this phone only; a table you type here is used instead of the feed's.</p>
    ${PAY_SIZES.map((n) => `<div class="pay-row"><b>${n} picks</b>
      <input inputmode="decimal" aria-label="${n} picks all-hit multiplier" data-pay-field="power-${n}" value="${Lib.esc(u.power && u.power[String(n)] != null ? u.power[String(n)] : "")}" placeholder="${Lib.esc(ph(n))}">
      <input aria-label="${n} picks flex payouts" data-pay-field="flex-${n}" value="${Lib.esc(flexText(n))}" placeholder="${Lib.esc(fph(n))}"></div>`).join("")}
    <div class="actions" style="padding:8px 0 0"><button type="button" class="primary" data-pay-save>Save table</button>
      <button type="button" class="ghost" data-pay-clear ${userPayouts[book] ? "" : "disabled"}>Clear mine</button>
      <button type="button" class="ghost" data-pay-close>Close</button></div></div>`;
}

function renderSlip() {
  const legs = slipLegs();
  const table = Lib.payoutTable(state.feed, state.book, userPayouts);
  const n = legs.length;
  const typed = Lib.num(parseFloat(String(state.slipPayout).replace(/x$/i, "").trim()));
  const flexMode = state.slipType === "flex";
  const flexPays = table && table.flex ? table.flex[String(n)] : null;
  const fromTable = flexMode ? (flexPays ? Lib.num(flexPays[String(n)]) : null) : Lib.powerMult(table, n);
  const mult = typed != null ? typed : fromTable;
  const hasGame = legs.some((l) => l.gl);
  const chance = hasGame ? null : Lib.independentChance(legs.map((l) => ({ prob: l.prob })));
  let ev = null;
  if (chance != null && mult != null) {
    if (flexMode && flexPays && typed == null) { const ex = Lib.flexExpected(legs.map((l) => l.prob), flexPays); ev = ex == null ? null : ex - 1; }
    else ev = chance * mult - 1;
  }
  const evTxt = ev == null ? "—" : `${ev >= 0 ? "+" : ""}${(ev * 100).toFixed(0)}%`;
  const feedless = ["Onyx Odds", "Chalkboard", "Kalshi"].includes(state.book);
  return `${topbar("Slip")}
    <p class="disclaimer">Type the multiplier your app shows. Payouts are never invented. Combined chance assumes independent legs and is unproven. Analysis only — nothing is placed.</p>
    <div class="page-head"><h2>Slip Builder</h2></div>
    <p class="page-sub">Platform</p>
    <div class="book-grid">
      ${Lib.ENABLED_APPS.map((b) => `<button type="button" class="book ${state.book === b ? "on" : ""}" data-set-book="${Lib.esc(b)}">${Lib.esc(b)}</button>`).join("")}
    </div>
    ${legs.length ? legs.map((l) => l.gl ? `<div class="leg">
        <div class="txt"><div class="name">${Lib.esc(l.text)}</div>
          <div class="meta">${Lib.esc(l.g.game)} · game line · chance — (type the payout) ${l.v.prob != null ? `· game model ${Lib.esc(Lib.pct(Lib.guard(l.v.prob), 0))} (unproven, not used below)` : ""}</div></div>
        <button type="button" class="rm" data-toggle-gl="${Lib.esc(l.key)}" aria-label="Remove">×</button>
      </div>` : `<div class="leg">
        <div class="txt"><div class="name">${Lib.esc(l.text)}</div>
          <div class="meta">hit ${Lib.esc(Lib.pct(Lib.guard(l.prob), 0))} guarded · score ${l.s.score != null ? Lib.esc(l.s.score) : "—"}</div></div>
        <button type="button" class="rm" data-toggle-leg="${Lib.esc(l.key)}" aria-label="Remove">×</button>
      </div>`).join("") : `<div class="empty"><b>No legs yet</b>Open a player from the board and tap More or Less, or add a spread / total from Game Lines.</div>`}
    <div class="field">
      <label for="slip-payout">Payout your ${Lib.esc(state.book)} slip shows (×). ${fromTable != null && typed == null ? `Your table has ${fromTable}× for ${n} legs — confirm or type over it.` : "Leave blank if you have not looked it up."}</label>
      <input id="slip-payout" inputmode="decimal" placeholder="${fromTable != null ? fromTable : "e.g. 6"}" value="${Lib.esc(state.slipPayout)}" />
    </div>
    <div class="summary">
      <div class="row"><span>Legs</span><b>${n}</b></div>
      <div class="row"><span>All-hit chance (if independent, guarded)</span><b>${Lib.esc(Lib.pct(chance, 1))}</b></div>
      <div class="row"><span>Multiplier used</span><b>${mult == null ? "—" : Lib.esc(fmtMult(mult))}</b></div>
      <div class="row"><span>EV if that payout is real</span><b class="${ev == null ? "" : ev >= 0 ? "good" : "bad"}">${Lib.esc(evTxt)}</b></div>
    </div>
    ${hasGame ? `<p class="note">A game-line leg has no chance in this summary, so the all-hit chance and EV show “—”. The multiplier is only what you typed.</p>` : ""}
    <div class="slip-save">
      <div class="seg" role="group" aria-label="Slip type">${["power", "flex"].map((t) => `<button type="button" class="chip ${state.slipType === t ? "on" : ""}" data-slip-type="${t}">${t === "power" ? "Power" : "Flex"}</button>`).join("")}</div>
      <div class="field" style="margin:0"><label for="slip-stake">Stake ($)</label><input id="slip-stake" inputmode="decimal" value="${Lib.esc(state.stake)}" /></div>
    </div>
    <div class="actions">
      <button type="button" class="primary" data-save-slip ${n ? "" : "disabled"}>Save to tracker</button>
      <button type="button" class="ghost" data-clear-slip ${n ? "" : "disabled"}>Clear</button>
    </div>
    <div class="actions" style="padding-top:0"><button type="button" class="ghost" data-pay-edit>${userPayouts[state.book] ? "Edit my payout table" : "Type a payout table"}</button></div>
    ${state.payEdit ? payoutEditorHtml(state.book) : ""}
    <p class="note">Saving keeps the slip on this phone only (Tracker). It does not place anything or touch your sheet.</p>
    <p class="note">${table && table.note ? Lib.esc(table.note) + " " : ""}${table && table.user ? "Using the table you typed. " : ""}${feedless && !table ? `${Lib.esc(state.book)} has no payout table in the feed — type what the app shows, or type a table above.` : ""}</p>`;
}
function fmtMult(v) { return `${v}×`; }

function renderSettings() {
  const cached = state.feed ? `Board ${state.feed.board_date || "—"} · prices ${Lib.etStamp(state.feed.price_refreshed || state.feed.built_et)}` : "No board loaded yet.";
  const tok = Feed.hasToken();
  return `${topbar("Settings")}
    <div class="page-head"><h2>Settings</h2></div>
    <div class="settings-card">
      <h3>GitHub token</h3>
      <p>The board lives on the private <kbd>${Feed.REPO}</kbd> <kbd>data</kbd> branch. Create a fine-grained token with <b>Contents: Read</b> only on that repo, paste it once, and it stays on this phone. It is never uploaded or written to this public app shell.</p>
      <div class="field" style="margin:0 0 12px">
        <label for="gh-token">${tok ? "Token saved on this device — paste a new one to replace it" : "Paste token"}</label>
        <input id="gh-token" type="password" autocomplete="off" spellcheck="false" placeholder="${tok ? "••••••••" : "github_pat_…"}" />
      </div>
      <div class="actions" style="padding:0">
        <button type="button" class="primary" data-save-token>${tok ? "Update and load" : "Save and load board"}</button>
        <button type="button" class="ghost" data-clear-token ${tok ? "" : "disabled"}>Clear token</button>
      </div>
      <p class="note" style="margin:10px 0 0">${Lib.esc(state.status || cached)}</p>
    </div>
    <div class="settings-card">
      <h3>This device</h3>
      <p>${Lib.esc(cached)}${state.source ? " · " + Lib.esc(state.source) : ""}</p>
      <div class="actions" style="padding:0">
        <button type="button" class="primary" data-refresh-feed ${tok ? "" : "disabled"}>Reload board</button>
      </div>
    </div>
    ${window.Ask ? Ask.settingsHtml() : ""}
    <div class="settings-card">
      <h3>Rules</h3>
      <p>Analysis only. Models are unproven and have not beaten the market. Hit rates are capped at 5–85%. Only MLB, NBA, and NFL. Missing numbers show as “—” or “data unavailable”. Never invent a line or a payout.</p>
    </div>`;
}

function renderLab() {
  if (!state.feed) return renderNeedFeed();
  return `${topbar("Prop Lab")}${window.Lab ? Lab.render(App) : `<div class="empty">Prop Lab failed to load.</div>`}`;
}

const MORE = () => [
  ...Object.entries((window.Views && Views.screens) || {}).map(([id, s]) => [id, s.icon, s.title, s.sub]),
  ["lab", "🔬", "Prop Lab", "Graph, shot chart, play types, teammates, similar players (NBA)"],
  ["slip", "🧾", "Slip Builder", "Onyx Odds default · type the payout"],
  ["settings", "⚙️", "Settings", "GitHub token, reload board, rules"],
];
function renderMore() {
  return `${topbar("More")}
    <div class="page-head"><h2>More</h2></div>
    <div class="menu">${MORE().map(([id, ic, label, sub]) => `<button type="button" class="menu-item" data-go="${id}"><span class="mi-ic">${ic}</span><span class="mi-txt"><b>${label}</b><small>${sub}</small></span><span class="mi-go">›</span></button>`).join("")}</div>`;
}

function renderNeedFeed() {
  return `${topbar("Board")}
    <div class="empty">
      <b>${state.loading ? "Loading the board…" : "No board on this phone yet"}</b>
      ${state.loading ? "Fetching the desktop feed from the private data branch." : "Add a GitHub token in Settings. The token stays on this device and is used only to read the board."}
    </div>
    ${state.loading ? "" : `<div class="actions"><button type="button" class="primary" data-go="settings">Open Settings</button></div>`}`;
}

function topbar(title, opts = {}) {
  const f = state.feed;
  const meta = f ? `${f.board_date || "—"} · ${Lib.etStamp(f.price_refreshed || f.built_et)}` : "Board not loaded";
  return `<header class="topbar">
    ${opts.back ? `<button type="button" class="icon-btn" data-go="board" aria-label="Back">←</button>` : ""}
    <div class="brand">
      <img class="logo" src="../icons/logo_180.png" alt="">
      <div>
        <h1>Slump <span>Sports</span></h1>
        <div class="meta">${Lib.esc(meta)}</div>
      </div>
    </div>
    <span class="pill">Analysis only</span>
  </header>`;
}

function nav() {
  const items = [
    ["board", "Board", "M3 5h8v8H3zM13 5h8v5h-8zM13 12h8v7h-8zM3 15h8v4H3z"],
    ["slip", "Slip", "M6 3h12v18H6z M9 7h6M9 11h6M9 15h4"],
    ["lab", "Prop Lab", "M9 3h6M10 3v6l-5 9a2 2 0 002 3h10a2 2 0 002-3l-5-9V3M7.5 15h9"],
    ["more", "More", "M4 6h16M4 12h16M4 18h16"],
    ["settings-hidden", "Settings", "M12 8a4 4 0 100 8 4 4 0 000-8zm9 4l-2-.6a7 7 0 00-.4-1L20 8l-2-2-1.4.4a7 7 0 00-1-.4L15 4h-6l-.6 2a7 7 0 00-1 .4L6 6 4 8l1.4 1.4a7 7 0 00-.4 1L3 12l2 .6c.1.35.25.68.4 1L4 16l2 2 1.4-.4c.32.16.66.3 1 .4L9 20h6l.6-2c.34-.1.68-.24 1-.4l1.4.4 2-2-1.4-1.4c.15-.32.3-.65.4-1L21 12z"],
  ];
  const tabs = items.filter((x) => x[0] !== "settings-hidden");
  const onMore = ["more", "settings"].includes(state.screen) || !!(window.Views && Views.screens[state.screen]);
  return `<nav class="nav" aria-label="Main">
    ${tabs.map(([id, label, d]) => `<button type="button" class="nav-btn ${state.screen === id || (state.screen === "player" && id === "board") || (onMore && id === "more") ? "on" : ""}" data-go="${id}">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="${d}"/></svg>
      ${label}${id === "slip" && state.slip.length ? ` (${state.slip.length})` : ""}
    </button>`).join("")}
  </nav>`;
}

function filtersSheet() {
  if (state.sheet !== "filters") return "";
  const mk = marketsFor((state.feed && state.feed.props || []).filter((p) => p.sport === state.sport));
  return `<div class="sheet-bg" data-close-sheet></div>
    <div class="sheet" role="dialog" aria-label="Filters">
      <div class="handle"></div>
      <h3>Filters</h3>
      <p class="page-sub" style="margin:0 0 8px">Sport</p>
      <div class="chips" style="padding:0 0 12px">
        ${Lib.ENABLED_SPORTS.map((s) => `<button type="button" class="chip ${state.sport === s ? "on" : ""}" data-set-sport="${s}">${s}</button>`).join("")}
      </div>
      <p class="page-sub" style="margin:0 0 8px">Market</p>
      <div class="chips" style="padding:0 0 12px;flex-wrap:wrap">
        ${mk.map((m) => `<button type="button" class="chip ${state.market === m ? "on" : ""}" data-set-market="${Lib.esc(m)}">${m === "Popular" ? "Popular" : Lib.esc(Lib.statShort(m))}</button>`).join("")}
      </div>
      <button type="button" class="primary" style="width:100%" data-close-sheet>Done</button>
    </div>`;
}

function render() {
  routeFromHash();
  const root = document.getElementById("app");
  let body = "";
  if (state.screen === "player") body = renderPlayer();
  else if (state.screen === "slip") body = renderSlip();
  else if (state.screen === "settings") body = renderSettings();
  else if (state.screen === "lab") body = renderLab();
  else if (state.screen === "more") body = renderMore();
  else if (window.Views && Views.screens[state.screen]) body = state.feed || Views.screens[state.screen].noFeed ? `${topbar(Views.screens[state.screen].title)}${Views.screens[state.screen].render(App)}` : renderNeedFeed();
  else body = renderBoard();
  root.innerHTML = body + nav() + filtersSheet();
  if (state.screen === "lab" && window.Lab && state.feed) Lab.bind(App);
  const scr = window.Views && Views.screens[state.screen];
  if (scr && scr.bind && state.feed) scr.bind(App);
  const gk = document.getElementById("gemini-key");
  if (gk) gk.addEventListener("keydown", (e) => { if (e.key === "Enter") { const b = document.querySelector("[data-gem-save]"); if (b) b.click(); } });
  const stake = document.getElementById("slip-stake");
  if (stake) stake.addEventListener("change", (e) => { const v = parseFloat(String(e.target.value).replace(/[$,\s]/g, "")); if (Lib.num(v) != null && v > 0) state.stake = v; persist(); render(); });
  const search = document.getElementById("board-search");
  if (search) {
    search.addEventListener("input", (e) => { state.search = e.target.value; persist(); render(); const el = document.getElementById("board-search"); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } });
  }
  const pay = document.getElementById("slip-payout");
  if (pay) {
    pay.addEventListener("change", (e) => { state.slipPayout = e.target.value.trim(); persist(); render(); });
    pay.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.target.blur(); } });
  }
}

function toggleLeg(propId, side) {
  const i = state.slip.findIndex((l) => l.propId === propId && l.side === side);
  if (i >= 0) state.slip.splice(i, 1);
  else {
    state.slip = state.slip.filter((l) => l.propId !== propId);
    state.slip.push({ propId, side });
  }
  persist();
  render();
}

function toggleGl(spec) {
  const parts = spec.split("|"); const side = parts.pop(), market = parts.pop(), gl = parts.join("|");
  const i = state.slip.findIndex((l) => l.gl === gl && l.market === market && l.side === side);
  if (i >= 0) state.slip.splice(i, 1);
  else {
    // one side per market of a game: replace the other side
    state.slip = state.slip.filter((l) => !(l.gl === gl && l.market === market));
    state.slip.push({ gl, market, side });
  }
  persist();
  render();
}

function onClick(e) {
  const lt = e.target.closest("[data-lab-tab],[data-lab-side],[data-lab-sz],[data-lab-win],[data-lab-mate]");
  if (lt && window.Lab && Lab.onClick(lt, App)) return;
  const tl = window.Tools && e.target.closest(Tools.SEL);
  if (tl && Tools.onClick(tl, App)) return;
  const at = window.Ask && e.target.closest(Ask.SEL);
  if (at && Ask.onClick(at, App)) return;
  const tt = window.Tracker && e.target.closest(Tracker.SEL);
  if (tt && Tracker.onClick(tt, App)) return;
  const vt = window.Views && e.target.closest(Views.SEL);
  if (vt && Views.onClick(vt, App)) return;
  const t = e.target.closest("[data-open-lab],[data-open-player],[data-go],[data-set-sport],[data-set-market],[data-set-book],[data-toggle-leg],[data-open-sheet],[data-close-sheet],[data-save-token],[data-clear-token],[data-refresh-feed],[data-clear-slip],[data-save-slip],[data-slip-type],[data-toggle-gl],[data-pay-edit],[data-pay-save],[data-pay-clear],[data-pay-close]");
  if (!t) return;
  if (t.dataset.openLab) { location.hash = `#/lab/${encodeURIComponent(t.dataset.openLab)}`; return; }
  if (t.dataset.openPlayer) { go("player", t.dataset.openPlayer); return; }
  if (t.dataset.go) { go(t.dataset.go); return; }
  if (t.dataset.setSport) { state.sport = t.dataset.setSport; persist(); render(); return; }
  if (t.dataset.setMarket) { state.market = t.dataset.setMarket; persist(); render(); return; }
  if (t.dataset.setBook) { state.book = t.dataset.setBook; persist(); render(); return; }
  if (t.dataset.toggleLeg) {
    const spec = t.dataset.toggleLeg;
    const i = spec.lastIndexOf("|");
    toggleLeg(spec.slice(0, i), spec.slice(i + 1));
    return;
  }
  if (t.dataset.openSheet) { state.sheet = t.dataset.openSheet; render(); return; }
  if ("closeSheet" in t.dataset) { state.sheet = null; render(); return; }
  if (t.dataset.toggleGl) { toggleGl(t.dataset.toggleGl); return; }
  if (t.dataset.payEdit != null) { state.payEdit = true; render(); return; }
  if (t.dataset.payClose != null) { state.payEdit = false; render(); return; }
  if (t.dataset.payClear != null) { delete userPayouts[state.book]; state.payEdit = false; persist(); toast(`${state.book} table cleared.`); render(); return; }
  if (t.dataset.paySave != null) {
    const vals = {};
    document.querySelectorAll("[data-pay-field]").forEach((el) => { vals[el.dataset.payField] = el.value; });
    const tb = tableFromForm(vals);
    if (tb) userPayouts[state.book] = tb; else delete userPayouts[state.book];
    state.payEdit = false; persist();
    toast(tb ? `${state.book} payout table saved.` : `Nothing typed, so no ${state.book} table was saved.`);
    render(); return;
  }
  if (t.dataset.slipType) { state.slipType = t.dataset.slipType; persist(); render(); return; }
  if (t.dataset.saveSlip != null) {
    if (!window.Tracker) return;
    const typed = Lib.num(parseFloat(String(state.slipPayout).replace(/x$/i, "").trim()));
    const saved = Tracker.saveFromSlip(App, { type: state.slipType, stake: state.stake, mult: typed });
    toast(saved ? `Saved ${saved.id} to the tracker.` : "Nothing to save.");
    return;
  }
  if (t.dataset.clearSlip != null) { state.slip = []; persist(); render(); return; }
  if (t.dataset.saveToken != null) { saveTokenAndLoad(); return; }
  if (t.dataset.clearToken != null) { Feed.setToken(""); state.status = "Token cleared on this device."; toast("Token cleared."); render(); return; }
  if (t.dataset.refreshFeed != null) { loadRemoteFeed(); return; }
}

async function saveTokenAndLoad() {
  const input = document.getElementById("gh-token");
  const typed = input && input.value.trim();
  if (typed) Feed.setToken(typed);
  if (input) input.value = "";
  if (!Feed.hasToken()) { toast("Paste a token first."); return; }
  await loadRemoteFeed();
}

async function loadRemoteFeed() {
  state.loading = true;
  state.status = "Loading the board…";
  render();
  const r = await Feed.downloadFeed(Feed.getToken());
  state.loading = false;
  if (r.ok) applyFeed(r.feed, { fetchedAt: r.fetchedAt, source: "github" });
  else { state.status = r.message; toast(r.message); render(); }
}

function applyFeed(feed, meta = {}) {
  state.feed = feed;
  state.fetchedAt = meta.fetchedAt || new Date().toISOString();
  state.source = meta.source || "";
  state.status = `Board ${feed.board_date || "—"} · ${(feed.props || []).length} props`;
  const still = new Set((feed.props || []).map((p) => p.id));
  const gids = new Set((feed.games || []).map((g) => g.id));
  state.slip = state.slip.filter((l) => (l.gl ? gids.has(l.gl) : still.has(l.propId)));
  persist();
  render();
}

async function boot() {
  routeFromHash();
  document.getElementById("app").addEventListener("click", onClick);
  window.addEventListener("hashchange", render);
  render();
  const cached = await Feed.readCachedFeed();
  if (cached && cached.feed) {
    applyFeed(cached.feed, { fetchedAt: cached.fetchedAt, source: "cache" });
  }
  if (Feed.hasToken()) {
    loadRemoteFeed();
  }
}

const App = { state, render, go, userPayouts, slipLegs, toggleLeg: (id, side) => toggleLeg(id, side) };

window.SlumpApp = {
  state, render, go, applyFeed, toggleLeg, boot, loadRemoteFeed,
  loadFeedObject(feed) { applyFeed(Lib.filterFeed(feed), { source: "fixture" }); },
};

boot();
