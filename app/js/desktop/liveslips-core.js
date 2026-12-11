/* Vendored unchanged from slump-desktop app/js/liveslips-core.js @ f12674a by tools/sync-desktop.sh. Edit the desktop copy, then re-sync. */
/* 1.8.4 Live slips: a read-only view of logged slips whose legs are still open today or whose games are
   in progress. Uses the same box-score grading (BoxGrade) on COPIES of the slips; it never stores the
   ledger, never changes final grading rules, and never writes to the tracker sheet.
   Works on the desktop (S.L ledger) and the phone (window.Tracker), which vendors this file unchanged. */
"use strict";
(function (root) {
  const LS = {};
  const BG = () => root.BoxGrade || (typeof BoxGrade !== "undefined" ? BoxGrade : null);
  const num = (v) => (typeof v === "number" && isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && isFinite(+v) ? +v : null);
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  LS.REFRESH_MS = 60000;
  LS.SPORTS = ["NBA", "NFL", "MLB"];

  LS.etDate = function (d) {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d || new Date()).map((x) => [x.type, x.value]));
    return `${p.year}-${p.month}-${p.day}`;
  };
  LS.shiftDate = function (key, days) {
    const [y, m, d] = String(key).split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d + days, 12)).toISOString().slice(0, 10);
  };
  const legDate = (l, s) => String((l && l.date) || (s && s.date) || "").slice(0, 10);
  const up = (v) => String(v || "").toUpperCase().trim();
  const isGameLeg = (l) => BG() ? BG().isGameLeg(l) : ["SPREAD", "GAME_TOTAL", "TEAM_TOTAL", "ML"].includes(up(l && l.stat));
  // A leg is still open when it is pending, or it was cleared early from a live game (not final yet).
  const open = (l) => !!l && (l.result === "pending" || l.result == null || l.final === false);

  // Slips worth looking at: any open leg dated today or yesterday (late games cross midnight ET),
  // or a leg already marked live.
  LS.candidates = function (slips, today) {
    const y = LS.shiftDate(today, -1);
    return (slips || []).filter((s) => s && Array.isArray(s.legs) && s.legs.some((l) => {
      const d = legDate(l, s);
      return (d === today || d === y) && (open(l) || !!l.live);
    }));
  };

  // Sport/date pairs to fetch, with the teams involved so only those games' box scores are pulled.
  LS.daysNeeded = function (slips, today) {
    const m = new Map();
    for (const s of LS.candidates(slips, today)) for (const l of s.legs) {
      const d = legDate(l, s), sp = up(l.sport);
      if (!LS.SPORTS.includes(sp) || !/^\d{4}-\d{2}-\d{2}$/.test(d) || isGameLeg(l)) continue;
      if (!(open(l) || l.live)) continue;
      const k = `${sp}|${d}`;
      const e = m.get(k) || { sport: sp, date: d, teams: new Set(), all: false };
      if (l.team) e.teams.add(up(l.team)); else e.all = true;
      if (l.opp) e.teams.add(up(l.opp));
      m.set(k, e);
    }
    return [...m.values()].map((e) => ({ sport: e.sport, date: e.date, teams: e.all ? null : [...e.teams] }));
  };

  function findGame(day, leg) {
    if (!day || !BG()) return null;
    const hit = BG().findInDay(day, leg.player || "", leg.team);
    if (hit) return hit;
    const t = up(leg.team), o = up(leg.opp);
    const g = (day.games || []).find((x) => (t && (up(x.home) === t || up(x.away) === t)) || (o && (up(x.home) === o || up(x.away) === o)));
    return g ? { kind: "none", game: g } : null;
  }

  // Leg view: {state: cleared|lost|push|live|pre|pending|manual, value, line, pct, status}
  LS.legView = function (leg, slip, days) {
    const line = num(leg.line), side = leg.side === "under" ? "under" : "over";
    const d = legDate(leg, slip), sp = up(leg.sport);
    const day = days && days[`${sp}|${d}`];
    const base = { leg, line, side, value: null, pct: 0, status: "", state: "pending" };
    if (isGameLeg(leg)) {
      const st = leg.result === "hit" ? "cleared" : leg.result === "miss" ? "lost" : leg.result === "push" || leg.result === "void" ? "push" : "manual";
      return Object.assign(base, { state: st, value: num(leg.actual), status: st === "manual" ? "Game line · grade in Tracker" : "Game line" });
    }
    // Already graded for good from a final source: keep the saved result.
    if (!open(leg) && leg.result !== "pending") {
      const st = leg.result === "hit" ? "cleared" : leg.result === "miss" ? "lost" : "push";
      const v = num(leg.actual);
      return Object.assign(base, { state: st, value: v, pct: LS.pct(v, line, side, st), status: leg.result === "void" ? "Void" : "Final" });
    }
    const found = findGame(day, leg);
    const g = found && found.game;
    let graded = leg;
    if (day && BG()) graded = BG().gradeLeg(Object.assign({}, leg), { date: d, boxDay: day });
    const liveVal = graded.live && num(graded.live.value) != null ? num(graded.live.value) : null;
    const detail = g ? String(g.detail || "") : "";
    if (g && BG() && BG().isFinal(g)) {
      const st = graded.result === "hit" ? "cleared" : graded.result === "miss" ? "lost" : graded.result === "push" || graded.result === "void" ? "push" : "pending";
      const v = num(graded.actual);
      return Object.assign(base, { state: st, value: v, pct: LS.pct(v, line, side, st), status: graded.result === "void" ? "Did not play" : st === "pending" ? (graded.ungradable ? `${detail || "Final"} · no quarter/half box score (enter it in Tracker)` : `${detail || "Final"} · waiting`) : detail || "Final" });
    }
    if (g && g.state === "in") {
      let v = liveVal;
      if (v == null && found.kind === "played" && BG()) v = BG().bagVal(found.player.stats, leg.stat);
      let st = "live";
      if (v != null && line != null) {
        if (side === "over" && v > line) st = "cleared";
        if (side === "under" && v > line) st = "lost";
      }
      if (graded.result === "hit" && graded.final === false) st = "cleared";
      return Object.assign(base, { state: st, value: v, pct: LS.pct(v, line, side, st), status: detail || "Live", live: true });
    }
    if (g && g.state === "pre") return Object.assign(base, { state: "pre", status: detail || "Not started" });
    if (g && g.state === "post") return Object.assign(base, { state: "pending", status: detail || "No stats" });
    // No box loaded: fall back to what the tracker already saved on the leg.
    if (leg.live && num(leg.live.value) != null) {
      const v = num(leg.live.value);
      const st = leg.result === "hit" && leg.final === false ? "cleared" : side === "under" && line != null && v > line ? "lost" : "live";
      return Object.assign(base, { state: st, value: v, pct: LS.pct(v, line, side, st), status: leg.live.detail || "Live", live: true });
    }
    return Object.assign(base, { status: day ? "Game not found" : "No box score yet" });
  };

  // Over: progress toward going over the line. Under: how much of the line has been used up.
  LS.pct = function (v, line, side, st) {
    if (st === "cleared" && side === "over") return 100;
    if (st === "cleared" || st === "lost") { if (v == null) return st === "cleared" ? 100 : 0; }
    if (v == null) return 0;
    if (line == null || line <= 0) return v > 0 ? 100 : 0;
    return Math.max(0, Math.min(100, Math.round((v / (side === "over" ? line + 0.5 : line)) * 100)));
  };

  // Slip status: busted, alive (every needed leg cleared), or needs X more.
  LS.slipStatus = function (slip, views) {
    const n = views.length;
    const lost = views.filter((v) => v.state === "lost").length;
    const cleared = views.filter((v) => v.state === "cleared").length;
    const push = views.filter((v) => v.state === "push").length;
    const left = n - lost - cleared - push;
    if (slip.type === "flex") {
      const keys = slip.flex ? Object.keys(slip.flex).map(Number).filter((k) => num(+slip.flex[k]) > 0) : [];
      const need = keys.length ? Math.min(...keys) : Math.max(1, n - 2);   // flex pays down to n-2 hits unless you typed otherwise
      const maxHits = cleared + left + push;
      if (maxHits < need) return { kind: "busted", text: "Busted", cleared, need };
      if (cleared >= need) return { kind: "alive", text: "Alive · enough legs cleared", cleared, need };
      const x = need - cleared;
      return { kind: "needs", text: `Needs ${x} more`, x, cleared, need };
    }
    if (lost > 0) return { kind: "busted", text: "Busted", cleared };
    if (left === 0) return { kind: "alive", text: cleared ? "Alive · all legs cleared" : "Alive", cleared };
    return { kind: "needs", text: `Needs ${left} more`, x: left, cleared };
  };

  // Build the tab model. Read-only: slips are never modified.
  LS.build = function (slips, days, today) {
    today = today || LS.etDate();
    const out = [];
    for (const s of LS.candidates(slips, today)) {
      const views = s.legs.map((l) => LS.legView(l, s, days || {}));
      const anyLive = views.some((v) => v.live);
      const todayIdx = s.legs.map((l, i) => (legDate(l, s) === today ? i : -1)).filter((i) => i >= 0);
      const pendingToday = todayIdx.some((i) => !["cleared", "lost", "push"].includes(views[i].state) || s.legs[i].final === false);
      if (!(anyLive || pendingToday)) continue;
      out.push({ slip: s, legs: views, status: LS.slipStatus(s, views), live: anyLive });
    }
    out.sort((a, b) => (b.live - a.live) || String(a.slip.created || "").localeCompare(String(b.slip.created || "")));
    return out;
  };

  const fmt = (v) => (v == null ? "–" : String(Math.round(v * 10) / 10));
  const STAT = { cleared: "Cleared", lost: "Lost", push: "Push", live: "Live", pre: "Upcoming", manual: "Manual", pending: "Waiting" };
  LS.renderLeg = function (v) {
    const l = v.leg;
    const side = v.side === "under" ? "Under" : "Over";
    return `<div class="ls-leg ls-${v.state}">
      <div class="ls-leg-top"><span class="ls-player">${esc(l.player || l.team || "")}</span><span class="ls-pick">${side} ${esc(fmt(v.line))} ${esc(l.stat || "")}</span><span class="ls-badge">${esc(STAT[v.state] || "")}</span></div>
      <div class="ls-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${v.pct}"><div class="ls-fill" style="width:${v.pct}%"></div></div>
      <div class="ls-leg-bot"><span>${esc(fmt(v.value))} / ${esc(fmt(v.line))}</span><span class="ls-clock">${esc(v.status)}</span></div>
    </div>`;
  };
  LS.render = function (model, ui) {
    ui = ui || {};
    const when = ui.updated ? new Date(ui.updated).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : "";
    const head = `<div class="ls-head"><div><h2>Live slips</h2><p class="ls-sub">Slips still open today or with a game in progress. Updates every 60 seconds while this tab is open. Read-only: nothing is graded or sent to the sheet from here.</p></div>
      <button type="button" class="ls-refresh" data-ls-refresh="1" ${ui.loading ? "disabled" : ""}>${ui.loading ? "Refreshing…" : "↻ Refresh"}</button></div>
      <div class="ls-meta">${when ? `Updated ${esc(when)}` : ""}${ui.error ? ` · <span class="ls-err">${esc(ui.error)}</span>` : ""}</div>`;
    if (!model.length) return `<div class="ls-wrap">${head}<div class="ls-empty"><b>Nothing live right now</b><span>No logged slips have open legs today or games in progress. Save a slip to the tracker and it shows up here once its games start.</span></div></div>`;
    return `<div class="ls-wrap">${head}${model.map((m) => `<div class="ls-slip ls-st-${m.status.kind}">
      <div class="ls-slip-top"><span class="ls-slip-id">${esc(m.slip.app || "")} · ${esc(m.slip.legs.length)}-leg ${esc(m.slip.type || "")}</span><span class="ls-status">${esc(m.status.text)}</span></div>
      ${m.legs.map(LS.renderLeg).join("")}</div>`).join("")}</div>`;
  };

  // Polling helper shared by both apps. start() fetches now and every 60 s; stop() clears the timer.
  LS.makePoller = function (refresh, setTimer, clearTimer) {
    setTimer = setTimer || ((f, ms) => setInterval(f, ms));
    clearTimer = clearTimer || ((t) => clearInterval(t));
    let timer = null, busy = false;
    const tick = async () => { if (busy) return; busy = true; try { await refresh(); } finally { busy = false; } };
    return {
      start() { if (timer != null) return; timer = setTimer(() => { tick(); }, LS.REFRESH_MS); tick(); },
      stop() { if (timer != null) { clearTimer(timer); timer = null; } },
      running: () => timer != null,
      tick,
    };
  };

  if (typeof module !== "undefined" && module.exports) module.exports = LS;
  root.LiveSlips = LS;
  if (root.S) root.S.LiveSlips = LS;
})(typeof window !== "undefined" ? window : globalThis);
