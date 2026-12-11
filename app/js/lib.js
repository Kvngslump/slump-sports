/* Shared helpers ported from the desktop Electron renderer (app/js/core.js).
   Every number on screen comes from the feed. Missing data shows "—" or "data unavailable". */
"use strict";

const GUARD_LO = 0.05, GUARD_HI = 0.85;
const ENABLED_SPORTS = ["MLB", "NBA", "NFL"];
const ENABLED_APPS = ["Onyx Odds", "Chalkboard", "Underdog", "Kalshi", "PrizePicks", "Dabble"];
const SHORT = {
  PTS: "PTS", REB: "REB", AST: "AST", "3PM": "3PM", STL: "STL", BLK: "BLK", TO: "TO",
  PR: "P+R", PA: "P+A", RA: "R+A", PRA: "PRA", STOCKS: "STL+BLK", FANTASY: "FPTS",
  DD: "Dbl-Dbl", TD: "Trp-Dbl", PASS_YDS: "Pass Yds", PASS_TDS: "Pass TD",
  ATTEMPTS: "Pass Att", COMPLETIONS: "Comp", INTS: "INT", RUSH_YDS: "Rush Yds",
  RUSH_ATT: "Rush Att", REC_YDS: "Rec Yds", RECEPTIONS: "Rec", TARGETS: "Tgts",
  RUSH_REC_YDS: "Rush+Rec", PASS_RUSH_YDS: "Pass+Rush", ANYTIME_TD: "Any TD",
  SPREAD: "Spread", GAME_TOTAL: "Total", TEAM_TOTAL: "Team Total", ML: "Moneyline",
  HITS: "Hits", TB: "Total Bases", K: "Strikeouts", HR: "Home Runs", RBI: "RBIs", RUNS: "Runs", HRR: "H+R+RBI",
};
/* One label map for everything shown on screen. Data keys never change; only what is painted.
   Anything not in the map goes through humanize() so a raw snake_case key never reaches the screen. */
const LONG = {
  PTS: "Points", REB: "Rebounds", AST: "Assists", "3PM": "3-Pointers Made", "3PA": "3-Pointers Attempted", STL: "Steals", BLK: "Blocks",
  TO: "Turnovers", PR: "Pts+Reb", PA: "Pts+Ast", RA: "Reb+Ast", PRA: "Pts+Reb+Ast", STOCKS: "Blocks+Steals", FANTASY: "Fantasy Score",
  DD: "Double-Double", TD: "Triple-Double", PASS_YDS: "Pass Yds", PASS_TDS: "Pass TDs", ATTEMPTS: "Pass Attempts", COMPLETIONS: "Completions",
  INTS: "Interceptions", RUSH_YDS: "Rush Yds", RUSH_ATT: "Rush Attempts", REC_YDS: "Receiving Yds", RECEPTIONS: "Receptions", TARGETS: "Targets",
  RUSH_REC_YDS: "Rush+Rec Yds", PASS_RUSH_YDS: "Pass+Rush Yds", ANYTIME_TD: "Anytime TD", SPREAD: "Spread", GAME_TOTAL: "Game Total",
  TEAM_TOTAL: "Team Total", ML: "Moneyline", HITS: "Hits", TB: "Total Bases", K: "Strikeouts", HR: "Home Runs", RBI: "RBIs", HRR: "Hits+Runs+RBIs",
  player_points: "Points", player_rebounds: "Rebounds", player_assists: "Assists", player_threes: "3-Pointers Made", player_blocks: "Blocks",
  player_steals: "Steals", player_turnovers: "Turnovers", player_points_rebounds_assists: "Pts+Reb+Ast", player_points_rebounds: "Pts+Reb",
  player_points_assists: "Pts+Ast", player_rebounds_assists: "Reb+Ast", pts_reb_ast: "Pts+Reb+Ast", pts_reb: "Pts+Reb", pts_ast: "Pts+Ast", reb_ast: "Reb+Ast",
  player_pass_yds: "Pass Yds", player_pass_tds: "Pass TDs", player_rush_yds: "Rush Yds", player_reception_yds: "Receiving Yds", player_receptions: "Receptions",
  player_rush_attempts: "Rush Attempts", player_anytime_td: "Anytime TD", pitcher_strikeouts: "Strikeouts", batter_hits: "Hits", batter_total_bases: "Total Bases",
  batter_home_runs: "Home Runs", batter_rbis: "RBIs",
  board_history: "Board history", nov_import: "November import", in_app_ledger: "In-app ledger",
};
const ABBR = { NBA: "NBA", NFL: "NFL", MLB: "MLB", TD: "TD", TDS: "TDs", YDS: "Yds", ATT: "Att", PTS: "Pts", REB: "Reb", AST: "Ast", EV: "EV",
  CLV: "CLV", ML: "ML", DVP: "DvP", ID: "ID", ET: "ET", L5: "L5", L10: "L10", L20: "L20", H2H: "H2H", B2B: "B2B", OT: "OT", "3PM": "3PM", "3PT": "3PT", PCT: "%" };
