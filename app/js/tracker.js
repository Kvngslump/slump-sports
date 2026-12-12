/* Phone Tracker: slips kept on this phone (localStorage "slump.ledger", same slip shape as the desktop
   app's in-app Tracker, so a backup file moves between them). Legs grade only from real box scores in
   the feed; anything else stays pending until you mark it. Nothing is ever written to the Google sheet. */
"use strict";
(function () {
  const L = window.Lib;
  const KEY = "slump.ledger";
  const TYPES = ["power", "flex", "single"];
  const r2 = (v) => Math.round(v * 100) / 100;
  const ui = { tab: "slips", msg: "", open: new Set(), add: false, log: { stake: "", odds: "", pay: "", desc: "" } };

  const load = () => { try { const x = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(x) ? x.filter((s) => s && typeof s === "object" && Array.isArray(s.legs)) : []; } catch { return []; } };
  const store = (xs) => { try { if (window.TrackerSync) window.TrackerSync.store(xs); else localStorage.setItem(KEY, JSON.stringify(xs)); return true; } catch { return false; } };
  const upsert = (slip) => { const xs = load(); const i = xs.findIndex((x) => x.id === slip.id); if (i >= 0) xs[i] = slip; else xs.push(slip); store(xs); return slip; };
  const today = () => L.etDateKey(new Date());

  const CODE = { "onyx odds": "OX", chalkboard: "CB", underdog: "UD", kalshi: "KA", prizepicks: "PP", dabble: "DB" };
  const appCode = (app) => CODE[String(app || "").toLowerCase()] || String(app || "BET").replace(/[^A-Z0-9]/gi, "").toUpperCase().slice(0, 4) || "BET";
  function slipId(app, date, n, type, taken) {
    const base = `${appCode(app)}-${String(date).replace(/-/g, "")}-${n}P-${n === 1 ? "SINGLE" : String(type).toUpperCase()}`;
    let id = base, i = 2; while (taken.has(id)) id = `${base}-${i++}`;
    return id;
  }
  function legFromProp(p, side, s) {
    s = s || (p.sides && p.sides[side]);
    return { sport: p.sport, pk: p.pk, player: p.player, team: p.team, opp: p.opp, stat: p.stat, line: p.line, side,
      date: L.etDateKey(p.start), est: s && L.num(s.prob) != null ? L.guard(s.prob) : null, score: s ? s.score ?? null : null,
      reason: (s && s.why) || "", notes: "", actual: null, result: "pending", close: null, game: p.game || null };
  }
  function newSlip({ app, type, stake, mult, legs, source }) {
    const xs = load();
    const d = (legs[0] && legs[0].date) || today();
    const n = legs.length;
    const t = n === 1 ? "single" : TYPES.includes(type) ? type : "power";
    return { id: slipId(app || "Onyx Odds", d, n, t, new Set(xs.map((x) => x.id))), date: d, app: app || "Onyx Odds", type: t,
      stake: L.num(+stake) != null && +stake > 0 ? +stake : 1, mult: L.num(+mult) != null && +mult > 0 ? +mult : null, flex: null, payout: null,
      source: source || "phone", notes: "", created: new Date().toISOString(), legs, sheet: null };
  }

  // ---------- grading from real box scores ----------
  function gradeLeg(feed, leg, date) {
    if (leg.result !== "pending" || !feed || !feed.players) return leg;
    if (["SPREAD", "GAME_TOTAL", "TEAM_TOTAL", "ML"].includes(leg.stat)) return leg;
    const pl = feed.players[`${leg.sport}|${leg.pk}`];
    if (!pl || !Array.isArray(pl.log)) return leg;
    const d = leg.date || date;
    const i = pl.log.findIndex((g) => g.d === d && (!leg.opp || !g.opp || g.opp === leg.opp));
    if (i < 0) return leg;
    const vals = L.statValues(pl, leg.stat) || [];
    let v = vals[i];
    if (L.num(v) == null && (leg.stat === "DD" || leg.stat === "TD")) {
      const s = pl.log[i].s || {};
      const parts = ["PTS", "REB", "AST"].map((k) => s[k]);
      if (parts.every((x) => L.num(x) != null)) v = parts.filter((x) => x >= 10).length >= (leg.stat === "DD" ? 2 : 3) ? 1 : 0;
    }
    if (L.num(v) == null || L.num(leg.line) == null) return leg;
    const res = v === leg.line ? "push" : (leg.side === "under" ? v < leg.line : v > leg.line) ? "hit" : "miss";
    return { ...leg, actual: v, result: res, gradedAt: new Date().toISOString() };
  }
  function gradeAll(feed) {
    let n = 0;
    const xs = load().map((s) => ({ ...s, legs: s.legs.map((l) => { const g = gradeLeg(feed, l, s.date); if (g !== l) n++; return g; }) }));
    store(xs);
    return n;
  }

  // ---------- settlement (desktop rules) ----------
  function counts(s) { const c = { hit: 0, miss: 0, push: 0, pending: 0 }; s.legs.forEach((l) => { const r = l.result === "void" ? "push" : l.result; c[r in c ? r : "pending"]++; }); return c; }
  function settle(s) {
    const c = counts(s), n = s.legs.length;
    const out = (status, ret) => ({ status, returned: ret == null ? null : r2(ret), net: ret == null ? null : r2(ret - s.stake), counts: c });
    if (L.num(s.payout) != null) return out("settled", s.payout);
    if (s.type !== "flex") {
      if (c.miss > 0) return out("settled", 0);
      if (c.pending > 0) return out("pending", null);
      if (c.push > 0) return out("needs payout", null);
      return L.num(s.mult) != null ? out("settled", s.stake * s.mult) : out("needs payout", null);
    }
    if (c.pending > 0) return out("pending", null);
    if (c.push > 0) return out("needs payout", null);
    const m = s.flex && L.num(+s.flex[c.hit]) != null ? +s.flex[c.hit] : c.hit === n && L.num(s.mult) != null ? s.mult : null;
    if (m != null) return out("settled", s.stake * m);
    if (c.hit === 0) return out("settled", 0);
    return out("needs payout", null);
  }
  function summary(slips) {
    const rows = slips.map((s) => ({ s, st: settle(s) }));
    const done = rows.filter((x) => x.st.status === "settled");
    const W = done.filter((x) => x.st.net > 0).length, Lo = done.filter((x) => x.st.net < 0).length, P = done.filter((x) => x.st.net === 0).length;
    const staked = r2(done.reduce((a, x) => a + x.s.stake, 0)), net = r2(done.reduce((a, x) => a + x.st.net, 0));
    const legs = slips.flatMap((s) => s.legs);
    const hit = legs.filter((l) => l.result === "hit").length, miss = legs.filter((l) => l.result === "miss").length;
    const push = legs.filter((l) => l.result === "push" || l.result === "void").length, pend = legs.filter((l) => l.result === "pending").length;
    return { W, L: Lo, P, staked, net, roi: staked ? net / staked : null, hit, miss, push, pend, open: rows.length - done.length };
  }

  // ---------- read-only import of the sheet snapshot in the feed (desktop fromSheetRows) ----------
  const STATW = [[/^(points?|pts)$/i, "PTS"], [/^(rebounds?|reb)$/i, "REB"], [/^(assists?|ast)$/i, "AST"], [/^(3-?pointers? made|3-?pt made|3-?pt|3pm|threes?)$/i, "3PM"],
    [/^(pts\s*\+\s*rebs\s*\+\s*asts|pra)$/i, "PRA"], [/^(pts\s*\+\s*rebs|pr)$/i, "PR"], [/^(pts\s*\+\s*asts|pa)$/i, "PA"], [/^(rebs\s*\+\s*asts|ra)$/i, "RA"],
    [/^(steals?|stl)$/i, "STL"], [/^(blocks?|blk)$/i, "BLK"], [/^(blks\s*\+\s*stls|stocks)$/i, "STOCKS"], [/^(turnovers?|to)$/i, "TO"],
    [/^(fantasy( score)?)$/i, "FANTASY"], [/^(double[- ]double|dd)$/i, "DD"], [/^(pass(ing)? (yards|yds))$/i, "PASS_YDS"], [/^(rush(ing)? (yards|yds))$/i, "RUSH_YDS"],
    [/^(rec(eiving)? (yards|yds))$/i, "REC_YDS"], [/^(receptions?)$/i, "RECEPTIONS"], [/^(rush\s*\+\s*rec (yards|yds))$/i, "RUSH_REC_YDS"], [/^(pass(ing)? tds?)$/i, "PASS_TDS"]];
  const statCode = (w) => { const t = String(w || "").trim(); for (const [re, c] of STATW) if (re.test(t)) return c; return t.toUpperCase().replace(/\s+/g, "_"); };
  const pkOf = (name) => String(name || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim();
  function fromSheetRows(rows, existing) {
    const taken = new Set(existing || []);
    const groups = []; let cur = null;
    for (const r of rows || []) {
      if (!String(r.PLAYER || "").trim() || !String(r.DATE || "").trim()) continue;
      const sid = String(r["Slip ID"] || "").trim();
      const same = /^same/i.test(String(r["Same Slip?"] || ""));
      if (sid && cur && cur.sid === sid) cur.rows.push(r);
      else if (!sid && same && cur) cur.rows.push(r);
      else { cur = { sid, rows: [r] }; groups.push(cur); }
    }
    const res = (v) => { const u = String(v || "").trim().toUpperCase(); return ["WIN", "YES", "W"].includes(u) ? "hit" : ["LOSS", "NO", "L"].includes(u) ? "miss" : u === "PUSH" ? "push" : u === "VOID" ? "void" : "pending"; };
    const money = (v) => { const m = String(v || "").match(/\$?\s*(\d+(?:\.\d+)?)/); return m ? +m[1] : null; };
    const pctv = (v) => { const m = String(v || "").match(/(\d+(?:\.\d+)?)/); return m ? +m[1] / 100 : null; };
    const ymd = (d) => { const m = String(d).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : String(d).slice(0, 10); };
    const nv = (v) => { const t = String(v == null ? "" : v).trim(); return t !== "" && isFinite(+t) ? +t : null; };
    const APPS = L.ENABLED_APPS;
    const out = [];
    for (const g of groups) {
      const f = g.rows[0];
      const notes = g.rows.map((r) => r.NOTES || "").join(" | ");
      const pre = (g.sid.split("-")[0] || "").toUpperCase();
      const lead = String(f.NOTES || "").trim().toLowerCase();
      const app = APPS.find((a) => lead.startsWith(a.toLowerCase())) || { PP: "PrizePicks", UD: "Underdog", OX: "Onyx Odds", ONYX: "Onyx Odds", CB: "Chalkboard", KA: "Kalshi", DB: "Dabble" }[pre]
        || APPS.find((a) => notes.toLowerCase().includes(a.toLowerCase())) || "Other";
      const type = /FLEX/i.test(g.sid) || /flex/i.test(notes) ? "flex" : g.rows.length === 1 ? "single" : "power";
      const date = ymd(f.DATE);
      const id = g.sid || `SHEET-${date.replace(/-/g, "")}-${g.rows.length}P`;
      if (taken.has(id)) continue;
      taken.add(id);
      const paid = notes.match(/paid \$(\d+(?:\.\d+)?)/i), toWin = notes.match(/to win \$(\d+(?:\.\d+)?)/i);
      const legs = g.rows.map((r) => ({ sport: /yds|yards|recept|rush|pass|td/i.test(r.STAT) ? "NFL" : "NBA", pk: pkOf(r.PLAYER), player: String(r.PLAYER).trim(),
        team: null, opp: null, stat: statCode(r.STAT), line: nv(r["APP LINE"]), side: /^u/i.test(r.PICK) ? "under" : "over", date,
        est: pctv(r["MY ESTIMATE %"]), score: null, reason: r.THESIS || "", notes: r.NOTES || "", actual: nv(r["RESULT (post game)"]),
        result: res(r["DID THE PICK WIN? (post game)"]), close: nv(r["CLOSING LINE (post game)"]) }));
      const stake = money(f.STAKE) ?? 1;
      out.push({ id, date, app, type, stake, mult: toWin && stake ? r2(+toWin[1] / stake) : null, flex: null, payout: paid ? +paid[1] : null,
        source: "sheet import", notes: "Imported read-only from the tracker sheet snapshot", created: `${date}T12:00:00Z`, legs, sheet: { sent: true, at: null, imported: true } });
    }
    return out;
  }

  // ---------- backup / restore ----------
  function backupBlob() {
    const data = { app: "slump-sports", kind: "tracker-backup", version: 1, exported: new Date().toISOString(), slips: load() };
    return new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  }
  async function backup() {
    const name = `slump-tracker-${today()}.json`;
    const blob = backupBlob();
    const file = typeof File === "function" ? new File([blob], name, { type: "application/json" }) : null;
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: "Slump tracker backup" }); return "Shared the backup file."; } catch (e) { if (e && e.name === "AbortError") return "Backup cancelled."; }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return `Saved ${name}. Keep it in Files or iCloud.`;
  }
  function parseBackup(text) {
    let data;
    try { data = JSON.parse(text); } catch { return { ok: false, message: "That file is not a tracker backup (not JSON)." }; }
    const slips = Array.isArray(data) ? data : data && Array.isArray(data.slips) ? data.slips : null;
    if (!slips) return { ok: false, message: "No slips found in that file." };
    const good = slips.filter((s) => s && typeof s === "object" && typeof s.id === "string" && Array.isArray(s.legs));
    return { ok: true, slips: good, skipped: slips.length - good.length };
  }
  function restore(text, mode) {
    const r = parseBackup(text);
    if (!r.ok) return r.message;
    if (mode === "replace") { store(r.slips); return `Restored ${r.slips.length} slip(s), replacing what was on this phone.${r.skipped ? ` Skipped ${r.skipped} unreadable.` : ""}`; }
    const xs = load(); const ids = new Set(xs.map((x) => x.id));
    const add = r.slips.filter((s) => !ids.has(s.id));
    store(xs.concat(add));
    return `Merged ${add.length} new slip(s); ${r.slips.length - add.length} already here.${r.skipped ? ` Skipped ${r.skipped} unreadable.` : ""}`;
  }

  // ---------- view ----------
  const money = (v) => (L.num(v) == null ? "—" : `${v < 0 ? "-" : ""}$${Math.abs(v).toFixed(2)}`);
  const RES = { hit: ["Hit", "good"], miss: ["Miss", "bad"], push: ["Push", ""], void: ["Void", ""], pending: ["Pending", "dim"] };
  function legLine(l) {
    if (l.label) return l.label;
    if (["SPREAD", "GAME_TOTAL", "TEAM_TOTAL"].includes(l.stat)) return `${l.player} ${l.stat === "SPREAD" ? "" : L.sideLabel(l.side) + " "}${L.fmt(l.line)} ${L.statShort(l.stat === "SPREAD" ? "Spread" : l.stat === "GAME_TOTAL" ? "Total" : "Team total")}`;
    return `${l.player} ${L.sideLabel(l.side)} ${L.fmt(l.line)} ${L.statShort(l.stat)}`;
  }
  function slipCard(s, i) {
    const st = settle(s);
    const open = ui.open.has(s.id);
    const res = st.status !== "settled" ? st.status : st.net > 0 ? "W" : st.net < 0 ? "L" : "P";
    const rc = res === "W" ? "good" : res === "L" ? "bad" : "dim";
    return `<article class="game">
      <button type="button" class="game-head" data-tk-open="${L.esc(s.id)}" aria-expanded="${open}">
        <span class="rc-score ${rc}" style="min-width:52px">${L.esc(res === "needs payout" ? "Pay?" : res === "pending" ? "…" : res)}</span>
        <span class="gh-txt"><b>${L.esc(s.app)} · ${s.legs.length}-leg ${L.esc(s.type)}</b>
          <small>${L.esc(s.date)} · stake ${money(s.stake)}${L.num(s.mult) != null ? ` · ${L.fmt(s.mult, 2)}×` : ""}${st.net != null ? ` · net <b class="${st.net >= 0 ? "good" : "bad"}">${money(st.net)}</b>` : ""} · ${st.counts.hit}-${st.counts.miss}-${st.counts.push}${st.counts.pending ? ` (${st.counts.pending} pending)` : ""}</small></span>
        <span class="mi-go">${open ? "▾" : "▸"}</span>
      </button>
      ${open ? `<div class="game-more">
        ${s.legs.map((l, j) => `<div class="tk-leg">
          <div class="txt"><b>${L.esc(legLine(l))}</b><small>${l.actual != null ? `actual ${L.esc(L.fmt(l.actual))} · ` : ""}${l.est != null ? `est ${L.pct(l.est, 0)} · ` : ""}<span class="${RES[l.result] ? RES[l.result][1] : ""}">${L.esc((RES[l.result] || [l.result])[0])}</span></small></div>
          <div class="tk-res">${["hit", "miss", "push"].map((r) => `<button type="button" class="chip ${l.result === r ? "on" : ""}" data-tk-res="${L.esc(s.id)}|${j}|${r}">${RES[r][0]}</button>`).join("")}</div>
        </div>`).join("")}
        <div class="field" style="margin:10px 0">
          <label for="tk-odds-${i}">Odds or multiplier (potential payout updates; you can still type the actual payout below)</label>
          <input id="tk-odds-${i}" data-tk-odds="${L.esc(s.id)}" value="${L.esc(s.oddsText || (L.num(s.mult) != null ? s.mult : ""))}" placeholder="-110, +150, 3x, 5x">
          <p class="note" data-tk-odds-out="${L.esc(s.id)}" style="margin:6px 0 0">${window.PhoneUp ? L.esc(window.PhoneUp.payoutLine(window.PhoneUp.payoutPreview(s.stake, s.oddsText || (L.num(s.mult) != null ? String(s.mult) : ""), ""), s.stake)) : ""}</p>
        </div>
        <div class="field" style="margin:10px 0">
          <label for="tk-pay-${i}">${st.status === "needs payout" ? "Type what the app actually paid back ($)" : "Actual payout ($), only if the app paid something different"}</label>
          <input id="tk-pay-${i}" inputmode="decimal" data-tk-pay="${L.esc(s.id)}" value="${L.num(s.payout) != null ? L.esc(s.payout) : ""}" placeholder="${st.returned != null ? st.returned : "e.g. 0 or 12.50"}">
        </div>
        <div class="actions" style="padding:0"><button type="button" class="ghost" data-tk-del="${L.esc(s.id)}">Remove slip</button></div>
        ${s.sheet && s.sheet.imported ? `<p class="note" style="margin:8px 0 0">Imported read-only from the sheet snapshot.</p>` : ""}
      </div>` : ""}
    </article>`;
  }
  function render(app) {
    const slips = load().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.created || "").localeCompare(a.created || "")));
    const sm = summary(slips);
    const feed = app.state.feed;
    const sheetRows = (feed && feed.tracker && feed.tracker.rows) || [];
    return `<div class="page-head"><h2>Tracker</h2><span class="pill">synced across devices</span></div>
      <p class="page-sub">Slips you save here also sync to your desktop app and other devices (needs the GitHub token with Contents: Read and write; saves wait here if you are offline). Legs grade from real box scores in the feed; spreads, totals and anything else stay pending until you mark them. Nothing is written to your Google sheet.</p>
      <div class="kv" style="grid-template-columns:repeat(3,1fr)">
        <div><span>Slips W-L-P</span><b>${sm.W}-${sm.L}-${sm.P}</b><small>${sm.open} open</small></div>
        <div><span>Net</span><b class="${sm.net > 0 ? "good" : sm.net < 0 ? "bad" : ""}">${money(sm.net)}</b><small>staked ${money(sm.staked)}</small></div>
        <div><span>ROI</span><b class="${sm.roi > 0 ? "good" : sm.roi < 0 ? "bad" : ""}">${sm.roi == null ? "—" : `${(sm.roi * 100).toFixed(1)}%`}</b><small>settled only</small></div>
        <div><span>Legs hit-miss</span><b>${sm.hit}-${sm.miss}</b><small>${sm.push} push · ${sm.pend} pending</small></div>
        <div><span>Leg hit rate</span><b>${sm.hit + sm.miss ? L.pct(sm.hit / (sm.hit + sm.miss), 0) : "—"}</b><small>pushes left out</small></div>
        <div><span>Slips saved</span><b>${slips.length}</b><small>all devices</small></div>
      </div>
      ${logForm()}
      <div class="actions">
        <button type="button" class="primary" data-tk-grade>Grade now</button>
        <button type="button" class="ghost" data-tk-sync>Sync now</button>
        <button type="button" class="ghost" data-go="slip">Build a slip</button>
      </div>
      <p class="note" id="tk-sync" role="status">${L.esc(window.TrackerSync ? window.TrackerSync.label() : "")}</p>
      ${ui.msg ? `<p class="note" role="status">${L.esc(ui.msg)}</p>` : ""}
      ${slips.length ? slips.slice(0, 80).map(slipCard).join("") : `<div class="empty"><b>No slips saved yet</b>Build a slip and tap “Save to tracker”, or import your sheet history below.</div>`}
      <div class="settings-card" style="margin-top:14px">
        <h3>Backup and restore</h3>
        <p>Save a JSON file of every slip on this phone (Files, iCloud, AirDrop). Restore merges by slip ID, or replaces everything. The file has your slips only — no token.</p>
        <div class="actions" style="padding:0 0 8px">
          <button type="button" class="primary" data-tk-backup>Back up</button>
          <label class="ghost tk-file">Restore (merge)<input type="file" accept="application/json,.json" data-tk-restore="merge" hidden></label>
        </div>
        <div class="actions" style="padding:0">
          <label class="ghost tk-file">Restore (replace all)<input type="file" accept="application/json,.json" data-tk-restore="replace" hidden></label>
          <button type="button" class="ghost" data-tk-import ${sheetRows.length ? "" : "disabled"}>Import sheet history</button>
        </div>
        <p class="note" style="margin:8px 0 0">Sheet history is read-only from the feed snapshot${feed && feed.tracker && feed.tracker.as_of_et ? ` (${L.esc(feed.tracker.as_of_et)})` : ""}; the sheet is never changed.</p>
      </div>`;
  }

  function logForm() {
    const f = ui.log;
    const prev = window.PhoneUp ? window.PhoneUp.payoutLine(window.PhoneUp.payoutPreview(f.stake, f.odds, f.pay), f.stake) : "";
    return `<div class="settings-card">
      <h3>Log a bet</h3>
      <p>Stake plus American odds (−110, +150) or a multiplier (3x, 5x). Potential payout fills in, and you can type over it. The slip stays pending until you grade it or enter the actual payout.</p>
      <div class="field"><label for="tk-log-stake">Stake ($)</label><input id="tk-log-stake" inputmode="decimal" data-tk-log-field="stake" value="${L.esc(f.stake)}" placeholder="10"></div>
      <div class="field"><label for="tk-log-odds">Odds or multiplier</label><input id="tk-log-odds" data-tk-log-field="odds" value="${L.esc(f.odds)}" placeholder="-110, +150, 3x, 5x"></div>
      <p class="note" id="tk-log-preview" style="margin:0 0 8px">${L.esc(prev)}</p>
      <div class="field"><label for="tk-log-pay">Potential payout ($) — optional override</label><input id="tk-log-pay" inputmode="decimal" data-tk-log-field="pay" value="${L.esc(f.pay)}" placeholder="blank uses the calculation"></div>
      <div class="field"><label for="tk-log-desc">What it is</label><input id="tk-log-desc" data-tk-log-field="desc" value="${L.esc(f.desc || "")}" placeholder="Tatum over 27.5 points"></div>
      <div class="actions" style="padding:0"><button type="button" class="primary" data-tk-log>Save bet</button></div>
    </div>`;
  }
  function onClick(t, app) {
    const d = t.dataset;
    if ("tkSync" in d) { if (window.TrackerSync) window.TrackerSync.sync({ manual: true }); return true; }
    if (d.tkOpen) { ui.open.has(d.tkOpen) ? ui.open.delete(d.tkOpen) : ui.open.add(d.tkOpen); app.render(); return true; }
    if (d.tkRes) {
      const [id, j, r] = d.tkRes.split("|");
      const xs = load(); const s = xs.find((x) => x.id === id);
      if (s && s.legs[+j]) { s.legs[+j] = { ...s.legs[+j], result: s.legs[+j].result === r ? "pending" : r, manual: true }; store(xs); }
      app.render(); return true;
    }
    if (d.tkDel) { if (confirm("Remove this slip from the phone tracker?")) { store(load().filter((x) => x.id !== d.tkDel)); ui.msg = "Slip removed."; } app.render(); return true; }
    if ("tkGrade" in d) { const n = gradeAll(app.state.feed); ui.msg = n ? `Graded ${n} leg(s) from box scores.` : "Nothing new to grade yet — box scores for pending legs aren't in the feed."; app.render(); return true; }
    if ("tkLog" in d) {
      const f = ui.log;
      const prev = window.PhoneUp ? window.PhoneUp.payoutPreview(f.stake, f.odds, f.pay) : { payout: null, note: "Payout math failed to load." };
      if (prev.payout == null) { ui.msg = prev.note || "Type a stake and odds or a multiplier."; app.render(); return true; }
      const desc = String(f.desc || "").trim() || "Logged bet";
      const slip = newSlip({ app: app.state.book, type: "single", stake: f.stake, mult: prev.mult, legs: [{
        sport: app.state.sport || "NBA", pk: "", player: desc, stat: "NOTE", line: null, side: "over", date: today(),
        est: null, score: null, reason: "", notes: f.odds ? `odds ${f.odds}` : "", actual: null, result: "pending", close: null,
      }], source: "phone log" });
      slip.oddsText = f.odds;
      upsert(slip);
      ui.msg = `Saved ${slip.id}. Potential payout $${prev.payout.toFixed(2)}${prev.how === "edited" ? " (your number)" : ""}.`;
      ui.log = { stake: "", odds: "", pay: "", desc: "" };
      app.render();
      return true;
    }
    if ("tkBackup" in d) { backup().then((m) => { ui.msg = m; app.render(); }); return true; }
    if ("tkImport" in d) {
      const rows = (app.state.feed && app.state.feed.tracker && app.state.feed.tracker.rows) || [];
      const xs = load(); const add = fromSheetRows(rows, xs.map((x) => x.id)); store(xs.concat(add));
      ui.msg = add.length ? `Imported ${add.length} slip(s) from the sheet snapshot (read-only).` : "Nothing new to import from the sheet snapshot.";
      app.render(); return true;
    }
    return false;
  }
  function bind(app) {
    document.querySelectorAll("[data-tk-pay]").forEach((el) => el.addEventListener("change", (e) => {
      const xs = load(); const s = xs.find((x) => x.id === e.target.dataset.tkPay);
      const v = String(e.target.value).replace(/[$,\s]/g, "");
      if (s) { s.payout = v === "" ? null : (L.num(+v) != null && +v >= 0 ? +v : s.payout); store(xs); }
      app.render();
    }));
    document.querySelectorAll("[data-tk-log-field]").forEach((el) => el.addEventListener("input", () => {
      ui.log[el.dataset.tkLogField] = el.value;
      const prev = document.getElementById("tk-log-preview");
      if (prev && window.PhoneUp) prev.textContent = window.PhoneUp.payoutLine(window.PhoneUp.payoutPreview(ui.log.stake, ui.log.odds, ui.log.pay), ui.log.stake);
    }));
    document.querySelectorAll("[data-tk-odds]").forEach((el) => {
      const paint = () => {
        const out = [...document.querySelectorAll("[data-tk-odds-out]")].find((n) => n.getAttribute("data-tk-odds-out") === el.dataset.tkOdds);
        const s = load().find((x) => x.id === el.dataset.tkOdds);
        if (out && s && window.PhoneUp) out.textContent = window.PhoneUp.payoutLine(window.PhoneUp.payoutPreview(s.stake, el.value, ""), s.stake);
      };
      el.addEventListener("input", paint);
      el.addEventListener("change", () => {
        const xs = load(); const s = xs.find((x) => x.id === el.dataset.tkOdds);
        if (!s || !window.PhoneUp) return;
        const prev = window.PhoneUp.payoutPreview(s.stake, el.value, "");
        s.oddsText = el.value;
        if (prev.mult != null) s.mult = prev.mult;
        store(xs);
        ui.msg = prev.payout == null ? prev.note : `Potential payout $${prev.payout.toFixed(2)}. Actual payout is unchanged.`;
        app.render();
      });
    });
    document.querySelectorAll("[data-tk-restore]").forEach((el) => el.addEventListener("change", async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const mode = e.target.dataset.tkRestore;
      if (mode === "replace" && !confirm("Replace every slip on this phone with the backup?")) return;
      ui.msg = restore(await f.text(), mode);
      app.render();
    }));
  }
  const GAME_STATS = ["SPREAD", "GAME_TOTAL", "TEAM_TOTAL", "ML"];
  function saveFromSlip(app, opts) {
    const legs = [];
    const feed = app.state.feed || {};
    for (const l of app.state.slip) {
      if (l.gl) {
        const g = (feed.games || []).find((x) => x.id === l.gl);
        const v = L.gameLegView(g, l);
        if (!g || !v) continue;
        legs.push({ sport: g.sport, pk: null, player: v.label, label: v.label, team: null, opp: null, stat: l.market === "spread" ? "SPREAD" : l.market === "total" ? "GAME_TOTAL" : "ML",
          line: v.line, side: l.side, date: L.etDateKey(g.start), est: null, score: null, reason: "", notes: `Game line · ${g.game}`, actual: null, result: "pending", close: null, game: g.game });
        continue;
      }
      const raw = (feed.props || []).find((x) => x.id === l.propId);
      if (!raw) continue;
      if (feed && window.Bridge) window.Bridge.sync(feed);
      const lv = window.S && S.legView ? S.legView(l) : null;
      const p = lv && lv.p ? lv.p : raw;
      legs.push(legFromProp(p, l.side, lv && lv.s));
    }
    if (!legs.length) return null;
    const slip = newSlip({ app: app.state.book, type: opts.type, stake: opts.stake, mult: opts.mult, legs, source: "phone slip" });
    if (slip.type === "flex") {
      const tb = L.payoutTable(feed, app.state.book, app.userPayouts || {});
      const f = tb && tb.flex && tb.flex[String(legs.length)];
      if (f) slip.flex = { ...f };
    }
    return upsert(slip);
  }

  window.Tracker = { render, onClick, bind, saveFromSlip, load, store, settle, summary, gradeLeg, fromSheetRows, parseBackup, restore,
    SEL: "[data-tk-open],[data-tk-res],[data-tk-del],[data-tk-grade],[data-tk-backup],[data-tk-import],[data-tk-sync],[data-tk-log]" };
  if (window.Views) Views.screens.tracker = { title: "Tracker", icon: "📒", sub: "Slips on this phone · W-L, ROI · backup and restore", render, bind };
})();
