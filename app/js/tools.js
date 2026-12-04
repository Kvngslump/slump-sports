/* Model check, Trends, Cheat sheets and Calculators for the phone app (ported from the desktop app).
   Every number comes from the feed's saved results, game logs, DvP / team-defense tables, or from what
   you type into a calculator. Missing pieces say "data unavailable" or "—". Nothing is invented. */
"use strict";
(function () {
  const L = window.Lib, R = window.Res;
  const num = L.num, esc = L.esc;
  const NA = "data unavailable";
  const KEY = "slump.tools";
  const GAME_MARKETS = ["SPREAD", "GAME_TOTAL", "TEAM_TOTAL", "ML", "MONEYLINE", "MONEY_LINE"];
  const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch { return {}; } })();
  const t = Object.assign({ sport: "NBA", minRate: 70, minN: 3, side: "both", angles: [], csTab: "streaks", csPos: null, csStat: null, mcMore: false, show: 40 }, saved);
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(t)); } catch { /* optional */ } };
  const CALC_KEY = "slump.calc";
  const calcDefaults = { conv_kind: "am", conv_v: "", par_legs: "", par_probs: "", par_stake: "", pay_stake: "", pay_kind: "mult", pay_v: "", dv_odds: "", ev_prob: "", ev_odds: "", ev_stake: "", k_prob: "", k_odds: "", k_frac: "", k_bank: "", roi_st: "", roi_ret: "", h_stake: "", h_o1: "", h_o2: "" };
  const calc = Object.assign({}, calcDefaults, (() => { try { return JSON.parse(localStorage.getItem(CALC_KEY) || "{}") || {}; } catch { return {}; } })());
  const saveCalc = () => { try { localStorage.setItem(CALC_KEY, JSON.stringify(calc)); } catch { /* optional */ } };

  const pc = (v, d = 1) => (num(v) == null ? "—" : `${(v * 100).toFixed(d)}%`);
  const money = (v) => (num(v) == null ? "—" : `${v < 0 ? "-" : ""}$${Math.abs(v).toFixed(2)}`);
  const amTxt = (v) => (num(v) == null ? "—" : `${v > 0 ? "+" : ""}${Math.round(v)}`);
  const tone = (v) => (num(v) == null ? "" : v >= 0 ? "good" : "bad");
  const chip = (on, attr, label, dis) => `<button type="button" class="chip ${on ? "on" : ""}" ${attr} ${dis ? "disabled" : ""}>${label}</button>`;
  const empty = (a, b) => `<div class="empty"><b>${esc(a)}</b>${esc(b)}</div>`;
  const sportChips = (feed, attr) => `<div class="chips" role="group" aria-label="Sport">${(feed.sports || []).filter((s) => ["NBA", "NFL", "MLB"].includes(s)).map((s) => chip(t.sport === s, `${attr}="${s}"`, s)).join("")}</div>`;
  const playerProps = (feed, sport) => (feed.props || []).filter((p) => p.sport === sport && p.line != null && !GAME_MARKETS.includes(p.stat) && p.player);

  // ============================================================ Model check
  function modelCheck(app) {
    const rep = app.state.feed.model_check;
    const head = `<div class="page-head"><h2>Model check</h2><span class="pill">unproven</span></div>`;
    if (!rep) return head + empty("data unavailable", "The feed has no model-check report yet. It appears after the next board run.");
    const fmtLL = (v, few) => (few ? "too few graded picks" : num(v) == null ? "—" : v.toFixed(4));
    const stat = (k, v, s) => `<div><span>${esc(k)}</span><b>${v}</b><small>${s}</small></div>`;
    const clv = rep.clv || { n: 0, too_few: true };
    const clvSub = clv.n === 0 ? NA : clv.too_few ? "too few graded picks" : `mean ${clv.mean >= 0 ? "+" : ""}${(clv.mean || 0).toFixed(3)} pts · beat close ${pc(clv.beat_close)}`;
    const shown = (rep.buckets || []).filter((b) => b.n);
    let m = 0.01;
    shown.forEach((b) => { if (num(b.pred) != null) m = Math.max(m, b.pred); if (!b.too_few && num(b.actual) != null) m = Math.max(m, b.actual); });
    const bars = shown.length ? `<div class="mc-bars" role="img" aria-label="Predicted versus actual hit rate by chance bucket">${shown.map((b) => {
      const ph = num(b.pred) == null ? 0 : Math.max(2, Math.round(100 * b.pred / m));
      const ah = b.too_few || num(b.actual) == null ? "" : `<i class="act" style="height:${Math.max(2, Math.round(100 * b.actual / m))}%"></i>`;
      return `<div class="mc-col"><div class="pair"><i class="pred" style="height:${ph}%"></i>${ah}</div><div class="lab">${esc(b.label)}<br>${b.n}</div></div>`;
    }).join("")}</div><p class="note" style="margin:6px 0 0"><b style="color:#3b82f6">━</b> predicted · <b style="color:#bfdbfe">━</b> actual hit rate · a bucket under ${rep.min_bucket || 20} picks shows the count only.</p>` : `<p class="note">No graded picks in any bucket.</p>`;
    const rows = (rep.buckets || []).map((b) => `<tr><td>${esc(b.label)}</td><td>${b.n}</td><td>${num(b.pred) == null ? "—" : pc(b.pred)}</td><td>${b.n && b.too_few ? "too few" : num(b.actual) == null ? "—" : pc(b.actual)}</td></tr>`).join("");
    const group = (title, obj, name) => {
      const r = Object.entries(obj || {}).map(([k, v]) => `<tr><td>${esc(name === "Stat" ? L.statLong(k) : L.label(k))}</td><td>${Number(v.n).toLocaleString()}</td><td>${num(v.hit_rate) == null ? "—" : pc(v.hit_rate)}</td><td>${fmtLL(v.log_loss, v.too_few)}</td><td>${fmtLL(v.brier, v.too_few)}</td></tr>`).join("");
      return r ? `<div class="settings-card"><h3>${esc(title)}</h3><div class="log"><table><thead><tr><th>${esc(name)}</th><th>n</th><th>Hit</th><th>Log loss</th><th>Brier</th></tr></thead><tbody>${r}</tbody></table></div></div>` : "";
    };
    // in-app ledger (this phone's graded legs that carry an estimate)
    const pairs = [];
    if (window.Tracker) Tracker.load().forEach((s) => (s.legs || []).forEach((l) => { const y = l.result === "hit" ? 1 : l.result === "miss" ? 0 : null; if (y != null && num(l.est) != null && l.est > 0 && l.est < 1) pairs.push([l.est, y]); }));
    let ledger = "";
    if (pairs.length) {
      const hits = pairs.reduce((a, [, y]) => a + y, 0);
      const ll = pairs.reduce((a, [p, y]) => a - (y * Math.log(p) + (1 - y) * Math.log(1 - p)), 0) / pairs.length;
      const br = pairs.reduce((a, [p, y]) => a + (p - y) * (p - y), 0) / pairs.length;
      const few = pairs.length < (rep.min_n || 30);
      ledger = `<div class="settings-card"><h3>Your Tracker (this phone)</h3><p>${pairs.length} graded legs with an estimate. ${few ? "Too few graded picks for log loss / Brier." : `Log loss ${ll.toFixed(4)} · Brier ${br.toFixed(4)} · hit ${pc(hits / pairs.length)}.`}</p></div>`;
    }
    const src = Object.entries(rep.sources || {}).map(([k, v]) => `${L.label(k)} ${Number(v).toLocaleString()}`).join(" · ");
    return `${head}
      <p class="page-sub">Stored chances graded against real results${rep.date_from ? ` · ${esc(rep.date_from)} to ${esc(rep.date_to)}` : ""}. ${esc(src)}. Models are unproven. Nothing is placed.</p>
      ${rep.too_few ? `<p class="disclaimer">Too few graded picks (${rep.n}; need ${rep.min_n || 30}) for log loss or Brier. Counts still show.</p>` : ""}
      <div class="kv" style="grid-template-columns:1fr 1fr">
        ${stat("Graded picks", Number(rep.n || 0).toLocaleString(), `hit ${num(rep.hit_rate) == null ? "—" : pc(rep.hit_rate)}`)}
        ${stat("Log loss", fmtLL(rep.log_loss, rep.too_few), "lower = closer (0.693 = coin flip)")}
        ${stat("Brier score", fmtLL(rep.brier, rep.too_few), "lower = closer (0.25 = coin flip)")}
        ${stat("CLV sample", Number(clv.n || 0).toLocaleString(), esc(clvSub))}
      </div>
      <div class="settings-card"><h3>Calibration</h3>${bars}
        <div class="log" style="margin-top:8px"><table><thead><tr><th>Bucket</th><th>n</th><th>Predicted</th><th>Actual</th></tr></thead><tbody>${rows}</tbody></table></div></div>
      ${group("By sport", rep.by_sport, "Sport")}${group("By stat", rep.by_stat, "Stat")}
      <div class="settings-card"><h3>Closing-line value</h3><p>${clv.n === 0 ? `${NA} — no pick-time line and closing line for the same play.` : clv.too_few ? `Too few graded picks with a close (${clv.n}).` : `${Number(clv.n).toLocaleString()} graded picks have a pick-time line and a close. Mean CLV ${clv.mean >= 0 ? "+" : ""}${(clv.mean || 0).toFixed(3)} points (+ means the close moved your way). Share that beat the close: ${pc(clv.beat_close)}. Ties are not counted as a beat.`}</p></div>
      ${ledger}
      <p class="note">${esc(rep.note || "Models are unproven. Analysis only, nothing is placed.")}${rep.built_et ? ` Built ${esc(rep.built_et)}.` : ""}</p>`;
  }

  // ============================================================ Trends
  const ANGLES = [["h2h", "H2H"], ["home", "Home"], ["road", "Road"], ["b2b", "B2B"], ["streak", "Hot streak"], ["pace", "Pace"], ["softd", "Soft D"]];
  const hit = (v, line, side) => (side === "under" ? v < line : v > line);
  const homeTeam = (p) => { const m = String(p.game || "").split(" @ "); return m.length === 2 ? m[1] : null; };
  function plOf(feed, p) { return feed.players && feed.players[L.playerKeyOf(p)]; }
  function seriesFor(feed, p) {
    const pl = plOf(feed, p);
    if (!pl) return null;
    const gs = R.games(pl).map((g) => ({ ...g, v: R.bagVal(g.bag, p.stat) })).filter((g) => num(g.v) != null);
    return gs.length ? { pl, gs, cur: gs.filter((g) => g.szn === R.curSeason(gs)) } : null;
  }
  function trendsForProp(feed, p, side) {
    const ser = seriesFor(feed, p);
    if (!ser || p.line == null) return [];
    const { pl, gs, cur } = ser;
    const out = [];
    const add = (angle, list, text, extra) => {
      if (list.length < 1) return;
      const h = list.filter((g) => hit(g.v, p.line, side)).length;
      out.push({ p, side, angle, h, n: list.length, rate: h / list.length, text: text(h, list.length), ...(extra || {}) });
    };
    const opp = p.opp;
    add("h2h", gs.filter((g) => R.sameTeam(g.opp, opp)), (h, n) => `Cleared ${h} of ${n} vs ${opp}`, { note: "all saved seasons" });
    const ht = homeTeam(p);
    if (ht) {
      if (R.sameTeam(ht, p.team)) add("home", cur.filter((g) => g.home), (h, n) => `Cleared ${h} of ${n} at home this season`);
      else add("road", cur.filter((g) => !g.home), (h, n) => `Cleared ${h} of ${n} on the road this season`);
    }
    if (p.info && p.info.rest === 0) add("b2b", gs.filter((g) => g.rest === 0), (h, n) => `Cleared ${h} of ${n} on a back-to-back`, { note: "all saved seasons" });
    let k = 0; for (let i = cur.length - 1; i >= 0 && hit(cur[i].v, p.line, side); i--) k++;
    if (k >= 3) out.push({ p, side, angle: "streak", h: k, n: k, rate: 1, text: `Cleared in ${k} straight` });
    if (p.sport === "NBA") {
      const pr = R.teamDefRank(feed, opp, "PACE");
      const fast = (r) => (side === "over" ? r >= 21 : r <= 10);
      if (pr != null && fast(pr)) add("pace", cur.filter((g) => { const r = R.teamDefRank(feed, g.opp, "PACE"); return r != null && fast(r); }),
        (h, n) => `Cleared ${h} of ${n} vs ${side === "over" ? "top-10 fastest" : "10 slowest"} pace teams (${opp} #${pr} of 30, 1 = slowest)`, { note: "current-season pace ranks" });
    }
    const dv = R.dvpRank(feed, p.sport, pl.pos, opp, p.stat);
    if (dv) {
      const soft = (r, n) => (side === "over" ? r > (2 * n) / 3 : r <= n / 3);
      if (soft(dv.rank, dv.n)) add("softd", cur.filter((g) => { const d = R.dvpRank(feed, p.sport, pl.pos, g.opp, p.stat); return d && soft(d.rank, d.n); }),
        (h, n) => `Cleared ${h} of ${n} vs ${side === "over" ? "soft" : "tough"} ${L.statShort(p.stat)} defenses (${opp} #${dv.rank} of ${dv.n} vs ${pl.pos || "pos"})`, { note: "current-season DvP ranks" });
    }
    return out;
  }
  function trendList(feed, props) {
    const sides = t.side === "both" ? ["over", "under"] : [t.side];
    const out = [];
    props.forEach((p) => sides.forEach((s) => { if (p.sides && p.sides[s]) trendsForProp(feed, p, s).forEach((x) => out.push(x)); }));
    return out.filter((x) => x.rate * 100 >= t.minRate && x.n >= t.minN && (!t.angles.length || t.angles.includes(x.angle))).sort((a, b) => b.rate - a.rate || b.n - a.n);
  }
  function propLine(x) { return `${esc(x.p.team || "—")} vs ${esc(x.p.opp || "—")} · ${esc(L.sideLabel(x.side))} ${esc(L.fmt(x.p.line))} ${esc(L.statShort(x.p.stat))}`; }
  const rateCls = (r) => (r >= 0.7 ? "good" : r < 0.5 ? "bad" : "");
  function trends(app) {
    const feed = app.state.feed;
    const all = trendList(feed, playerProps(feed, t.sport));
    const nbaOnly = t.sport !== "NBA";
    const cards = all.slice(0, t.show).map((x) => `<article class="tr-card">
      <div class="tr-top"><span class="pill">${esc(ANGLES.find((a) => a[0] === x.angle)[1])}</span><b class="${rateCls(x.rate)} tr-rate">${Math.round(x.rate * 100)}%</b></div>
      <button type="button" class="link-btn tr-player" data-open-player="${esc(L.playerKeyOf(x.p))}">${esc(x.p.player)}</button>
      <div class="tr-sub">${propLine(x)}</div>
      <div class="tr-text">${esc(x.text)}</div>
      <div class="tr-bar"><i style="width:${Math.round(x.rate * 100)}%"></i></div>
      <div class="tr-sub">${x.note ? esc(x.note) : ""}${x.n < 5 ? `${x.note ? " · " : ""}small sample` : ""}</div></article>`).join("");
    return `<div class="page-head"><h2>Trends</h2><span class="pill">${esc(t.sport)}</span></div>
      <p class="page-sub">From saved game logs on tonight's posted lines. A trend is history, not a prediction.</p>
      ${sportChips(feed, "data-tl-sport")}
      <div class="tl-group"><small>Minimum hit rate</small><div class="chips">${[50, 60, 70, 80, 90, 100].map((v) => chip(t.minRate === v, `data-tl-rate="${v}"`, `${v}%`)).join("")}</div></div>
      <div class="tl-group"><small>Minimum games</small><div class="chips">${[3, 5, 8, 10].map((v) => chip(t.minN === v, `data-tl-n="${v}"`, `${v}+`)).join("")}</div></div>
      <div class="tl-group"><small>Side</small><div class="chips">${[["both", "Both"], ["over", "More"], ["under", "Less"]].map(([k, l]) => chip(t.side === k, `data-tl-side="${k}"`, l)).join("")}</div></div>
      <div class="tl-group"><small>Angle</small><div class="chips">${ANGLES.map(([k, l]) => chip(t.angles.includes(k), `data-tl-angle="${k}"`, l, nbaOnly && k === "pace")).join("")}</div>
        ${nbaOnly ? `<p class="note" style="margin:4px 0 0">Pace: ${NA} for ${esc(t.sport)} (NBA team pace only).</p>` : ""}</div>
      <p class="note" style="margin:6px 16px">${all.length} trends · showing ${Math.min(t.show, all.length)}</p>
      <div class="list">${cards || empty("No trends at this hit rate", "Lower the minimum hit rate or games.")}</div>
      ${all.length > t.show ? `<div class="actions"><button type="button" class="ghost" data-tl-more>Show more</button></div>` : ""}`;
  }

  // ============================================================ Cheat sheets
  function streakOf(feed, p, side) {
    const ser = seriesFor(feed, p);
    if (!ser) return null;
    const { cur } = ser;
    let k = 0; for (let i = cur.length - 1; i >= 0 && hit(cur[i].v, p.line, side); i--) k++;
    const l10 = cur.slice(-10);
    return { k, h10: l10.filter((g) => hit(g.v, p.line, side)).length, n10: l10.length };
  }
  function streaks(feed, props) {
    const out = [];
    props.forEach((p) => ["over", "under"].forEach((s) => { if (!p.sides || !p.sides[s]) return; const r = streakOf(feed, p, s); if (r && r.k >= 3) out.push({ p, side: s, ...r }); }));
    return out.sort((a, b) => b.k - a.k || b.h10 - a.h10);
  }
  function softSpots(feed, props) {
    const out = [];
    props.forEach((p) => {
      const pl = plOf(feed, p); if (!pl) return;
      const d = R.dvpRank(feed, p.sport, pl.pos, p.opp, p.stat);
      if (!d) return;
      const side = d.rank > d.n - 5 ? "over" : d.rank <= 5 ? "under" : null;
      if (!side || !p.sides || !p.sides[side]) return;
      out.push({ p, side, d, ...(streakOf(feed, p, side) || { k: 0, h10: 0, n10: 0 }) });
    });
    return out.sort((a, b) => (b.side === "over" ? b.d.rank : b.d.n - b.d.rank) - (a.side === "over" ? a.d.rank : a.d.n - a.d.rank) || b.h10 - a.h10);
  }
  function cheats(app) {
    const feed = app.state.feed;
    const props = playerProps(feed, t.sport);
    const tabs = [["streaks", "Prop streaks"], ["dvp", "Defense vs position"], ["soft", "Soft spots"], ["gaps", "Line gaps"]];
    const row = (x, right) => `<div class="cs-row"><div class="cs-main"><button type="button" class="link-btn tr-player" data-open-player="${esc(L.playerKeyOf(x.p))}">${esc(x.p.player)}</button><div class="tr-sub">${propLine(x)}</div></div><div class="cs-right">${right}</div></div>`;
    let body = "";
    if (t.csTab === "streaks") {
      const all = streaks(feed, props), rows = all.slice(0, t.show);
      body = rows.length ? `<div class="cs-list">${rows.map((x) => row(x, `<b class="good">${x.k} straight</b><small>L10 ${x.h10}/${x.n10}</small>`)).join("")}</div>${all.length > t.show ? `<div class="actions"><button type="button" class="ghost" data-tl-more>Show more (${all.length - t.show} left)</button></div>` : ""}` : empty("No 3+ game streaks", "No prop on tonight's board has cleared its line in 3 straight games this season.");
    } else if (t.csTab === "dvp") {
      const nfl = t.sport === "NFL";
      const tbl = nfl ? feed.dvp_nfl && feed.dvp_nfl.table : feed.dvp && feed.dvp.table;
      if (!tbl) body = empty(NA, `No defense-vs-position table for ${t.sport}.`);
      else {
        const poss = Object.keys(tbl);
        const pos = poss.includes(t.csPos) ? t.csPos : poss[0];
        const stats = Object.keys(Object.values(tbl[pos])[0] || {}).filter((k) => k.endsWith(" rk")).map((k) => k.slice(0, -3));
        const stat = stats.includes(t.csStat) ? t.csStat : stats[0];
        const rows = Object.entries(tbl[pos]).map(([team, r]) => ({ team, value: r[stat], rank: r[`${stat} rk`] })).filter((r) => num(r.rank) != null).sort((a, b) => b.rank - a.rank);
        body = `<div class="chips">${poss.map((p) => chip(p === pos, `data-cs-pos="${esc(p)}"`, esc(p))).join("")}</div>
          <div class="chips">${stats.map((s) => chip(s === stat, `data-cs-stat="${esc(s)}"`, esc(L.statShort(s)))).join("")}</div>
          <p class="note" style="margin:0 16px 8px">Per-game ${esc(L.statShort(stat))} allowed to all ${esc(pos)} players combined (not one player). Rank 1 allows the least (toughest); the softest are at the top.</p>
          <div class="log" style="margin:0 12px"><table><thead><tr><th>Team</th><th>Allowed / game</th><th>Rank</th></tr></thead><tbody>${rows.map((r) => `<tr><td><b>${esc(r.team)}</b></td><td>${esc(L.fmt(r.value))}</td><td><b class="${r.rank > (2 * rows.length) / 3 ? "good" : r.rank <= rows.length / 3 ? "bad" : ""}">#${r.rank}</b></td></tr>`).join("")}</tbody></table></div>`;
      }
    } else if (t.csTab === "soft") {
      const allSoft = softSpots(feed, props), rows = allSoft.slice(0, t.show);
      body = `<p class="note" style="margin:0 16px 8px">Tonight's props against a top-5 softest defense for that stat and position (More), or a top-5 toughest (Less).</p>` +
        (rows.length ? `<div class="cs-list">${rows.map((x) => row(x, `<b class="${x.side === "over" ? "good" : "bad"}">${esc(L.statShort(x.p.stat))} #${x.d.rank} of ${x.d.n}</b><small>L10 ${x.h10}/${x.n10}${x.k >= 3 ? ` · ${x.k} straight` : ""}</small>`)).join("")}</div>${allSoft.length > t.show ? `<div class="actions"><button type="button" class="ghost" data-tl-more>Show more (${allSoft.length - t.show} left)</button></div>` : ""}` : empty("No soft spots tonight", "No prop is up against a top-5 soft or tough defense."));
    } else {
      body = empty("Line gaps between your books · data unavailable", "Tonight's lines come from one source per prop. Onyx Odds, Chalkboard, PrizePicks, Dabble and Kalshi prices are not all in the feed, so there is nothing to compare.");
    }
    return `<div class="page-head"><h2>Cheat sheets</h2><span class="pill">${esc(t.sport)}</span></div>
      <p class="page-sub">Real logs and DvP only. Analysis, not picks.</p>
      ${sportChips(feed, "data-tl-sport")}
      <div class="chips">${tabs.map(([k, l]) => chip(t.csTab === k, `data-cs-tab="${k}"`, esc(l) + (k === "gaps" ? " · n/a" : ""))).join("")}</div>${body}`;
  }

  // ============================================================ Calculators (pure math on what you type)
  const C = {};
  C.amToDec = (a) => (num(a) == null || a === 0 || (a > -100 && a < 100) ? null : a > 0 ? 1 + a / 100 : 1 + 100 / -a);
  C.decToAm = (d) => (num(d) == null || d <= 1 ? null : d >= 2 ? (d - 1) * 100 : -100 / (d - 1));
  C.decToProb = (d) => (num(d) == null || d <= 1 ? null : 1 / d);
  C.probToDec = (p) => (num(p) == null || p <= 0 || p >= 1 ? null : 1 / p);
  C.fracToDec = (s) => { const m = String(s || "").match(/^\s*(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)\s*$/); return m && +m[2] > 0 ? 1 + +m[1] / +m[2] : null; };
  C.decToFrac = (d) => { if (num(d) == null || d <= 1) return null; const x = d - 1; let best = [Math.round(x), 1], err = Math.abs(x - best[0]); for (let q = 1; q <= 100; q++) { const p = Math.round(x * q); const e = Math.abs(x - p / q); if (e < err - 1e-12) { best = [p, q]; err = e; } } return `${best[0]}/${best[1]}`; };
  C.convert = (kind, v) => {
    const d = kind === "am" ? C.amToDec(+v) : kind === "dec" ? (+v > 1 ? +v : null) : kind === "frac" ? C.fracToDec(v) : kind === "prob" ? C.probToDec(+v / 100) : null;
    return d == null ? null : { dec: d, am: C.decToAm(d), frac: C.decToFrac(d), prob: C.decToProb(d) };
  };
  C.parlay = (odds, stake, probs) => {
    const ds = odds.map((a) => C.amToDec(a)); if (!ds.length || ds.some((d) => d == null)) return null;
    const dec = ds.reduce((a, b) => a * b, 1);
    const out = { dec, am: C.decToAm(dec), implied: 1 / dec, payout: num(stake) != null ? stake * dec : null, profit: num(stake) != null ? stake * (dec - 1) : null };
    if (probs && probs.length === odds.length && probs.every((p) => num(p) != null && p > 0 && p < 1)) { out.prob = probs.reduce((a, b) => a * b, 1); out.ev = out.prob * dec - 1; }
    return out;
  };
  C.payout = (stake, kind, v) => { const d = kind === "mult" ? (+v > 0 ? +v : null) : C.amToDec(+v); return d == null || num(stake) == null ? null : { payout: stake * d, profit: stake * d - stake }; };
  C.devig = (odds, method) => {
    const q = odds.map((a) => { const d = C.amToDec(a); return d ? 1 / d : null; });
    if (q.length < 2 || q.some((x) => x == null)) return null;
    const sum = q.reduce((a, b) => a + b, 0), n = q.length;
    let p;
    if (method === "additive") p = q.map((x) => x - (sum - 1) / n);
    else if (method === "power") {
      let lo = 0.01, hi = 100;
      for (let i = 0; i < 200; i++) { const k = (lo + hi) / 2; const s = q.reduce((a, x) => a + Math.pow(x, k), 0); if (s > 1) lo = k; else hi = k; }
      const k = (lo + hi) / 2; p = q.map((x) => Math.pow(x, k));
    } else if (method === "shin") {
      const f = (z) => q.reduce((a, x) => a + (Math.sqrt(z * z + (4 * (1 - z) * x * x) / sum) - z) / (2 * (1 - z)), 0);
      let lo = 0, hi = 0.999;
      for (let i = 0; i < 200; i++) { const z = (lo + hi) / 2; if (f(z) > 1) lo = z; else hi = z; }
      const z = (lo + hi) / 2; p = q.map((x) => (Math.sqrt(z * z + (4 * (1 - z) * x * x) / sum) - z) / (2 * (1 - z)));
    } else p = q.map((x) => x / sum);
    if (p.some((x) => !isFinite(x) || x <= 0 || x >= 1)) return null;
    return { implied: q, vig: sum - 1, fair: p, fairAm: p.map((x) => C.decToAm(1 / x)) };
  };
  C.ev = (prob, am, stake = 1) => { const d = C.amToDec(am); if (d == null || num(prob) == null || prob <= 0 || prob >= 1) return null; const e = prob * (d - 1) - (1 - prob); return { evPer1: e, ev: e * stake, breakeven: 1 / d }; };
  C.kelly = (prob, am, frac = 1, bank) => { const d = C.amToDec(am); if (d == null || num(prob) == null || prob <= 0 || prob >= 1) return null; const b = d - 1; const f = Math.max(0, (b * prob - (1 - prob)) / b) * frac; return { f, stake: num(bank) != null ? f * bank : null }; };
  C.roi = (staked, returned) => (num(staked) == null || staked <= 0 || num(returned) == null ? null : { profit: returned - staked, roi: (returned - staked) / staked });
  C.hedge = (stake, am1, am2) => {
    const d1 = C.amToDec(am1), d2 = C.amToDec(am2); if (d1 == null || d2 == null || num(stake) == null || stake <= 0) return null;
    const eq = (stake * d1) / d2, be = stake / (d2 - 1);
    return { equal: { hedge: eq, profit: stake * d1 - stake - eq }, breakEven: { hedge: be, ifOrigWins: stake * d1 - stake - be } };
  };
  const list = (s) => String(s || "").split(/[,\s]+/).filter(Boolean).map(Number);
  const nz = (v) => (String(v).trim() === "" ? null : +v);
  const out = (rows) => `<div class="calc-out">${rows.map(([l, v, cls]) => `<div><span>${l}</span><b class="${cls || ""}">${v}</b></div>`).join("")}</div>`;
  const DASH = [["Result", "—"]];
  const CARDS = {
    conv: () => { const r = String(calc.conv_v).trim() === "" ? null : C.convert(calc.conv_kind, calc.conv_v); return out(r ? [["American", amTxt(r.am)], ["Decimal", r.dec.toFixed(3)], ["Fractional", esc(r.frac)], ["Implied", pc(r.prob)]] : DASH); },
    par: () => { const r = C.parlay(list(calc.par_legs), nz(calc.par_stake), calc.par_probs ? list(calc.par_probs).map((x) => x / 100) : null);
      return out(r ? [["Parlay odds", amTxt(r.am)], ["Decimal", r.dec.toFixed(3)], ["Implied", pc(r.implied)], ["Payout", money(r.payout)], ["Profit", money(r.profit)], ["EV", r.ev == null ? "—" : pc(r.ev), tone(r.ev)]] : DASH); },
    pay: () => { const r = C.payout(nz(calc.pay_stake), calc.pay_kind, calc.pay_v); return out(r ? [["Payout", money(r.payout)], ["Profit", money(r.profit), tone(r.profit)]] : DASH); },
    dv: () => { const odds = list(calc.dv_odds); const ms = ["multiplicative", "additive", "power", "shin"].map((m) => [m, C.devig(odds, m)]);
      return `<div class="log"><table><thead><tr><th>Method</th>${odds.map((_, i) => `<th>Side ${i + 1}</th>`).join("")}<th>Vig</th></tr></thead><tbody>${ms.map(([m, r]) => `<tr><td>${m[0].toUpperCase() + m.slice(1, 4)}</td>${r ? r.fair.map((p, i) => `<td>${pc(p)}<br><small>${amTxt(r.fairAm[i])}</small></td>`).join("") : odds.map(() => "<td>—</td>").join("")}<td>${r ? pc(r.vig, 2) : "—"}</td></tr>`).join("")}</tbody></table></div>`; },
    ev: () => { const r = calc.ev_prob === "" || calc.ev_odds === "" ? null : C.ev(+calc.ev_prob / 100, +calc.ev_odds, nz(calc.ev_stake) == null ? 1 : +calc.ev_stake);
      return out(r ? [["EV", money(r.ev), tone(r.ev)], ["EV per $1", pc(r.evPer1), tone(r.evPer1)], ["Break-even", pc(r.breakeven)]] : DASH); },
    kelly: () => { const r = calc.k_prob === "" || calc.k_odds === "" ? null : C.kelly(+calc.k_prob / 100, +calc.k_odds, +calc.k_frac || 1, calc.k_bank === "" ? null : +calc.k_bank);
      return out(r ? [["Stake %", pc(r.f, 2)], ["Stake", money(r.stake)]] : DASH); },
    roi: () => { const r = C.roi(calc.roi_st === "" ? null : +calc.roi_st, calc.roi_ret === "" ? null : +calc.roi_ret); return out(r ? [["Profit", money(r.profit), tone(r.profit)], ["ROI", pc(r.roi), tone(r.roi)]] : DASH); },
    hedge: () => { const r = calc.h_o1 === "" || calc.h_o2 === "" ? null : C.hedge(nz(calc.h_stake), +calc.h_o1, +calc.h_o2);
      return out(r ? [["Equal-profit hedge", money(r.equal.hedge)], ["Locked profit", money(r.equal.profit), tone(r.equal.profit)], ["Break-even hedge", money(r.breakEven.hedge)], ["If original wins", money(r.breakEven.ifOrigWins), tone(r.breakEven.ifOrigWins)]] : DASH); },
  };
  function calcCards() {
    const inp = (card, k, label, ph) => `<label class="calc-in"><span>${label}</span><input type="text" inputmode="${/legs|probs|odds|dv_/.test(k) && k !== "ev_odds" && k !== "k_odds" ? "text" : "decimal"}" autocomplete="off" data-calc="${k}" data-card="${card}" value="${esc(calc[k])}" placeholder="${esc(ph || "")}"></label>`;
    const sel = (k, opts) => `<div class="chips" style="padding:4px 0">${opts.map(([v, l]) => chip(calc[k] === v, `data-calc-set="${k}:${v}"`, l)).join("")}</div>`;
    const card = (id, title, sub, inner) => `<section class="settings-card calc-card"><h3>${title}</h3><p>${sub}</p>${inner}<div data-calc-out="${id}">${CARDS[id]()}</div></section>`;
    return [
      card("conv", "Odds converter", "Type one format; the rest follow.", sel("conv_kind", [["am", "American"], ["dec", "Decimal"], ["frac", "Fractional"], ["prob", "Implied %"]]) + inp("conv", "conv_v", "Odds", "-110")),
      card("par", "Parlay", "American odds for each leg, separated by commas. Chances optional (%).", inp("par", "par_legs", "Leg odds", "-110, +150") + inp("par", "par_probs", "Your chance per leg % (optional)", "55, 40") + inp("par", "par_stake", "Stake $")),
      card("pay", "Payout", "Pick'em apps: type the multiplier your app shows. Books: American odds.", sel("pay_kind", [["mult", "Multiplier (x)"], ["am", "American"]]) + inp("pay", "pay_stake", "Stake $") + inp("pay", "pay_v", calc.pay_kind === "mult" ? "Multiplier" : "Odds")),
      card("dv", "No-vig (devig)", "Both (or all) sides' American odds from one book.", inp("dv", "dv_odds", "Odds for each side", "-120, +100")),
      card("ev", "Expected value", "Your chance and the price you'd get.", inp("ev", "ev_prob", "Win chance %") + inp("ev", "ev_odds", "American odds") + inp("ev", "ev_stake", "Stake $")),
      card("kelly", "Kelly", "Fraction of bankroll; 0.25 = quarter Kelly.", inp("kelly", "k_prob", "Win chance %") + inp("kelly", "k_odds", "American odds") + inp("kelly", "k_frac", "Kelly fraction") + inp("kelly", "k_bank", "Bankroll $ (optional)")),
      card("roi", "ROI", "Totals from your own record.", inp("roi", "roi_st", "Total staked $") + inp("roi", "roi_ret", "Total returned $")),
      card("hedge", "Hedge", "Original bet and the odds on the other side now.", inp("hedge", "h_stake", "Original stake $") + inp("hedge", "h_o1", "Original odds") + inp("hedge", "h_o2", "Hedge odds")),
    ].join("");
  }
  function calcScreen() {
    return `<div class="page-head"><h2>Calculators</h2></div>
      <p class="page-sub">Math on the numbers you type. Nothing is filled in for you, and nothing is placed.</p>${calcCards()}
      <div class="actions"><button type="button" class="ghost" data-calc-clear>Clear all inputs</button></div>`;
  }
  document.addEventListener("input", (e) => {
    const el = e.target;
    if (!el || !el.dataset || !el.dataset.calc) return;
    calc[el.dataset.calc] = el.value;
    saveCalc();
    const box = document.querySelector(`[data-calc-out="${el.dataset.card}"]`);
    if (box && CARDS[el.dataset.card]) box.innerHTML = CARDS[el.dataset.card]();
  });

  // ============================================================ wiring
  function onClick(el, app) {
    const d = el.dataset;
    let again = true;
    if (d.tlSport) { t.sport = d.tlSport; t.csPos = null; t.csStat = null; t.show = 40; }
    else if (d.tlRate) t.minRate = +d.tlRate;
    else if (d.tlN) t.minN = +d.tlN;
    else if (d.tlSide) t.side = d.tlSide;
    else if (d.tlAngle) { const i = t.angles.indexOf(d.tlAngle); i >= 0 ? t.angles.splice(i, 1) : t.angles.push(d.tlAngle); }
    else if ("tlMore" in d) t.show += 40;
    else if (d.csTab) { t.csTab = d.csTab; t.show = 40; }
    else if (d.csPos) { t.csPos = d.csPos; t.csStat = null; }
    else if (d.csStat) t.csStat = d.csStat;
    else if (d.calcSet) { const [k, v] = d.calcSet.split(":"); calc[k] = v; saveCalc(); }
    else if ("calcClear" in d) { Object.assign(calc, calcDefaults); saveCalc(); }
    else again = false;
    if (again) { save(); app.render(); }
    return again;
  }
  const SEL = "[data-tl-sport],[data-tl-rate],[data-tl-n],[data-tl-side],[data-tl-angle],[data-tl-more],[data-cs-tab],[data-cs-pos],[data-cs-stat],[data-calc-set],[data-calc-clear]";
  function sportOk(app) { const s = (app.state.feed && app.state.feed.sports) || []; if (!s.includes(t.sport) && s.length) t.sport = s.includes("NBA") ? "NBA" : s[0]; }
  const wrap = (fn) => (app) => { sportOk(app); return fn(app); };
  window.Tools = { SEL, onClick, C, trendsForProp, trendList, streaks, softSpots };
  if (window.Views) Object.assign(Views.screens, {
    trends: { title: "Trends", icon: "📊", sub: "Hit-rate angles on tonight's lines: H2H, home/road, B2B, streak, pace, soft D", render: wrap(trends) },
    cheats: { title: "Cheat sheets", icon: "📋", sub: "Prop streaks, defense vs position, soft spots", render: wrap(cheats) },
    modelcheck: { title: "Model check", icon: "🧪", sub: "Stored chances vs real results (unproven)", render: modelCheck },
    calc: { noFeed: true, title: "Calculators", icon: "🧮", sub: "Odds, parlay, payout, devig, EV, Kelly, ROI, hedge", render: calcScreen },
  });
})();
