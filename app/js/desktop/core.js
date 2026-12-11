/* Vendored unchanged from slump-desktop app/js/core.js @ f12674a by tools/sync-desktop.sh. Edit the desktop copy, then re-sync. */
/* Slump Sports native board: shared state, helpers and feed indexes.
   Every number on screen comes from the feed (data branch) or ESPN's public scoreboard.
   Missing data shows an empty state; nothing is invented. */
"use strict";
window.S = (function () {
  const GUARD_LO = 0.05, GUARD_HI = 0.85;
  const GREEN = "#22c55e", RED = "#ef4444";
  // User-facing allowlist (1.5.2): only these sports show anywhere in the app. The other sports' code and
  // models stay in place for later; their feed rows are just dropped at load (filterFeed) and hidden here.
  const ENABLED_SPORTS = ["MLB", "NBA", "NFL"];
  const sportEnabled = (id) => ENABLED_SPORTS.includes(String(id || "").toUpperCase());
  const ALL_SPORTS = [
    { id: "NBA", name: "NBA", icon: "🏀" }, { id: "NFL", name: "NFL", icon: "🏈" },
    { id: "NHL", name: "NHL", icon: "🏒" }, { id: "MLB", name: "MLB", icon: "⚾" },
    { id: "CBB", name: "CBB", icon: "🏀" }, { id: "CFB", name: "CFB", icon: "🏈" },
    { id: "SOCCER", name: "Soccer", icon: "⚽" }, { id: "UFC", name: "UFC", icon: "🥊" },
    { id: "TENNIS", name: "Tennis", icon: "🎾" },
  ];
  const SPORTS = ALL_SPORTS.filter((s) => sportEnabled(s.id));
  const TODAY_SPORTS = ["NBA", "NFL", "NHL", "CBB", "CFB", "MLB"].filter(sportEnabled);
  // Shallow copy of the feed with only enabled sports (props, games, players, injuries, board status).
  function filterFeed(f) {
    if (!f || typeof f !== "object") return f;
    const keep = (x) => sportEnabled(x && x.sport) && appEnabled((x && (x.line_source || x.source)) || "Underdog");
    const pick = (o) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => sportEnabled(String(k).split("|")[0])));
    const status = f.board_status && typeof f.board_status === "object"
      ? Object.fromEntries(Object.entries(f.board_status).filter(([k]) => appStatusEnabled(k)))
      : f.board_status;
    return { ...f, sports: (f.sports || []).filter(sportEnabled), props: (f.props || []).filter(keep), games: (f.games || []).filter((x) => sportEnabled(x && x.sport)),
      players: f.players ? pick(f.players) : f.players, injuries: f.injuries ? pick(f.injuries) : f.injuries,
      board_status: status };
  }
  // Followed sports: shown first and used as the default; the rest stay available under "More sports".
  const FOLLOWED = ["MLB", "NBA", "NFL"];
  const NAV = [
    { id: "board", label: "Today's Board", icon: "⚡" },
    { id: "player", label: "Player page", icon: "📊" },
    { id: "edge", label: "Edge Finder", icon: "🎯" },
    { id: "lab", label: "Prop Lab", icon: "🔬" },
    { id: "heat", label: "Heat Check", icon: "🔥" },
    { id: "trends", label: "Trends", icon: "📉" },
    { id: "cheats", label: "Cheat Sheets", icon: "📑" },
    { id: "calc", label: "Calculators", icon: "🧮" },
    { id: "throwback", label: "Throwback", icon: "⏪" },
    { id: "rewind", label: "Rewind helper", icon: "⏮️" },
    { id: "ask", label: "Ask", icon: "🧠" },
    { id: "mc", label: "Monte Carlo", icon: "🎲" },
    { id: "lines", label: "Line Movement", icon: "📈" },
    { id: "modelcheck", label: "Model check", icon: "✅" },
    { id: "liveslips", label: "Live slips", icon: "🔴" },
    { id: "tracker", label: "Tracker", icon: "📋" },
    { id: "settings", label: "Settings", icon: "⚙️" },
  ];
  // Slip-builder books (Onyx Odds default). Sleeper stays in the feed-scraper code but is off this
  // allowlist, same idea as ENABLED_SPORTS: hidden from book lists, status, and the board at load.
  const ALL_APPS = ["Onyx Odds", "Chalkboard", "Underdog", "Kalshi", "PrizePicks", "Dabble", "Sleeper"];
  const ENABLED_APPS = ["Onyx Odds", "Chalkboard", "Underdog", "Kalshi", "PrizePicks", "Dabble"];
  const appEnabled = (name) => ENABLED_APPS.includes(String(name || "Underdog").trim() || "Underdog");
  const BOOKS = ENABLED_APPS.slice();
  const NO_PRICE_BOOKS = BOOKS.slice();
  function appStatusEnabled(key) {
    const k = String(key || "");
    for (const name of ALL_APPS) {
      if (k === name || k.startsWith(name + " ")) return ENABLED_APPS.includes(name);
    }
    return true;
  }
  const legPricedFor = (x, book) => !!(x && x.s && num(x.s.price) != null && (x.s.user_price || (x.s.alt && x.opt && x.opt.book === book)));
  // Combo stats -> their parts (TD/DD only ever count PTS/REB/AST; that is the engine's rule).
  const COMBOS = { PR: ["PTS", "REB"], PA: ["PTS", "AST"], RA: ["REB", "AST"], PRA: ["PTS", "REB", "AST"], STOCKS: ["STL", "BLK"] };
  const SHORT = { PTS: "PTS", REB: "REB", AST: "AST", "3PM": "3PM", STL: "STL", BLK: "BLK", TO: "TO", PR: "P+R", PA: "P+A", RA: "R+A",
    PRA: "PRA", STOCKS: "STL+BLK", FANTASY: "FPTS", DD: "Dbl-Dbl", TD: "Trp-Dbl", PASS_YDS: "Pass Yds", PASS_TDS: "Pass TD",
    ATTEMPTS: "Pass Att", COMPLETIONS: "Comp", INTS: "INT", RUSH_YDS: "Rush Yds", RUSH_ATT: "Rush Att", REC_YDS: "Rec Yds",
    RECEPTIONS: "Rec", TARGETS: "Tgts", RUSH_REC_YDS: "Rush+Rec", PASS_RUSH_YDS: "Pass+Rush", ANYTIME_TD: "Any TD",
    GAME_TOTAL: "Game Total", TEAM_TOTAL: "Team Total", SPREAD: "Spread", ML: "Moneyline" };
  // Display only: internal keys never reach the screen. LONG names the market in full; anything unknown goes
  // through humanize() (underscores to spaces, title case, sport abbreviations kept) so a new key is still words.
  const LONG = { PTS: "Points", REB: "Rebounds", AST: "Assists", "3PM": "3-Pointers Made", STL: "Steals", BLK: "Blocks", TO: "Turnovers",
    PR: "Pts+Reb", PA: "Pts+Ast", RA: "Reb+Ast", PRA: "Pts+Reb+Ast", STOCKS: "Steals+Blocks", FANTASY: "Fantasy Points",
    DD: "Double-Double", TD: "Triple-Double", PASS_YDS: "Pass Yds", PASS_TDS: "Pass TDs", ATTEMPTS: "Pass Attempts",
    COMPLETIONS: "Completions", INTS: "Interceptions", RUSH_YDS: "Rush Yds", RUSH_ATT: "Rush Attempts", REC_YDS: "Rec Yds",
    RECEPTIONS: "Receptions", TARGETS: "Targets", RUSH_REC_YDS: "Rush+Rec Yds", PASS_RUSH_YDS: "Pass+Rush Yds", ANYTIME_TD: "Anytime TD",
    GAME_TOTAL: "Game Total", TEAM_TOTAL: "Team Total", SPREAD: "Spread", ML: "Moneyline",
    player_points: "Points", player_rebounds: "Rebounds", player_assists: "Assists", player_threes: "3-Pointers Made",
    pts_reb_ast: "Pts+Reb+Ast", pts_reb: "Pts+Reb", pts_ast: "Pts+Ast", reb_ast: "Reb+Ast", pitcher_strikeouts: "Strikeouts",
    batter_hits: "Hits", batter_total_bases: "Total Bases", batter_home_runs: "Home Runs", hits_runs_rbis: "Hits+Runs+RBIs",
    board_history: "Board history" };
  const ABBR = new Set(["PTS", "REB", "AST", "STL", "BLK", "TO", "TD", "TDS", "YDS", "ATT", "INT", "NBA", "NFL", "MLB", "NHL", "EV", "CLV",
    "ML", "HR", "RBI", "RBIS", "ET", "DVP", "ID", "AI", "L5", "L10", "L15", "H2H", "B2B", "PRA", "3PM", "3PA", "FG", "FGA", "FT", "FTA", "QB", "WR", "RB", "TE"]);
  const SMALL = new Set(["per", "of", "and", "or", "vs", "the", "a", "in", "on", "at", "to"]);
  function humanize(key) {
    if (key == null || key === "") return "—";
    let k = String(key).replace(/^(player|pitcher|batter)_/i, "");
    return k.split(/[_\s]+/).filter(Boolean).map((w, i) => {
      const up = w.toUpperCase();
      if (ABBR.has(up)) return up === "TDS" ? "TDs" : up === "RBIS" ? "RBIs" : up === "YDS" ? "Yds" : up === "ATT" ? "Att" : up;
      if (i > 0 && SMALL.has(w.toLowerCase())) return w.toLowerCase();
      return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    }).join(" ");
  }
  // 1.8.6 quarter / half props: PTS_1Q, PRA_1H ... Same base names, with the period in front ("1Q Points").
  const PERIOD_RE = /^(.+)_(1Q|2Q|3Q|4Q|1H|2H)$/;
  const periodSplit = (code) => { const m = PERIOD_RE.exec(String(code || "")); return m ? { base: m[1], per: m[2] } : null; };
  const statLong = (code) => { const sp = periodSplit(code); return sp && !LONG[code] ? `${sp.per} ${LONG[sp.base] || SHORT[sp.base] || humanize(sp.base)}` : LONG[code] || SHORT[code] || humanize(code); };
  // A prop's market name: the feed's stat_name when it is words, else the label map.
  const statTitle = (p) => (p && p.stat_name && !/_/.test(p.stat_name) ? p.stat_name : statLong(p && p.stat));
  const label = (key) => LONG[key] || (/_/.test(String(key)) ? (s => s.charAt(0) + s.slice(1).toLowerCase())(humanize(key)) : String(key));

  // Market -> the game-log columns that decide it. sum: the prop is the sum of parts; dd/td: count of
  // PTS/REB/AST at 10+ (only those three). Every market in the feed maps here (test checks it).
  const MARKETS = {
    PTS: { parts: ["PTS"] }, REB: { parts: ["REB"] }, AST: { parts: ["AST"] }, "3PM": { parts: ["3PM"], extra: ["3PA"] },
    STL: { parts: ["STL"] }, BLK: { parts: ["BLK"] }, TO: { parts: ["TO"] },
    PR: { parts: ["PTS", "REB"], sum: true }, PA: { parts: ["PTS", "AST"], sum: true }, RA: { parts: ["REB", "AST"], sum: true },
    PRA: { parts: ["PTS", "REB", "AST"], sum: true }, STOCKS: { parts: ["STL", "BLK"], sum: true },
    DD: { parts: ["PTS", "REB", "AST"], dd: 2 }, TD: { parts: ["PTS", "REB", "AST"], dd: 3 },
    FANTASY: { parts: ["PTS", "REB", "AST", "STL", "BLK", "TO"], total: "FANTASY" },
    PASS_YDS: { parts: ["PASS_YDS"], extra: ["COMPLETIONS", "ATTEMPTS"] }, PASS_TDS: { parts: ["PASS_TDS"], extra: ["PASS_YDS"] },
    ATTEMPTS: { parts: ["ATTEMPTS"], extra: ["COMPLETIONS"] }, COMPLETIONS: { parts: ["COMPLETIONS"], extra: ["ATTEMPTS"] },
    INTS: { parts: ["INTS"], extra: ["ATTEMPTS"] }, RUSH_YDS: { parts: ["RUSH_YDS"], extra: ["RUSH_ATT"] },
    RUSH_ATT: { parts: ["RUSH_ATT"], extra: ["RUSH_YDS"] }, REC_YDS: { parts: ["REC_YDS"], extra: ["RECEPTIONS", "TARGETS"] },
    RECEPTIONS: { parts: ["RECEPTIONS"], extra: ["TARGETS", "REC_YDS"] }, TARGETS: { parts: ["TARGETS"], extra: ["RECEPTIONS"] },
    PASS_RUSH_YDS: { parts: ["PASS_YDS", "RUSH_YDS"], sum: true }, RUSH_REC_YDS: { parts: ["RUSH_YDS", "REC_YDS"], sum: true },
    ANYTIME_TD: { parts: ["RUSH_TDS", "REC_TDS"], total: "ANYTIME_TD" },
  };

  // Defense-vs-position columns that match a market: combo total first, then its parts; extras where the
  // DvP table has them (3PM -> 3PA, 3P%). DD/TD use PTS/REB/AST only. Codes without DvP data simply drop out.
  const DVP_EXTRA = { "3PM": ["3PA", "3P%"] };
  function matchupCodes(code) {
    const psp = periodSplit(code);
    if (psp) return matchupCodes(psp.base);                 // a quarter / half prop uses its full-game stat's defense-vs-position
    const m = MARKETS[code];
    if (!m) return [code];
    if (m.dd) return ["PTS", "REB", "AST"];
    const parts = m.parts.filter((c) => !/_/.test(c));
    const out = (m.sum ? [code] : []).concat(parts, ...(parts.length === 1 ? [DVP_EXTRA[parts[0]] || []] : []));
    return [...new Set(out)];
  }

  const saved = (() => { try { return JSON.parse(localStorage.getItem("slump.ui") || "{}"); } catch { return {}; } })();
  const state = {
    feed: null, status: null, source: "", fetchedAt: "", hasToken: false, live: {}, appVersion: "",
    sport: sportEnabled(saved.sport) ? saved.sport : "NBA", screen: "board", boardTab: "all", minScore: 0, search: "",
    slip: Array.isArray(saved.slip) ? saved.slip : [], book: BOOKS.includes(saved.book) ? saved.book : "Onyx Odds", slipPayout: typeof saved.slipPayout === "string" ? saved.slipPayout : "",
    notifOn: saved.notifOn !== false, notifRead: new Set(saved.notifRead || []), notifSeen: new Set(saved.notifSeen || []),
    notifOpen: false, expanded: new Set(), scriptOpen: new Set(),
    playerKey: null, propId: null, side: null, window: "L10",
    filters: {}, ranges: {}, wo: new Set(), withs: new Set(), panelTab: "filters", tsMode: "overall", playerTab: "graph", szMode: "player",
    askPropId: null, askSide: null, momentumId: null, recentPlayers: [], updateLabel: "",
    trackingStatus: "", booksStatus: "", tokenTest: "", stake: typeof saved.stake === "number" && saved.stake > 0 && saved.stake <= 1000 ? saved.stake : 1,
  };
  const idx = { props: {}, byGame: {}, byPlayer: {}, games: {}, counts: {}, synthByPlayer: {} };

  function persist() {
    try {
      localStorage.setItem("slump.ui", JSON.stringify({ sport: state.sport, slip: state.slip, book: state.book, notifOn: state.notifOn, stake: state.stake, slipPayout: state.slipPayout,
        notifRead: [...state.notifRead].slice(-600), notifSeen: [...state.notifSeen].slice(-600) }));
    } catch { /* storage optional */ }
  }

  // Plain text for any feed value. A string or number shows as is; an object shows its label field
  // (label / status / name / abbr / summary / details / text / title); anything else shows "—".
  // Never renders "[object Object]".
  function text(v) {
    if (v == null) return "";
    if (typeof v === "string") return v;
    if (typeof v === "number") return isFinite(v) ? String(v) : "—";
    if (typeof v === "boolean") return v ? "Yes" : "No";
    if (Array.isArray(v)) return v.map(text).filter(Boolean).join(", ");
    if (typeof v === "object") {
      for (const k of ["label", "status", "name", "displayName", "abbr", "summary", "details", "text", "title"]) {
        if (typeof v[k] === "string" && v[k].trim()) return v[k];
        if (typeof v[k] === "number" && isFinite(v[k])) return String(v[k]);
      }
      return "—";
    }
    return "—";
  }
  // Injury chip: "Out" / "Day-to-day" with the note as the tooltip.
  function injuryPill(inj) {
    if (!inj) return "";
    const label = typeof inj === "object" ? text(inj.status || inj) : text(inj);
    if (!label || label === "—") return "";
    const note = typeof inj === "object" ? text(inj.note || inj.injury || "") : "";
    return `<span class="inj-pill" title="${esc(note)}">${esc(label)}</span>`;
  }
  function esc(v) {
    return text(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  const num = (v) => (typeof v === "number" && isFinite(v) ? v : null);
  const guard = (p) => (num(p) == null ? null : Math.min(GUARD_HI, Math.max(GUARD_LO, p)));
  const pct = (p, d = 1) => (num(p) == null ? "—" : `${(p * 100).toFixed(d)}%`);
  const fmt = (v, d = 1) => (num(v) == null ? "—" : (Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : v.toFixed(d)));
  const signed = (v, d = 1) => (num(v) == null ? "—" : `${v >= 0 ? "+" : ""}${v.toFixed(d)}`);
  function american(p) {
    if (num(p) == null || p <= 0 || p >= 1) return "—";
    const v = p >= 0.5 ? -(100 * p) / (1 - p) : (100 * (1 - p)) / p;
    return `${v > 0 ? "+" : ""}${Math.round(v)}`;
  }
  function kelly(p, breakeven) {
    if (num(p) == null || num(breakeven) == null || breakeven <= 0 || breakeven >= 1) return null;
    const b = 1 / breakeven - 1;
    return Math.max(0, (b * p - (1 - p)) / b);
  }
  function etTime(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (isNaN(d)) return "";
    return d.toLocaleString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" }) + " ET";
  }
  // Game dates in ET: "Wed Nov 25", and a muted tag when the game is before today's ET date.
  function etDateKey(iso) {
    if (iso == null || iso === "") return null;
    const d = iso instanceof Date ? iso : new Date(iso);
    if (isNaN(d)) return null;
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d).map((x) => [x.type, x.value]));
    return `${p.year}-${p.month}-${p.day}`;
  }
  function etDay(iso) {
    const d = new Date(iso);
    if (!iso || isNaN(d)) return "";
    return d.toLocaleDateString("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric" }).replace(",", "");
  }
  const gameWhen = (iso) => { const day = etDay(iso); return day ? `${day} · ${etTime(iso)}` : ""; };
  // -1 before today's ET date, 0 today, 1 a later ET date (Underdog posts some future games early).
  // null when start is missing — never treat an undated game as today.
  function dayBucket(iso, now = new Date()) {
    const k = etDateKey(iso), today = etDateKey(now);
    if (!k || !today) return null;
    return k < today ? -1 : k > today ? 1 : 0;
  }
  function ageTag(iso, now = new Date()) {
    const b = dayBucket(iso, now);
    if (b == null) return "";
    return b < 0 ? `<span class="age-tag">Earlier</span>` : b > 0 ? `<span class="age-tag">Upcoming</span>` : "";
  }
  function etStamp(iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    if (isNaN(d)) return String(iso);
    return d.toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " ET";
  }
  const initials = (name) => String(name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  const hex = (c) => (c ? (String(c).startsWith("#") ? c : `#${c}`) : "#1f1f1f");
  const sideLabel = (side) => (side === "over" ? "More" : "Less");
  const statShort = (code) => { const sp = periodSplit(code); return sp && !SHORT[code] ? `${sp.per} ${SHORT[sp.base] || LONG[sp.base] || humanize(sp.base)}` : SHORT[code] || LONG[code] || humanize(code); };

  function teamColor(sport, abbr) {
    for (const g of (state.feed && state.feed.games) || []) {
      if (g.sport !== sport || !g.teams) continue;
      for (const t of [g.teams.home, g.teams.away]) if (t && t.abbr === abbr && t.color) return hex(t.color);
    }
    return "#1f1f1f";
  }
  function logoImg(team, cls = "team-logo") {
    if (!team) return "";
    const color = hex(team.color);
    const ab = esc(team.abbr || "?");
    const logo = team.logo && /^https:\/\/a\.espncdn\.com\//.test(team.logo) ? team.logo : "";
    return `<span class="${cls}" style="background:${color}">${logo ? `<img src="${esc(logo)}" alt="" data-fallback="1" />` : ""}<b>${ab}</b></span>`;
  }

  function buildIndex() {
    const f = state.feed;
    idx.props = {}; idx.byGame = {}; idx.byPlayer = {}; idx.games = {}; idx.counts = {}; idx.synthByPlayer = {};
    if (!f) return;
    for (const g of f.games || []) idx.games[g.id] = g;
    for (const p of f.props || []) {
      idx.props[p.id] = p;
      const gid = `${p.sport}|${p.game}`;
      (idx.byGame[gid] = idx.byGame[gid] || []).push(p);
      const pk = `${p.sport}|${p.pk}`;
      (idx.byPlayer[pk] = idx.byPlayer[pk] || []).push(p);
      idx.counts[p.sport] = (idx.counts[p.sport] || 0) + 1;
    }
    if (S.addSyntheticMarkets) S.addSyntheticMarkets();   // player-page boxes for markets with no posted line
    const unmapped = [...new Set((f.props || []).map((p) => p.stat))].filter((c) => !MARKETS[c] && !periodSplit(c));
    if (unmapped.length) console.warn(`[markets] no stat mapping for: ${unmapped.join(", ")} (player page shows the feed's values only)`);
    state.slip = state.slip.filter((l) => (l.manual ? true : l.gl ? gameLegView(l) : idx.props[l.propId] && idx.props[l.propId].sides[l.side]));
  }

  function bestSide(p) {
    let best = null;
    for (const k of ["over", "under"]) {
      const s = p.sides && p.sides[k];
      if (s && (best == null || (s.score || 0) > (p.sides[best].score || 0))) best = k;
    }
    return best;
  }
  const bestScore = (p) => { const b = bestSide(p); return b ? p.sides[b].score || 0 : 0; };
  const player = (key) => (state.feed && state.feed.players && state.feed.players[key]) || null;
  const playerKeyOf = (p) => `${p.sport}|${p.pk}`;
  function gameOf(p) { return idx.games[`${p.sport}|${p.game}`] || null; }

  // per-game values for a stat, aligned with player.log
  function statValues(pl, code) {
    if (!pl) return null;
    if (pl.vals && Array.isArray(pl.vals[code])) return pl.vals[code];
    if (COMBOS[code]) {
      const parts = COMBOS[code];
      return pl.log.map((g) => (parts.every((c) => g.s && num(g.s[c]) != null) ? parts.reduce((a, c) => a + g.s[c], 0) : null));
    }
    return pl.log.map((g) => (g.s && num(g.s[code]) != null ? g.s[code] : null));
  }

  // Defense vs position (NBA): rank 1 allows the least; higher rank = softer for an over.
  function dvpPos(pos) { const p = String(pos || "").toUpperCase()[0]; return ["G", "F", "C"].includes(p) ? p : null; }
  function dvpRank(sport, pos, team, code) {
    if (sport === "NFL") {
      const t = state.feed && state.feed.dvp_nfl && state.feed.dvp_nfl.table;
      const P = String(pos || "").toUpperCase();
      const row = t && t[P] && t[P][team];
      const r = row && row[`${code} rk`];
      return num(r) == null ? null : { rank: r, n: Object.keys(t[P]).length, value: row[code], games: row.games };
    }
    const d = state.feed && state.feed.dvp;
    if (sport !== "NBA" || !d || !d.table) return null;
    const P = dvpPos(pos); if (!P || !d.table[P]) return null;
    const tbl = d.table[P];
    if (!tbl[team]) return null;
    const parts = COMBOS[code] && code !== "STOCKS" ? COMBOS[code] : COMBOS[code] || [code];
    if (parts.length === 1) {
      const r = tbl[team][`${parts[0]} rk`];
      return num(r) == null ? null : { rank: r, n: Object.keys(tbl).length, value: tbl[team][parts[0]] };
    }
    if (!parts.every((c) => num(tbl[team][c]) != null)) return null;
    const sums = Object.entries(tbl).map(([t, row]) => [t, parts.reduce((a, c) => a + (row[c] || 0), 0)]).sort((a, b) => a[1] - b[1]);
    const i = sums.findIndex(([t]) => t === team);
    return { rank: i + 1, n: sums.length, value: sums[i][1] };
  }

  // Quick projection (NBA, GB-66): (season average + what today's opponent allows to his position) / 2.
  // The DvP table holds team totals per position group (G/F/C), so "what OPP allows" is put on this
  // player's scale: season avg x (OPP's allowed to the group / league average allowed to the group).
  // Combos sum their parts. Any missing input -> null (shown as "—"). Display only; not the model.
  const QUICK_TIP = "Quick proj = (his season average + what today's opponent allows to his position) ÷ 2. " +
    "\"Allows\" is his average scaled by what this opponent gives up to his position (G/F/C) vs the league average, " +
    "from this season's defense-vs-position table. Combos add up their parts. A shortcut, not the model; unproven.";
  const QUICK_PARTS = { PTS: ["PTS"], REB: ["REB"], AST: ["AST"], "3PM": ["3PM"], "3PA": ["3PA"], STL: ["STL"], BLK: ["BLK"],
    TO: ["TO"], FGA: ["FGA"], PR: ["PTS", "REB"], PA: ["PTS", "AST"], RA: ["REB", "AST"], PRA: ["PTS", "REB", "AST"], STOCKS: ["STL", "BLK"] };
  function quickProj(p, feedArg) {
    const feed = feedArg || state.feed;
    if (!p || p.sport !== "NBA" || !feed) return null;
    const parts = QUICK_PARTS[String(p.stat || "").toUpperCase()];
    const d = feed.dvp;
    if (!parts || !d || !d.table || !d.league_avg) return null;
    const pl = feed.players && feed.players[`${p.sport}|${p.pk}`];
    const P = dvpPos(pl && pl.pos);
    if (!pl || !P || !d.table[P] || !d.league_avg[P] || !Array.isArray(pl.log) || !pl.log.length) return null;
    const tbl = d.table[P];
    let row = tbl[p.opp];
    if (!row && (typeof S !== "undefined") && S.R && S.R.canon) row = tbl[S.R.canon(p.opp)] || Object.keys(tbl).map((k) => (S.R.canon(k) === S.R.canon(p.opp) ? tbl[k] : null)).find(Boolean);
    if (!row) return null;
    const out = { value: 0, avg: 0, allow: 0, parts: [], pos: P, opp: p.opp, n: 0 };
    for (const c of parts) {
      const xs = pl.log.map((g) => (g && g.s ? num(g.s[c]) : null)).filter((v) => v != null);
      const opp = num(row[c]), lg = num(d.league_avg[P][c]);
      if (!xs.length || opp == null || lg == null || lg <= 0) return null;
      const avg = xs.reduce((a, v) => a + v, 0) / xs.length;
      const allow = avg * (opp / lg);
      out.parts.push({ stat: c, avg, allow, quick: (avg + allow) / 2, n: xs.length });
      out.avg += avg; out.allow += allow; out.value += (avg + allow) / 2; out.n = Math.max(out.n, xs.length);
    }
    return out;
  }
  const quickText = (p) => { const q = quickProj(p); return q ? fmt(q.value) : "—"; };
  function quickCell(p, opts = {}) {
    const q = quickProj(p);
    const tip = q ? QUICK_TIP + " Here: avg " + fmt(q.avg) + ", opp-scaled " + fmt(q.allow) + " (" + q.pos + " vs " + q.opp + ", " + q.n + " games)." : QUICK_TIP + " Missing an input for this one, so no number.";
    return '<span class="quick-proj" title="' + esc(tip) + '">' + (opts.label === false ? "" : '<span class="quick-lbl">Quick proj</span> ') + (q ? '<b>' + esc(fmt(q.value)) + '</b>' : '<b class="dim">—</b>') + '</span>';
  }
  function rankClass(rank, n, side = "over") {
    if (num(rank) == null || !n) return "rank-mid";
    const soft = rank > (2 * n) / 3, tough = rank <= n / 3;
    if (side === "under") return soft ? "rank-bad" : tough ? "rank-good" : "rank-mid";
    return soft ? "rank-good" : tough ? "rank-bad" : "rank-mid";
  }

  // ---- game lines (spread / total / ML) as slip legs. Leg: {propId:"game:<gid>:<market>", gl:gid, market, side}.
  const amerToProb = (a) => (num(a) == null || a === 0 ? null : a > 0 ? 100 / (a + 100) : -a / (-a + 100));
  const amerToDec = (a) => (num(a) == null || a === 0 ? null : a > 0 ? 1 + a / 100 : 1 + 100 / -a);
  const signedNum = (v) => `${v > 0 ? "+" : ""}${v}`;
  // Everything is read off the feed's game object; returns null when that line isn't posted.
  function gameLegView(l) {
    const g = idx.games[l.gl];
    const o = g && g.odds;
    if (!o) return null;
    const team = l.side === "home" ? g.home : g.away, opp = l.side === "home" ? g.away : g.home;
    const sc = g.script || {}, pr = sc.probs || {};
    let line = null, price = null, model = null, label;
    if (l.market === "spread") {
      if (num(o.spread_home) == null) return null;
      line = l.side === "home" ? o.spread_home : -o.spread_home;
      price = num(l.side === "home" ? o.spread_home_price : o.spread_away_price);
      label = `${team} ${signedNum(line)}`;
      model = num(pr[l.side === "home" ? "home_cover" : "away_cover"]);
    } else if (l.market === "total") {
      if (num(o.total) == null) return null;
      line = o.total;
      price = num(l.side === "over" ? o.over_price : o.under_price);
      label = `${g.away}/${g.home} ${l.side === "over" ? "Over" : "Under"} ${o.total}`;
      model = num(pr[l.side]);
    } else if (l.market === "ml") {
      price = num(l.side === "home" ? o.ml_home : o.ml_away);
      if (price == null) return null;
      label = `${team} ML`;
      model = num(pr[l.side === "home" ? "home_win" : "away_win"]);
      if (model == null) model = num(l.side === "home" ? sc.p_home_win : sc.p_away_win);
    } else return null;
    // Older feeds: the only per-market model read is the bottom line; use it only when it is this exact pick.
    if (model == null && sc.bottom && num(sc.bottom.prob_raw) != null && String(sc.bottom.label).toLowerCase() === label.toLowerCase()) model = sc.bottom.prob_raw;
    const implied = amerToProb(price);
    const src = model != null ? "model" : implied != null ? "implied" : "none";
    const prob = model != null ? guard(model) : implied;
    const dec = amerToDec(price);
    const s = { prob, prob_raw: model != null ? model : null, src, price, breakeven: implied,
      ev: model != null && dec ? guard(model) * dec - 1 : null, score: null };
    return { g, team, opp, line, label, s };
  }
  function gamePickText(l) {
    const v = gameLegView(l);
    if (!v) return "";
    const pr = v.s.price != null ? ` (${signedNum(v.s.price)})` : "";
    const sp = v.g.sport;
    if (l.market === "total") return `${sp}: ${v.g.away} ${v.g.home} ${l.side} ${v.line}${pr}`;
    if (l.market === "ml") return `${sp}: ${v.team} ML vs ${v.opp}${pr}`;
    return `${sp}: ${v.team} ${signedNum(v.line)} vs ${v.opp}${pr}`;
  }

  function pickText(p, side) {
    const statText = p.stat === "FANTASY" ? "Fantasy Score" : statTitle(p);
    return `${p.player} ${side} ${p.line} ${statText}`;
  }

  // Guarded (5–85%) next to raw (pre-cap). When calibrated, raw is the mapped chance and model is the unmapped one.
  const RAW_TIP = "Raw = the chance before the 5–85% guard. Unproven; for reference only.";
  const CAL_TIP = "Calibrated: the chance was mapped to held-out hit rates before the 5–85% cap. Raw is that calibrated value before the cap. Model is the unmapped chance. Unproven.";
  function rawOf(s) { return s && num(s.prob_raw) != null ? s.prob_raw : null; }
  function modelOf(s) { return s && s.calibrated && num(s.prob_model) != null ? s.prob_model : null; }
  function hitPair(gp, rp, opts = {}) {
    const g = gp == null ? "—" : opts.combined && gp < GUARD_LO ? "≤5%" : pct(gp, opts.d ?? 0);
    const r = rp == null ? "—" : pct(rp, opts.d ?? 0);
    const model = opts.model;
    const tip = model != null ? `${CAL_TIP} Model before calibration: ${pct(model, 1)}.` : RAW_TIP;
    const cal = model != null ? ` · <span class="raw" title="${esc(tip)}">calibrated</span> · <span class="raw" title="${esc(tip)}">${pct(model, opts.d ?? 0)} model</span>` : "";
    return `<span class="hitpair">${opts.noHit ? "" : "Hit "}<b>${g}</b> guarded · <span class="raw" title="${esc(tip)}">${r} raw</span>${cal}</span>`;
  }
  const sideHit = (s, opts = {}) => hitPair(s ? guard(s.prob) : null, rawOf(s), { ...opts, model: modelOf(s) });

  // "Build today's board" button (board header, empty state, Settings). Status comes from the main process.
  function buildButton(opts = {}) {
    const b = state.build || {};
    const busy = ["dispatching", "queued", "in_progress"].includes(b.phase);
    const cool = !busy && b.cooldownLeftMs > 0;
    const label = busy ? (b.phase === "in_progress" ? "Building… (running)" : b.phase === "dispatching" ? "Dispatching…" : "Building… (waiting in line)") : cool ? `Build today's board (wait ${Math.ceil(b.cooldownLeftMs / 60000)} min)` : "Build today's board";
    const phaseLabel = { dispatching: "Dispatching", queued: "Waiting in line", in_progress: "Running", done: "Done — reloading", failed: "Failed" }[b.phase];
    const status = b.phase && b.phase !== "idle" ? `<span class="build-status ${b.phase}"><b>${esc(phaseLabel || b.phase)}</b> ${esc(b.message || "")}${b.runUrl && b.phase !== "dispatching" ? ` <a href="${esc(b.runUrl)}" target="_blank" rel="noopener" data-open-url="${esc(b.runUrl)}">Open the run</a>` : ""}</span>` : "";
    return `<span class="build-wrap"><button class="${opts.primary ? "btn-blue" : "btn-blue-outline"} btn-build" data-action="build-board" ${busy || cool ? "disabled" : ""}
      title="Starts the full daily board build on GitHub (about 30 minutes). Late-night builds can be missing lines the books haven't posted yet.">🛠️ ${esc(label)}</button>${opts.status === false ? "" : status}</span>`;
  }


  // Green only for a confirmed success (an ET timestamp). Failures — including a
  // GitHub 403 that was saved without the word "failed" — are always red.
  function statusTone(text) {
    const s = String(text || "").replace(/\s+/g, " ").trim();
    if (!s || /not yet/i.test(s)) return "";
    if (/\b(refreshing|pulling|checking|testing|uploading|fetching|starting)\b/i.test(s)) return "";
    if (/failed|\berror\b|\b403\b|\b401\b|\b404\b|\b429\b|timeout|not accessible|denied|forbidden|rejected|blocked|can'?t |cannot |couldn'?t|missing permission|lacks /i.test(s)) return "ev-bad";
    if (/^Last (NBA|app-lines) pull:/i.test(s) && /\bET\b/.test(s)) return "ev-good";
    return "";
  }

  let toastTimer = null;
  function toast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 3800);
  }

  function emptyState(title, body, extra = "") {
    return `<div class="empty-state"><div class="empty-crown"><img src="./logo.png" alt="" /></div><div class="empty-title">${esc(title)}</div><div class="empty-body">${esc(body)}</div>${extra}</div>`;
  }

  return { text, injuryPill, GUARD_LO, GUARD_HI, GREEN, RED, SPORTS, ALL_SPORTS, ENABLED_SPORTS, sportEnabled, filterFeed, NAV, BOOKS, COMBOS, state, idx, persist, esc, num, guard, pct, fmt, signed, ENABLED_APPS, ALL_APPS, appEnabled,
    american, kelly, etTime, etStamp, initials, hex, sideLabel, statShort, statLong, statTitle, humanize, label, teamColor, logoImg, buildIndex, bestSide, bestScore,
    periodSplit, player, playerKeyOf, gameOf, statValues, dvpPos, dvpRank, rankClass, pickText, FOLLOWED, matchupCodes, NO_PRICE_BOOKS, legPricedFor, gameLegView, gamePickText, amerToProb, toast, emptyState, buildButton, statusTone, TODAY_SPORTS, MARKETS, etDateKey, etDay, gameWhen, ageTag, dayBucket, hitPair, modelOf, RAW_TIP, CAL_TIP, sideHit, rawOf, quickProj, quickText, quickCell, QUICK_TIP, render: () => {} };
})();