function humanize(key) {
  const s = String(key == null ? "" : key);
  if (!/[_]/.test(s) && !/^[a-z]+[A-Z]/.test(s)) return s;
  const words = s.replace(/([a-z])([A-Z])/g, "$1 $2").split(/[_\s]+/).filter(Boolean);
  const SMALL = new Set(["vs", "of", "and", "per", "to", "the", "a", "in"]);
  const ws = words.length > 1 && /^(player|pitcher|batter)$/i.test(words[0]) ? words.slice(1) : words;
  return ws.map((w, i) => { const u = w.toUpperCase(); if (ABBR[u]) return ABBR[u]; const l = w.toLowerCase(); return i > 0 && SMALL.has(l) ? l : l[0].toUpperCase() + l.slice(1); }).join(" ");
}
const statLong = (code) => LONG[code] || SHORT[code] || humanize(code);
const label = (key) => LONG[key] || humanize(key);

function sportEnabled(id) { return ENABLED_SPORTS.includes(String(id || "").toUpperCase()); }
function appEnabled(name) { return ENABLED_APPS.includes(String(name || "Underdog").trim() || "Underdog"); }

/* Older feeds tag the book's own price as "(your text)" (a grader label for typed picks). The price is the
   book's; name the book instead. Fixed at the source in sportstool-app; this covers feeds built before that. */
const YOUR_TEXT = /\s*\(your text\)\s*$/i;
function relabelPrices(p) {
  if (!p || !p.sides) return p;
  let changed = false;
  const sides = {};
  for (const [k, s] of Object.entries(p.sides)) {
    if (s && typeof s.price_label === "string" && YOUR_TEXT.test(s.price_label)) {
      sides[k] = { ...s, price_label: s.price_label.replace(YOUR_TEXT, ` (${p.line_source || p.source || "Underdog"})`) };
      changed = true;
    } else sides[k] = s;
  }
  return changed ? { ...p, sides } : p;
}

/* Game notes with the injury lines rebuilt from this sport's ESPN list (older feeds mixed NBA and NFL
   teams that share an abbreviation, e.g. PHI). Same wording and statuses as the pipeline. */
const INJ_STATUSES = ["out", "doubtful", "questionable", "day-to-day"];
function injuryLines(feed, g) {
  const list = (feed && feed.injuries && feed.injuries[g.sport]) || null;
  if (!Array.isArray(list)) return null;
  return [g.away, g.home].map((abbr) => {
    const rows = list.filter((x) => x && x.team === abbr && INJ_STATUSES.includes(String(x.status || "").toLowerCase()));
    if (!rows.length) return `${abbr}: no one listed out or questionable on ESPN's injury report.`;
    return `${abbr} injury report (ESPN): ` + rows.slice(0, 6).map((x) => `${x.player} (${x.status}${x.injury ? ", " + x.injury : ""})`).join("; ") + ".";
  });
}
function gameNotes(feed, g) {
  const paras = ((g && g.script && g.script.paras) || []).map(String);
  const inj = g ? injuryLines(feed, g) : null;
  if (!inj) return paras;
  const isInj = (t) => /injury report \(ESPN\)|no one listed out or questionable/i.test(t);
  return inj.concat(paras.filter((t) => !isInj(t)));
}

/* Market name without a leading "Player Name:" (some feeds repeat it). */
function statTitle(p) {
  const s = String((p && (p.stat_name || statShort(p.stat))) || "");
  const pre = `${(p && p.player) || ""}:`;
  return pre.length > 1 && s.toLowerCase().startsWith(pre.toLowerCase()) ? s.slice(pre.length).trim() : s;
}

function filterFeed(f) {
  if (!f || typeof f !== "object") return f;
  const keep = (x) => sportEnabled(x && x.sport) && appEnabled((x && (x.line_source || x.source)) || "Underdog");
  const pick = (o) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => sportEnabled(String(k).split("|")[0])));
  return {
    ...f,
    sports: (f.sports || []).filter(sportEnabled),
    props: (f.props || []).filter((x) => keep(x) && !isPaused(x)).map(relabelPrices),
    games: (f.games || []).filter((x) => sportEnabled(x && x.sport)),
    players: f.players ? pick(f.players) : f.players,
    injuries: f.injuries ? pick(f.injuries) : f.injuries,
  };
}

