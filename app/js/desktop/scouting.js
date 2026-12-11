/* Vendored unchanged from slump-desktop app/js/scouting.js @ f12674a by tools/sync-desktop.sh. Edit the desktop copy, then re-sync. */
/* Scouting (NBA): blowout-adjusted averages, his history vs tonight's opponent, short pregame notes and teammate on/off
   splits, all computed in the app from the feed's game logs (S.R.games), injuries, rest and odds. Nothing is invented:
   a block with too little data shows "—". Display only; it never changes the model, the probabilities or the 5-85% guard. */
"use strict";
(function () {
  const { state, esc, num, fmt } = S;
  const R = S.R;
  const BLOW = 15;          // a game "decided by a big margin": final margin of 15 or more, either way
  const MIN_CALM = 5, MIN_SIDE = 3;
  const NOT_SUMMED = new Set(["DD", "TD", "FANTASY", "SPREAD", "GAME_TOTAL", "TEAM_TOTAL"]);
  const sameTeam = (a, b) => R.sameTeam(a, b);
  const avg = (xs) => (xs.length ? xs.reduce((a, v) => a + v, 0) / xs.length : null);
  const f1 = (v) => (num(v) == null ? "—" : fmt(v, 1));
  const val = (x, code) => R.bagVal(x.bag, code);
  const nameKey = (s) => String(s || "").toLowerCase().replace(/[^a-z]/g, "");
  const rs = (x) => !x.st || x.st === "RS";

  function seasonGames(games, code) {
    const cur = R.curSeason(games);
    return games.filter((x) => x.szn === cur && rs(x) && val(x, code) != null);
  }
  // 1) Blowout-adjusted: all games, leave blowouts out, and count blowouts at half weight.
  function blowout(games, code, line) {
    if (NOT_SUMMED.has(code)) return null;
    const season = seasonGames(games, code);
    const known = season.filter((x) => num(x.mg) != null);
    const calm = known.filter((x) => Math.abs(x.mg) < BLOW), big = known.filter((x) => Math.abs(x.mg) >= BLOW);
    if (season.length < MIN_CALM || calm.length < MIN_CALM || known.length < season.length * 0.8) return null;
    const v = (x) => val(x, code);
    const all = avg(season.map(v)), ex = avg(calm.map(v));
    const wsum = calm.length + 0.5 * big.length;
    const weighted = (calm.reduce((a, x) => a + v(x), 0) + 0.5 * big.reduce((a, x) => a + v(x), 0)) / wsum;
    const hits = (xs) => xs.filter((x) => num(line) != null && v(x) > line).length;
    return { n: season.length, calmN: calm.length, bigN: big.length, all, ex, weighted, bigAvg: big.length ? avg(big.map(v)) : null,
      minAll: avg(season.map((x) => x.min).filter((m) => num(m) != null)), minCalm: avg(calm.map((x) => x.min).filter((m) => num(m) != null)),
      minBig: big.length ? avg(big.map((x) => x.min).filter((m) => num(m) != null)) : null,
      hitsAll: hits(season), hitsCalm: hits(calm), line };
  }
  // 2) His real games against tonight's opponent (every season in the saved logs).
  function vsOpp(games, code, opp, line) {
    if (!opp || NOT_SUMMED.has(code)) return null;
    const rows = games.filter((x) => sameTeam(x.opp, opp) && val(x, code) != null && rs(x)).sort((a, b) => (a.d < b.d ? 1 : -1));
    if (!rows.length) return null;
    const vs = rows.map((x) => val(x, code));
    return { n: rows.length, avg: avg(vs), hits: num(line) != null ? vs.filter((v) => v > line).length : null, rows: rows.slice(0, 6), line,
      seasons: new Set(rows.map((x) => x.szn)).size };
  }
  // 4) Teammate on/off: his average in games a teammate played vs missed (wo2 holds the game indexes).
  function onOff(pl, games, code, outNames) {
    if (!pl || !pl.wo2 || NOT_SUMMED.has(code)) return [];
    // only games with his current team, so "with / without" is not mixed with years on another roster
    games = games.filter((x) => !x.team || !pl.team || sameTeam(x.team, pl.team));
    const rows = [];
    for (const [n, v] of Object.entries(pl.wo2)) {
      if (v.t !== "tm") continue;
      const on = new Set(v.on || []), off = new Set(v.off || []);
      const a = games.filter((x) => x.i >= 0 && on.has(x.i) && val(x, code) != null).map((x) => val(x, code));
      const b = games.filter((x) => x.i >= 0 && off.has(x.i) && val(x, code) != null).map((x) => val(x, code));
      if (a.length < MIN_SIDE || b.length < MIN_SIDE) continue;
      rows.push({ name: n, withN: a.length, withAvg: avg(a), offN: b.length, offAvg: avg(b), diff: avg(b) - avg(a), out: outNames.has(nameKey(n)) });
    }
    rows.sort((x, y) => (x.out === y.out ? Math.abs(y.diff) - Math.abs(x.diff) : x.out ? -1 : 1));
    return rows.slice(0, 6);
  }
  function injuriesFor(team) {
    const list = (state.feed && state.feed.injuries && state.feed.injuries.NBA) || [];
    return list.filter((i) => sameTeam(i.team, team));
  }
  const names = (xs, n = 4) => xs.slice(0, n).map((i) => `${i.player} (${i.status})`).join(", ") + (xs.length > n ? ` +${xs.length - n} more` : "");
  // 3) Pregame notes: only facts the feed carries (injury report, rest, minutes, spread, his own splits).
  function notes(p, pl, games, code, bl, oo) {
    const out = [];
    const inj = p.injury && p.injury.status ? p.injury : null;
    if (inj) out.push(`He is listed ${inj.status}${inj.injury ? ` (${inj.injury})` : ""} on the injury report.`);
    const tm = injuriesFor(p.team).filter((i) => nameKey(i.player) !== nameKey(p.player) && /out|doubtful/i.test(i.status || ""));
    const tmq = injuriesFor(p.team).filter((i) => nameKey(i.player) !== nameKey(p.player) && /question|day-to-day|probable/i.test(i.status || ""));
    if (tm.length) out.push(`${p.team} teammates out or doubtful: ${names(tm)}.`);
    if (tmq.length) out.push(`${p.team} teammates questionable / day-to-day: ${names(tmq, 3)}.`);
    const op = injuriesFor(p.opp).filter((i) => /out|doubtful/i.test(i.status || ""));
    if (op.length) out.push(`${p.opp} out or doubtful: ${names(op)}.`);
    for (const r of oo.filter((x) => x.out).slice(0, 2))
      out.push(`Without ${r.name} (${r.offN} games) he averages ${f1(r.offAvg)} ${R.LABEL[code] || code} vs ${f1(r.withAvg)} with him (${r.withN} games).`);
    const rest = p.info && num(p.info.rest) != null ? p.info.rest : null;
    if (rest != null) {
      if (rest <= 0) {
        const cur = seasonGames(games, code), b = cur.filter((x) => x.rest === 0), o = cur.filter((x) => num(x.rest) != null && x.rest >= 1);
        out.push("Back-to-back tonight (0 days rest)." + (b.length >= 3 && o.length >= 3 ? ` In his ${b.length} back-to-backs this season he averaged ${f1(avg(b.map((x) => val(x, code))))} vs ${f1(avg(o.map((x) => val(x, code))))} with rest.` : " Too few back-to-backs this season to split."));
      } else out.push(`${rest} day${rest === 1 ? "" : "s"} of rest before tonight.`);
    }
    const mr = p.info && num(p.info.min_recent), ms = p.info && num(p.info.min_season);
    if (mr != null && ms != null && Math.abs(mr - ms) >= 3) out.push(`Minutes ${mr > ms ? "up" : "down"}: ${f1(mr)} recently vs ${f1(ms)} season average.`);
    const g = S.gameOf ? S.gameOf(p) : null;
    const spread = g && g.odds ? num(g.odds.spread_home) : null;
    if (spread != null && Math.abs(spread) >= 10) {
      out.push(`Spread ${Math.abs(spread)} points: a lopsided game is possible.${bl && bl.bigN >= 2 && bl.minBig != null && bl.minCalm != null ? ` In his ${bl.bigN} games decided by ${BLOW}+ he played ${f1(bl.minBig)} min vs ${f1(bl.minCalm)} in closer ones.` : ""}`);
    }
    if (bl && bl.n < 10) out.push(`Small sample: only ${bl.n} games this season.`);
    return out;
  }
  function scout(p) {
    if (!p || p.sport !== "NBA" || !state.feed) return null;
    const pl = S.player(S.playerKeyOf(p));
    const games = pl ? R.games(pl) : [];
    const code = p.stat;
    const bl = games.length ? blowout(games, code, p.line) : null;
    const vo = games.length ? vsOpp(games, code, p.opp, p.line) : null;
    const outSet = new Set(injuriesFor(p.team).filter((i) => /out|doubtful/i.test(i.status || "")).map((i) => nameKey(i.player)));
    const oo = onOff(pl, games, code, outSet);
    return { code, blow: bl, vs: vo, onoff: oo, notes: notes(p, pl, games, code, bl, oo) };
  }
  const memo = { feed: null, map: new Map() };
  function scoutCached(p) {
    if (memo.feed !== state.feed) { memo.feed = state.feed; memo.map = new Map(); }
    const k = p.id + "|" + p.line;
    if (!memo.map.has(k)) memo.map.set(k, scout(p));
    return memo.map.get(k);
  }
  const TIP_BLOW = `Season average for this stat with and without games decided by ${BLOW}+ points. Ex-blowouts leaves them out; Weighted counts them at half. Needs 5+ close games and margins on 80%+ of games. A view of his usual game, not the model.`;
  // Compact line for a prop card.
  S.scoutMini = function (p) {
    if (!p || p.sport !== "NBA") return "";
    const s = scoutCached(p);
    if (!s) return "";
    const b = s.blow;
    const ex = b ? `<span title="${esc(TIP_BLOW)}">Ex-blowout avg <b>${f1(b.ex)}</b> <small>(all ${f1(b.all)})</small></span>` : `<span class="dim" title="${esc(TIP_BLOW)}">Ex-blowout avg —</span>`;
    const note = s.notes.find((n) => !/^Small sample/.test(n));
    return `<div class="scout-mini">${ex}${note ? `<span class="scout-note" title="${esc(s.notes.join("  •  "))}">${esc(note)}</span>` : ""}</div>`;
  };
  const sideNote = (b, label) => (b ? `<small>${b} of ${label}</small>` : "");
  S.scoutPanel = function (p) {
    if (!p || p.sport !== "NBA") return "";
    const s = scout(p);
    if (!s) return "";
    const lab = R.LABEL[s.code] || (S.statShort ? S.statShort(s.code) : s.code), b = s.blow, v = s.vs;
    const blow = b
      ? `<div class="sc-kv"><span>All games</span><b>${f1(b.all)}</b><small>${b.n} games · over ${esc(b.line)}: ${b.hitsAll}/${b.n}</small></div>
         <div class="sc-kv"><span>Ex-blowouts</span><b>${f1(b.ex)}</b><small>${b.calmN} games · over ${esc(b.line)}: ${b.hitsCalm}/${b.calmN}</small></div>
         <div class="sc-kv"><span>Weighted (blowouts ½)</span><b>${f1(b.weighted)}</b></div>
         <div class="dim small">${b.bigN ? `${b.bigN} blowout game${b.bigN === 1 ? "" : "s"} (margin ${BLOW}+)${b.bigAvg != null ? `: he averaged ${f1(b.bigAvg)} ${esc(lab)}` : ""}${b.minBig != null ? ` in ${f1(b.minBig)} min` : ""}. Minutes all ${f1(b.minAll)} · ex-blowouts ${f1(b.minCalm)}.` : "No blowouts in his games this season, so the three numbers match."}</div>`
      : `<div class="sc-kv"><b>—</b><small>Not enough games with a final margin (needs 5+ close games).</small></div>`;
    const vs = v
      ? `<div class="sc-kv"><span>Avg vs ${esc(p.opp)}</span><b>${f1(v.avg)}</b><small>${v.n} game${v.n === 1 ? "" : "s"}, ${v.seasons} season${v.seasons === 1 ? "" : "s"}${v.hits != null ? ` · over ${esc(v.line)}: ${v.hits}/${v.n}` : ""}</small></div>
         <table class="sc-tbl"><thead><tr><th>Date</th><th></th><th>Result</th><th>Min</th><th>${esc(lab)}</th></tr></thead><tbody>${v.rows.map((x) => { const y = val(x, s.code); return `<tr><td>${esc(x.d)}</td><td>${x.home ? "vs" : "@"} ${esc(x.opp)}</td><td>${esc(x.res || "—")}${num(x.mg) != null ? ` ${Math.abs(x.mg)}` : ""}</td><td>${f1(x.min)}</td><td class="${num(p.line) != null && y > p.line ? "sc-over" : ""}">${f1(y)}</td></tr>`; }).join("")}</tbody></table>`
      : `<div class="sc-kv"><b>—</b><small>No saved games against ${esc(p.opp || "tonight's opponent")}.</small></div>`;
    const oo = s.onoff.length
      ? `<table class="sc-tbl"><thead><tr><th>Teammate</th><th>With</th><th>Without</th><th>Diff</th></tr></thead><tbody>${s.onoff.map((r) => `<tr><td>${esc(r.name)}${r.out ? ' <span class="sc-out">out tonight</span>' : ""}</td><td>${f1(r.withAvg)} <small>(${r.withN})</small></td><td>${f1(r.offAvg)} <small>(${r.offN})</small></td><td class="${r.diff >= 0 ? "sc-up" : "sc-down"}">${r.diff >= 0 ? "+" : ""}${f1(r.diff)}</td></tr>`).join("")}</tbody></table>`
      : `<div class="sc-kv"><b>—</b><small>No current-team teammate with 3+ games both with and without him.</small></div>`;
    const nt = s.notes.length ? `<ul class="sc-notes">${s.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : `<div class="sc-kv"><b>—</b><small>Nothing notable in the data we have.</small></div>`;
    return `<div class="panel-card scout-panel"><div class="panel-head"><div class="panel-title">🔎 Scouting · ${esc(lab)}</div><span class="dim small">computed from his saved games · not the model · see Help &amp; Glossary</span></div>
      <div class="sc-grid">
        <div class="sc-block"><h4 title="${esc(TIP_BLOW)}">Blowout-adjusted average</h4>${blow}</div>
        <div class="sc-block"><h4>Pregame notes</h4>${nt}</div>
        <div class="sc-block"><h4>vs ${esc(p.opp || "opponent")} history</h4>${vs}</div>
        <div class="sc-block"><h4 title="His average in games each teammate played vs missed (games in parentheses). Small samples swing a lot.">Teammate on/off</h4>${oo}</div>
      </div></div>`;
  };
  S.scout = scout;
})();
