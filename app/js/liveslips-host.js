/* Phone host for Live slips (desktop 1.8.4). Logic and markup come from the desktop's liveslips-core.js and
   boxgrade.js (js/desktop, unchanged). Reads the phone tracker (localStorage "slump.ledger") and never writes it.
   Pulls public ESPN box scores for only the games that have live legs, every 60 s while this screen is open. */
"use strict";
(function () {
  const LS = window.LiveSlips;
  if (!LS || !window.Views) return;
  const PATHS = { NBA: "basketball/nba", NFL: "football/nfl" };
  const ALIAS = { NYK: "NY", GSW: "GS", SAS: "SA", NOP: "NO", NOLA: "NO", UTA: "UTAH", WAS: "WSH", PHO: "PHX", BRK: "BKN", CHO: "CHA" };
  const ui = { days: {}, updated: null, loading: false, error: "" };
  const slips = () => (window.Tracker && Tracker.load ? Tracker.load() : []);
  const onTab = () => (location.hash || "").replace(/^#\//, "").split("/")[0] === "liveslips";
  const aliasSet = (teams) => { const s = new Set(); for (const t of teams || []) { const a = String(t).toUpperCase(); s.add(a); if (ALIAS[a]) s.add(ALIAS[a]); for (const k of Object.keys(ALIAS)) if (ALIAS[k] === a) s.add(k); } return s; };

  const NBA_KEYS = { points: "PTS", rebounds: "REB", assists: "AST", steals: "STL", blocks: "BLK", turnovers: "TO" };
  const SPLITS = { "threePointFieldGoalsMade-threePointFieldGoalsAttempted": ["3PM", "3PA"], "3PT": ["3PM", "3PA"] };
  const NFL_KEYS = { passingYards: "PASS_YDS", passingTouchdowns: "PASS_TDS", rushingAttempts: "RUSH_ATT", rushingYards: "RUSH_YDS",
    receptions: "RECEPTIONS", receivingYards: "REC_YDS" };
  const n = (v) => { const x = parseFloat(String(v == null ? "" : v).replace(/,/g, "")); return isFinite(x) ? x : null; };
  // Same player rows as the desktop feed-client playersFromSummary.
  function playersFromSummary(sport, json) {
    const rows = new Map(), dnp = [];
    for (const side of ((json || {}).boxscore || {}).players || []) {
      const team = (side.team || {}).abbreviation || "";
      for (const cat of side.statistics || []) {
        const keys = cat.keys || [], cname = cat.name || "";
        for (const a of cat.athletes || []) {
          const ath = a.athlete || {}, id = String(ath.id || ""), v = a.stats || [];
          if (sport === "NBA" && (a.didNotPlay || !v.length)) { dnp.push([id, ath.displayName || "", team, a.reason || "DNP"]); continue; }
          const rec = rows.get(id) || [id, ath.displayName || "", team, (ath.position || {}).abbreviation || "", {}];
          const t = rec[4];
          if (sport === "NBA") {
            for (const [k, code] of Object.entries(NBA_KEYS)) if (keys.includes(k)) t[code] = n(v[keys.indexOf(k)]);
            for (const [k, [m, att]] of Object.entries(SPLITS)) if (keys.includes(k)) {
              const [mm, aa] = String(v[keys.indexOf(k)]).split("-").concat(["", ""]).slice(0, 2);
              t[m] = n(mm); t[att] = n(aa);
            }
          } else {
            if (cname === "passing" && keys.includes("completions/passingAttempts")) {
              const [c, att] = String(v[keys.indexOf("completions/passingAttempts")]).split("/").concat(["", ""]).slice(0, 2);
              t.COMPLETIONS = n(c); t.ATTEMPTS = n(att);
            }
            for (const [k, code] of Object.entries(NFL_KEYS)) if (keys.includes(k)) t[code] = n(v[keys.indexOf(k)]);
          }
          for (const k of Object.keys(t)) if (t[k] === null) delete t[k];
          rows.set(id, rec);
        }
      }
    }
    // 1.8.6: NBA quarter / half totals from the same summary (desktop periods-core.js); only players whose periods add up to the box.
    let periods = {};
    if (sport === "NBA" && window.PeriodsCore) { try { periods = window.PeriodsCore.nbaPeriodStats(json); } catch { periods = {}; } }
    return { players: [...rows.values()], dnp, periods };
  }

  async function espnDay(sport, date, teams) {
    const path = PATHS[sport];
    if (!path) return null;
    const base = (window.__lsEspnBase || "https://site.api.espn.com") + `/apis/site/v2/sports/${path}`;
    const sb = await (await fetch(`${base}/scoreboard?dates=${date.replace(/-/g, "")}&limit=200`)).json();
    const events = ((sb && sb.events) || []).map((e) => {
      const comp = (e.competitions || [])[0] || {}, tm = {};
      for (const c of comp.competitors || []) tm[c.homeAway] = c.team && c.team.abbreviation;
      const typ = (comp.status && comp.status.type) || {};
      return { id: String(e.id), start: e.date || null, state: typ.state || "", home: tm.home || null, away: tm.away || null, detail: typ.shortDetail || typ.detail || "", players: [], dnp: [] };
    });
    const want = teams && teams.length ? aliasSet(teams) : null;
    for (const ev of events) {
      if (ev.state !== "post" && ev.state !== "in") continue;
      if (want && ![ev.home, ev.away].some((t) => t && want.has(String(t).toUpperCase()))) continue;
      try {
        const res = await fetch(`${base}/summary?event=${ev.id}`);
        if (!res.ok) continue;
        const p = playersFromSummary(sport, await res.json());
        ev.players = p.players; ev.dnp = p.dnp;
        if (p.periods && Object.keys(p.periods).length) ev.periods = p.periods;
      } catch { /* other games can still show */ }
    }
    return { date, sport, games: events };
  }

  async function refresh() {
    if (!onTab()) return;
    ui.loading = true; ui.error = "";
    rerender();
    const errs = [];
    for (const { sport, date, teams } of LS.daysNeeded(slips(), LS.etDate())) {
      try {
        const d = await espnDay(sport, date, teams);
        if (d) ui.days[`${sport}|${date}`] = BoxGrade.normalizeDay(d);
      } catch { errs.push("Could not reach ESPN for live box scores."); }
    }
    ui.loading = false; ui.updated = Date.now(); ui.error = errs[0] || "";
    if (onTab()) rerender();
  }
  const rerender = () => { if (window.SlumpApp && SlumpApp.render) SlumpApp.render(); };
  const poller = LS.makePoller(refresh);

  function render() {
    return `<div class="ls-phone">${LS.render(LS.build(slips(), ui.days, LS.etDate()), ui)}</div>`;
  }
  function bind() {
    const b = document.querySelector("[data-ls-refresh]");
    if (b) b.addEventListener("click", () => poller.tick());
    sync();
  }
  Views.screens.liveslips = { title: "Live slips", icon: "🔴", sub: "Slips still open today, leg by leg, updated every 60 s", render, bind, noFeed: true };
  // Poll only while the Live slips screen is showing.
  const sync = () => { if (onTab()) poller.start(); else poller.stop(); };
  window.addEventListener("hashchange", sync);
  LS._poller = poller;
  LS._sync = sync;
})();