function text(v) {
  if (v == null) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "—";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (Array.isArray(v)) return v.map(text).filter(Boolean).join(", ");
  if (typeof v === "object") {
    for (const k of ["label", "status", "name", "displayName", "abbr", "summary", "details", "text", "title"]) {
      if (typeof v[k] === "string" && v[k].trim()) return v[k];
      if (typeof v[k] === "number" && Number.isFinite(v[k])) return String(v[k]);
    }
    return "—";
  }
  return "—";
}
function esc(v) {
  return text(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function num(v) { return typeof v === "number" && Number.isFinite(v) ? v : null; }
function guard(p) { return num(p) == null ? null : Math.min(GUARD_HI, Math.max(GUARD_LO, p)); }
function pct(p, d = 0) { return num(p) == null ? "—" : `${(p * 100).toFixed(d)}%`; }
function fmt(v, d = 1) {
  if (num(v) == null) return "—";
  return Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : v.toFixed(d);
}
function initials(name) {
  return String(name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
}
// 1.8.6 quarter / half props: PTS_1Q, PRA_1H ... shown as "1Q PTS" / "1H Pts+Reb+Ast".
const PERIOD_RE = /^(.+)_(1Q|2Q|3Q|4Q|1H|2H)$/;
function periodSplit(code) { const m = PERIOD_RE.exec(String(code || "")); return m ? { base: m[1], per: m[2] } : null; }
function statShort(code) { const sp = periodSplit(code); return sp && !SHORT[code] ? `${sp.per} ${SHORT[sp.base] || LONG[sp.base] || humanize(sp.base)}` : SHORT[code] || LONG[code] || humanize(code); }
function sideLabel(side) { return side === "over" ? "More" : side === "under" ? "Less" : text(side); }
function hex(c) { return c ? (String(c).startsWith("#") ? c : `#${c}`) : "#1f1f1f"; }

function etTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d)) return "";
  return d.toLocaleString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" }) + " ET";
}
function etStamp(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d)) return String(iso);
  return d.toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " ET";
}
function etDateKey(iso) {
  if (iso == null || iso === "") return null;
  const d = iso instanceof Date ? iso : new Date(iso);
  if (isNaN(d)) return null;
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
function dayBucket(iso, now = new Date()) {
  const k = etDateKey(iso), today = etDateKey(now);
  if (!k || !today) return null;
  return k < today ? -1 : k > today ? 1 : 0;
}

function bestSide(p) {
  let best = null;
  for (const k of ["over", "under"]) {
    const s = p.sides && p.sides[k];
    if (s && (best == null || (s.score || 0) > (p.sides[best].score || 0))) best = k;
  }
  return best;
}
function bestScore(p) { const b = bestSide(p); return b ? (p.sides[b].score || 0) : 0; }
function playerKeyOf(p) { return `${p.sport}|${p.pk}`; }
function pickText(p, side) {
  const statText = p.stat === "FANTASY" ? "Fantasy Score" : p.stat_name || p.stat;
  return `${p.player} ${sideLabel(side)} ${p.line} ${statText}`;
}

function teamColor(games, sport, abbr) {
  for (const g of games || []) {
    if (g.sport !== sport || !g.teams) continue;
    for (const t of [g.teams.home, g.teams.away]) {
      if (t && t.abbr === abbr && t.color) return hex(t.color);
    }
  }
  return "#1f1f1f";
}

function hitLine(info) {
  if (!info) return "";
  const n = num(info.n10);
  const h = num(info.hit10);
  if (n == null || n <= 0 || h == null) return "";
  const hits = Math.round(h * n);
  return `L${n} ${hits}/${n}`;
}

function payoutTable(feed, book, userTables) {
  const user = userTables && userTables[book];
  if (user && (user.power || user.mult != null)) return { ...user, user: true };
  const t = feed && feed.payouts && feed.payouts[book];
  if (t && t.power) return t;
  return null;
}
function powerMult(table, n) {
  if (!table || !table.power) return null;
  const v = table.power[String(n)] ?? table.power[n];
  return num(v);
}

const signedNum = (v) => (num(v) == null ? "—" : `${v > 0 ? "+" : ""}${v}`);
/* A game-line leg ({market: spread|total|ml, side}) read from the game's own odds. The model read is
   shown for information only; slips never use it for a combined chance. */
function gameLegView(g, gl) {
  if (!g || !gl) return null;
  const o = g.odds || {}, pr = (g.script && g.script.probs) || {};
  const sh = num(o.spread_home);
  let label = null, prob = null, price = null, line = null;
  if (gl.market === "spread" && sh != null) {
    line = gl.side === "home" ? sh : -sh;
    label = `${gl.side === "home" ? g.home : g.away} ${signedNum(line)}`;
    if (num(pr.home_cover) != null) prob = gl.side === "home" ? pr.home_cover : 1 - pr.home_cover;
  } else if (gl.market === "total" && num(o.total) != null) {
    line = o.total;
    label = `${g.away}/${g.home} ${gl.side === "over" ? "Over" : "Under"} ${o.total}`;
    if (num(pr.over) != null) prob = gl.side === "over" ? pr.over : 1 - pr.over;
  } else if (gl.market === "ml") {
    price = gl.side === "home" ? num(o.ml_home) : num(o.ml_away);
    if (price != null) label = `${gl.side === "home" ? g.home : g.away} ML ${signedNum(price)}`;
    if (num(pr.home_win) != null) prob = gl.side === "home" ? pr.home_win : 1 - pr.home_win;
  }
  return label ? { label, line, price, prob: g.model_ok === false ? null : prob } : null;
}
/* Expected multiplier of a flex table when every leg has a chance: sum over hits of P(hits) * pays. */
function flexExpected(probs, pays) {
  if (!probs.length || !pays) return null;
  let dist = [1];
  for (const p0 of probs) {
    const p = guard(p0); if (p == null) return null;
    const nx = new Array(dist.length + 1).fill(0);
    dist.forEach((v, k) => { nx[k] += v * (1 - p); nx[k + 1] += v * p; });
    dist = nx;
  }
  return dist.reduce((a, v, k) => a + v * (num(pays[String(k)]) || 0), 0);
}

function independentChance(legs) {
  if (!legs.length) return null;
  let p = 1;
  for (const l of legs) {
    const g = guard(l.prob);
    if (g == null) return null;
    p *= g;
  }
  return p;
}

function redact(text0) {
  return String(text0 || "")
    .replace(/gh[pousr]_[A-Za-z0-9_]{10,}/g, "[redacted]")
    .replace(/github_pat_[A-Za-z0-9_]{10,}/g, "[redacted]")
    .replace(/(authorization|token)\s*[:=]\s*\S+/gi, "$1: [redacted]");
}


// Combo stats -> parts (engine rule), and per-game values aligned with player.log (ported from desktop core.js).
const COMBOS = { PR: ["PTS", "REB"], PA: ["PTS", "AST"], RA: ["REB", "AST"], PRA: ["PTS", "REB", "AST"], STOCKS: ["STL", "BLK"],
  PASS_RUSH_YDS: ["PASS_YDS", "RUSH_YDS"], RUSH_REC_YDS: ["RUSH_YDS", "REC_YDS"] };
function statValues(pl, code) {
  if (!pl) return null;
  if (pl.vals && Array.isArray(pl.vals[code])) return pl.vals[code];
  const log = pl.log || [];
  if (COMBOS[code]) {
    const parts = COMBOS[code];
    return log.map((g) => (parts.every((c) => g.s && num(g.s[c]) != null) ? parts.reduce((a, c) => a + g.s[c], 0) : null));
  }
  return log.map((g) => (g.s && num(g.s[code]) != null ? g.s[code] : null));
}
// Name key used by feed.style (desktop proplab.js norm()).
function teamKey(abbr, teams) {
  const aliases = { NYK: "NY", GSW: "GS", SAS: "SA", NOP: "NO", NOLA: "NO", UTA: "UTAH", WAS: "WSH", PHO: "PHX", BRK: "BKN", CHO: "CHA" };
  const a = String(abbr || "").toUpperCase().trim();
  const mapped = aliases[a] || a;
  if (!teams) return mapped;
  if (teams[mapped]) return mapped;
  if (teams[a]) return a;
  return mapped;
}
function styleNorm(name) {
  let s = String(name || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\x00-\x7f]/g, "");
  s = s.replace(/[.'’`-]/g, "").trim().replace(/\s+(jr|sr|ii|iii|iv|v)$/, "");
  return s.replace(/\s+/g, " ").trim();
}
// Unrecognised quarter / half stat names stay hidden. Player quarter / half props with a known code (PTS_1Q ...) are shown (1.8.6, unproven).
const PAUSED_RE = /(^|_)(Q[1-4]|[1-4]Q|1H|2H|H1|H2)(_|$)|QUARTER|HALF/i;
function isPaused(p) { if (periodSplit(p && p.stat)) return false; return PAUSED_RE.test(String((p && p.stat) || "")) || PAUSED_RE.test(String((p && p.stat_name) || "")); }

window.Lib = {
  GUARD_LO, GUARD_HI, ENABLED_SPORTS, ENABLED_APPS, SHORT,
  sportEnabled, appEnabled, filterFeed, text, esc, num, guard, pct, fmt, initials,
  statShort, statLong, periodSplit, label, humanize, sideLabel, hex, etTime, etStamp, etDateKey, dayBucket, bestSide, bestScore,
  playerKeyOf, pickText, statValues, statTitle, injuryLines, gameNotes, styleNorm, teamKey, isPaused, COMBOS, teamColor, hitLine, payoutTable, powerMult, gameLegView, flexExpected, signedNum, independentChance, redact,
};
