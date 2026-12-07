/* Prop Lab (NBA) for the phone, ported from the desktop proplab.js + shotchart.js.
   Graph, shot zones / play types vs the defense, with/without teammates, similar players.
   Everything comes from the feed. Missing pieces say "data unavailable". Models are unproven. */
"use strict";
(function () {
  const L = window.Lib;
  const UNAVAILABLE = "data unavailable";
  const ZONES = ["Left Corner 3", "Right Corner 3", "Restricted Area", "In The Paint (Non-RA)", "Mid-Range", "Above the Break 3"];
  // Half court, hoop at the top. Paint excludes the restricted area (evenodd); mid-range meets the 3-pt arc.
  const RA = "M 126 8 V 28 A 24 24 0 0 0 174 28 V 8 Z";
  const ARC = "C 248 160 210 208 150 208 C 90 208 52 160 52 92";
  const PATHS = {
    "Left Corner 3": "M 8 8 H 52 V 92 H 8 Z",
    "Right Corner 3": "M 248 8 H 292 V 92 H 248 Z",
    "Restricted Area": RA,
    "In The Paint (Non-RA)": "M 110 8 H 190 V 122 H 110 Z " + RA,
    "Mid-Range": "M 52 8 H 110 V 122 H 190 V 8 H 248 V 92 " + ARC + " Z",
    "Above the Break 3": "M 8 92 V 272 H 292 V 92 H 248 " + ARC + " Z",
  };
  const XY = {
    "Left Corner 3": [30, 50], "Right Corner 3": [270, 50], "Restricted Area": [150, 48],
    "In The Paint (Non-RA)": [150, 92], "Mid-Range": [150, 168], "Above the Break 3": [150, 244],
  };
  const PILLS = [["cs", "C&S", "Spotup"], ["lt10", "<10 ft", null], ["pullup", "Pull Up", null]];
  const FILL = { tough: "rgba(239,68,68,.42)", soft: "rgba(34,197,94,.40)", mid: "rgba(191,219,254,.30)" };
  const MUTED = "rgba(255,255,255,.08)";
  // "Research" is the desktop 1.5.6 prop page (filters, alt-line slider) run unchanged through bridge.js.
  const TABS = [["research", "Research"], ["graph", "Graph"], ["shots", "Shots"], ["mates", "Teammates"], ["similar", "Similar"]];

  const ls = (() => { try { return JSON.parse(localStorage.getItem("slump.lab") || "{}"); } catch { return {}; } })();
  const lab = {
    propId: ls.propId || null, side: ls.side === "under" ? "under" : "over", tab: TABS.some((t) => t[0] === ls.tab) ? ls.tab : "research",
    sz: ls.sz === "opp" ? "opp" : "player", win: [5, 10, 20].includes(ls.win) ? ls.win : 10, with: [], without: [],
  };
  function save() {
    try { localStorage.setItem("slump.lab", JSON.stringify({ propId: lab.propId, side: lab.side, tab: lab.tab, sz: lab.sz, win: lab.win })); } catch { /* optional */ }
  }

  // Same desktop line picker (S.altSel) as the player page — drives hit rates and the graph marker.
  function bookView(p, side) {
    const feed = window.SlumpApp && window.SlumpApp.state && window.SlumpApp.state.feed;
    if (feed && window.Bridge) window.Bridge.sync(feed);
    if (p && window.S && S.lineView && S.idx && S.idx.props[p.id]) return S.lineView(p, side || lab.side);
    return { line: p && p.line, s: p && p.sides && p.sides[side || lab.side], posted: true };
  }
  function bookLine(p, side) {
    const v = bookView(p, side);
    return v && v.line != null ? v.line : (p && p.line);
  }

  const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  function statTitle(p) {
    const s = String(p.stat_name || L.statShort(p.stat));
    const pre = `${p.player}:`;
    return s.toLowerCase().startsWith(pre.toLowerCase()) ? s.slice(pre.length).trim() : s;
  }
  function labProps(feed) {
    return ((feed && feed.props) || []).filter((p) => p.sport === "NBA" && L.num(p.line) != null && p.pk && !["SPREAD", "GAME_TOTAL", "TEAM_TOTAL"].includes(p.stat));
  }
  function currentProp(feed) {
    const props = labProps(feed);
    let p = props.find((x) => x.id === lab.propId);
    if (!p && props.length) {
      p = props.slice().sort((a, b) => L.bestScore(b) - L.bestScore(a))[0];
      lab.propId = p.id;
      lab.side = L.bestSide(p) || "over";
    }
    return p || null;
  }

  function summ(vals, line, side) {
    const nums = vals.filter((v) => L.num(v) != null);
    const hn = nums.filter((v) => v !== line);
    const hits = hn.filter((v) => (side === "over" ? v > line : v < line)).length;
    const avg = mean(nums);
    return { n: nums.length, hits, hn: hn.length, rate: hn.length ? hits / hn.length : null, avg, diff: avg == null ? null : avg - line };
  }

  // ---------- graph ----------
  function graphSvg(games, line, side) {
    if (!games.length) return `<div class="empty">Recent games: ${UNAVAILABLE}.</div>`;
    const W = 340, H = 170, pad = 22, bw = (W - pad * 2) / games.length;
    const vals = games.map((g) => g.v).filter((v) => L.num(v) != null);
    const max = Math.max(line * 1.4, ...vals, 1);
    const y = (v) => H - pad - (v / max) * (H - pad * 2);
    const bars = games.map((g, i) => {
      const x = pad + i * bw + bw * 0.15, w = bw * 0.7;
      if (L.num(g.v) == null) return `<text x="${x + w / 2}" y="${H - pad - 4}" text-anchor="middle" font-size="9" fill="#6b7280">—</text>`;
      const hit = g.v === line ? null : side === "over" ? g.v > line : g.v < line;
      const col = hit == null ? "#9ca3af" : hit ? "#22c55e" : "#ef4444";
      const top = y(g.v);
      return `<rect x="${x.toFixed(1)}" y="${top.toFixed(1)}" width="${w.toFixed(1)}" height="${(H - pad - top).toFixed(1)}" rx="3" fill="${col}"/>
        <text x="${(x + w / 2).toFixed(1)}" y="${(top - 3).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#e5e7eb">${L.esc(L.fmt(g.v))}</text>
        <text x="${(x + w / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="8.5" fill="#6b7280">${L.esc(g.opp || "")}</text>`;
    }).join("");
    const ly = y(line);
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Recent games vs the line" class="lab-graph">
      ${bars}
      <line x1="${pad}" x2="${W - pad}" y1="${ly.toFixed(1)}" y2="${ly.toFixed(1)}" stroke="#3b82f6" stroke-width="1.5" stroke-dasharray="4 3"/>
      <text x="${W - pad}" y="${(ly - 4).toFixed(1)}" text-anchor="end" font-size="10" font-weight="700" fill="#bfdbfe">${L.esc(L.fmt(line))}</text>
    </svg>`;
  }
  function tabGraph(feed, p) {
    const line = bookLine(p);
    const pl = feed.players && feed.players[L.playerKeyOf(p)];
    const vals = L.statValues(pl, p.stat) || [];
    const log = (pl && pl.log) || [];
    if (!log.length || !vals.length) return `<div class="empty">Game log for ${L.esc(p.player)}: ${UNAVAILABLE}.</div>`;
    const games = log.map((g, i) => ({ d: g.d, opp: g.opp, home: g.home, min: g.min, v: vals[i] }));
    // Log is newest first; draw oldest → newest left to right.
    const shown = games.slice(0, lab.win).reverse();
    const rows = [5, 10, 20].map((n) => {
      const s = summ(games.slice(0, n).map((g) => g.v), line, lab.side);
      return `<div class="lab-stat"><span>L${n}</span><b class="${s.rate == null ? "" : s.rate >= 0.55 ? "good" : s.rate <= 0.45 ? "bad" : ""}">${s.hn ? `${s.hits}/${s.hn}` : "—"}</b><small>avg ${L.esc(L.fmt(s.avg))}</small></div>`;
    }).join("");
    const season = summ(vals, line, lab.side);
    return `<div class="chips" style="padding:0 0 8px">${[5, 10, 20].map((n) => `<button type="button" class="chip ${lab.win === n ? "on" : ""}" data-lab-win="${n}">L${n}</button>`).join("")}</div>
      ${graphSvg(shown, line, lab.side)}
      <div class="lab-stats">${rows}<div class="lab-stat"><span>Log</span><b>${season.hn ? `${season.hits}/${season.hn}` : "—"}</b><small>avg ${L.esc(L.fmt(season.avg))}</small></div></div>
      <p class="note" style="margin:8px 0 0">Real past games from the feed's log (${log.length} games). Green = ${L.esc(L.sideLabel(lab.side))} hit at ${L.esc(L.fmt(line))}, red = missed, gray = push. Past hits don't prove future ones.</p>`;
  }

  // ---------- shots ----------
  function rankTone(rank, n) {
    if (L.num(rank) == null) return null;
    const r = Number(rank), N = Number(n || 30);
    if (r <= 10) return "tough";
    if (r >= 20 && r <= N) return "soft";
    return "mid";
  }
  function pctLabel(v) {
    if (L.num(v) == null) return null;
    const x = Number(v);
    return x >= 0 && x <= 1.5 ? `${Math.round(100 * x)}%` : `${Math.round(x)}%`;
  }
  function styleView(feed, p) {
    const st = feed.style;
    if (!st) return { available: false, reason: "Play-type and shot-zone data: data unavailable. The morning board job publishes it automatically.", me: false, no_shot_data_yet: false };
    const me = (st.players || {})[L.styleNorm(p.player)];
    const opp = p.opp ? (st.teams || {})[L.teamKey(p.opp, st.teams || {})] : null;
    const lg = st.league || {};
    const labels = Object.fromEntries((st.playtypes || []).map((x) => [x.id, x.label]));
    const zones = [];
    for (const z of st.zones || ZONES) {
      const d = ((me && me.zones) || {})[z] || {};
      const o = ((opp && opp.zones) || {})[z] || {};
      if (!Object.keys(d).length && !Object.keys(o).length) continue;
      const n = ((lg.zones || {})[z] || {}).n_teams || 30;
      zones.push({ zone: z, share: d.share, fg_pct: d.fg_pct, fga: d.fga, opp_fg_pct: o.fg_pct, opp_rank: o.rank, n_teams: n, tone: rankTone(o.rank, n) });
    }
    const pills = PILLS.map(([id, label, src]) => {
      if (!src) return { id, label, available: false };
      const d = ((me && me.play) || {})[src] || {};
      const o = ((opp && opp.play) || {})[src] || {};
      if (!Object.keys(d).length && !Object.keys(o).length) return { id, label, available: false };
      const n = ((lg.play || {})[src] || {}).n_teams || 30;
      return { id, label, available: true, share: d.poss_pct, opp_rank: o.rank, tone: rankTone(o.rank, n) };
    });
    const play = Object.entries((me && me.play) || {}).map(([pt, d]) => {
      const o = ((opp && opp.play) || {})[pt] || {};
      return { label: labels[pt] || pt, poss_pct: d.poss_pct, ppp: d.ppp, opp_ppp: o.ppp, opp_rank: o.rank, n: ((lg.play || {})[pt] || {}).n_teams || 30 };
    }).sort((a, b) => (b.poss_pct || 0) - (a.poss_pct || 0));
    const available = zones.length > 0 || play.length > 0;
    const noYet = !me || !Object.keys((me && me.zones) || {}).length || Object.values(me.zones).every((z) => !z || !z.fga);
    let reason = null;
    if (!available) reason = noYet ? `No shot data yet for ${p.player}.` : `${p.player}: data unavailable in the NBA.com style data.`;
    return { available, reason, me: !!me, no_shot_data_yet: !!noYet, opp: p.opp, oppFound: !!opp, zones, pills, play, asof: st.asof };
  }
  function courtSvg(zones, mode) {
    const by = Object.fromEntries((zones || []).map((z) => [z.zone, z]));
    const out = ['<svg viewBox="0 0 300 280" width="100%" role="img" aria-label="Shooting zones" class="lab-court">',
      '<rect x="4" y="4" width="292" height="272" rx="8" fill="#0c0c0c" stroke="rgba(255,255,255,.08)"/>'];
    for (const [name, d] of Object.entries(PATHS)) {
      const z = by[name] || {};
      out.push(`<path d="${d}" fill-rule="evenodd" fill="${FILL[z.tone] || MUTED}" stroke="rgba(255,255,255,.14)" stroke-width="1"/>`);
    }
    out.push('<rect x="110" y="8" width="80" height="114" fill="none" stroke="rgba(255,255,255,.28)" stroke-width="1.2"/>',
      '<circle cx="150" cy="28" r="5" fill="none" stroke="#3b82f6" stroke-width="1.6"/>',
      '<path d="M 52 92 C 52 160 90 208 150 208 C 210 208 248 160 248 92" fill="none" stroke="rgba(255,255,255,.28)" stroke-width="1.2"/>');
    for (const z of zones || []) {
      const xy = XY[z.zone];
      const pctv = pctLabel(mode === "player" ? z.share : z.opp_fg_pct);
      const lab1 = pctv || "—";
      const lab2 = z.opp_rank != null ? `#${z.opp_rank}` : "";
      if (!xy) continue;
      out.push(`<text x="${xy[0]}" y="${xy[1]}" text-anchor="middle" font-size="13" font-weight="800" fill="#fff">${L.esc(lab1)}</text>`);
      if (lab2) out.push(`<text x="${xy[0]}" y="${xy[1] + 14}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#bfdbfe">${L.esc(lab2)}</text>`);
    }
    out.push("</svg>");
    return out.join("");
  }
  function requestShotzones(p) {
    if (!p || !p.player || !window.Feed || !Feed.downloadShotzones) return;
    const lab = (window.state || window.LabState || {});
    const tried = (window.__szTried = window.__szTried || {});
    if (tried[p.player]) return;
    tried[p.player] = true;
    Feed.downloadShotzones().then((r) => {
      if (!r || !r.ok || !r.data) return;
      const host = window.SlumpApp || window.App;
      const feed = host && host.state && host.state.feed;
      if (!feed) return;
      Feed.applyStyle(feed, r.data);
      if (host && typeof host.render === "function") host.render();
    }).catch(() => {});
  }
  function tabShots(feed, p) {
    const sv = styleView(feed, p);
    if (p && (!sv.available || sv.no_shot_data_yet)) requestShotzones(p);
    if (!sv.available) return `<div class="empty"><b>Shot chart</b>${L.esc(sv.reason || `No shot data yet for ${p.player}.`)}</div>`;
    const toggles = `<div class="chips" style="padding:0 0 8px">${[["player", "Player"], ["opp", "Opp defense"]].map(([k, l]) =>
      `<button type="button" class="chip ${lab.sz === k ? "on" : ""}" data-lab-sz="${k}">${l}</button>`).join("")}</div>`;
    const tone = { tough: "bad", soft: "good" };
    const pills = sv.pills.map((x) => {
      const v = !x.available ? UNAVAILABLE : lab.sz === "player" ? [pctLabel(x.share), x.opp_rank != null ? `#${x.opp_rank}` : null].filter(Boolean).join(" · ") || UNAVAILABLE
        : x.opp_rank != null ? `#${x.opp_rank}` : UNAVAILABLE;
      return `<div class="lab-pill"><span>${L.esc(x.label)}</span><b class="${x.available ? tone[x.tone] || "" : "dim"}">${L.esc(v)}</b></div>`;
    }).join("");
    const play = sv.play.length ? `<div class="log"><table><thead><tr><th>Play type</th><th>Share</th><th>PPP</th><th>Opp PPP</th><th>Opp rk</th></tr></thead><tbody>
      ${sv.play.slice(0, 8).map((r) => `<tr><td>${L.esc(r.label)}</td><td>${L.esc(pctLabel(r.poss_pct) || "—")}</td><td>${L.esc(L.fmt(r.ppp, 2))}</td><td>${L.esc(L.fmt(r.opp_ppp, 2))}</td>
        <td class="${tone[rankTone(r.opp_rank, r.n)] || ""}">${r.opp_rank != null ? "#" + L.esc(r.opp_rank) : "—"}</td></tr>`).join("")}</tbody></table></div>`
      : `<p class="note" style="margin:8px 0">Play types for ${L.esc(p.player)}: ${UNAVAILABLE}.</p>`;
    const cap = `${sv.asof ? `NBA.com data as of ${L.esc(sv.asof)}. ` : ""}${sv.opp ? (sv.oppFound ? `Opponent ${L.esc(sv.opp)}. ` : `No style row for ${L.esc(sv.opp)}, so defense ranks show —. `) : "No opponent on this prop. "}${sv.me ? "" : `No shot data yet for ${L.esc(p.player)}; the court shows the defense only. `}Rank 1 = toughest defense. Green = ranks 20–30, red = top 10.`;
    return `${toggles}<p class="note" style="margin:0 0 8px">${cap}</p>
      <div class="lab-court-wrap">${courtSvg(sv.zones, lab.sz)}</div>
      <div class="lab-pills">${pills}</div>
      <p class="note" style="margin:8px 0">${lab.sz === "player" ? "Numbers are his share of shots by zone." : "Numbers are FG% the defense allows by zone."} C&amp;S is Synergy spot-up. &lt;10 ft and Pull Up are data unavailable until those splits are in the feed.</p>
      <h4 class="lab-h">Play types vs ${L.esc(p.opp || "defense")}</h4>${play}`;
  }

  // ---------- teammates ----------
  function teammateOptions(pl) {
    const wo = pl.wo || {}, wi = pl.wi || {};
    return [...new Set([...Object.keys(wo), ...Object.keys(wi)])].map((n) => ({ name: n, out: (wo[n] || []).length, in: (wi[n] || []).length }))
      .sort((a, b) => b.out - a.out || b.in - a.in);
  }
  function splitIdx(pl, withs, withouts) {
    const wo = pl.wo || {}, wi = pl.wi || {};
    const keep = [];
    (pl.log || []).forEach((r, i) => {
      if (r.gid == null) return;
      if (withs.every((n) => (wi[n] || []).includes(r.gid)) && withouts.every((n) => (wo[n] || []).includes(r.gid))) keep.push(i);
    });
    return keep;
  }
  function tabMates(feed, p) {
    const pl = feed.players && feed.players[L.playerKeyOf(p)];
    if (!pl || !(pl.log || []).length) return `<div class="empty">Teammate splits: ${UNAVAILABLE}.</div>`;
    const opts = teammateOptions(pl);
    if (!opts.length) return `<div class="empty">Teammate splits for ${L.esc(p.player)}: ${UNAVAILABLE} (no box-score teammate rows).</div>`;
    const outs = new Set((((feed.injuries || {}).NBA) || []).filter((r) => String(r.status || "").toLowerCase() === "out").map((r) => r.player));
    const vals = L.statValues(pl, p.stat) || [];
    const line = bookLine(p);
    const idx = splitIdx(pl, lab.with, lab.without).filter((i) => i < vals.length);
    const f = summ(idx.map((i) => vals[i]), line, lab.side);
    const base = summ(vals, line, lab.side);
    const avgMin = mean(idx.map((i) => pl.log[i].min).filter((m) => L.num(m) != null));
    const chip = (o) => {
      const st = lab.without.includes(o.name) ? "without" : lab.with.includes(o.name) ? "with" : "";
      return `<button type="button" class="chip ${st ? "on" : ""}" data-lab-mate="${L.esc(o.name)}">${st === "without" ? "Without " : st === "with" ? "With " : ""}${L.esc(o.name)}${outs.has(o.name) ? " · Out tonight" : ""}</button>`;
    };
    const chosen = lab.with.length || lab.without.length;
    return `<p class="note" style="margin:0 0 8px">Tap a teammate to filter: first tap = games he sat, second = games he played, third = clear. Counts only games where the feed knows his status.</p>
      <div class="chips" style="padding:0 0 10px;flex-wrap:wrap">${opts.slice(0, 12).map(chip).join("")}</div>
      <div class="summary" style="margin:0 0 8px">
        <div class="row"><span>${chosen ? "Filtered games" : "All logged games"}</span><b>${f.n}</b></div>
        <div class="row"><span>${L.esc(L.sideLabel(lab.side))} ${L.esc(L.fmt(line))} hits</span><b class="${f.rate == null ? "" : f.rate >= 0.55 ? "good" : f.rate <= 0.45 ? "bad" : ""}">${f.hn ? `${f.hits}/${f.hn} (${L.pct(f.rate, 0)})` : "—"}</b></div>
        <div class="row"><span>Average</span><b>${L.esc(L.fmt(f.avg))}${f.diff != null ? ` (${f.diff >= 0 ? "+" : ""}${L.fmt(f.diff)})` : ""}</b></div>
        <div class="row"><span>Avg minutes</span><b>${L.esc(L.fmt(avgMin))}</b></div>
        <div class="row"><span>Full log for comparison</span><b>${base.hn ? `${base.hits}/${base.hn}` : "—"} · avg ${L.esc(L.fmt(base.avg))}</b></div>
      </div>
      ${f.n && f.n < 5 ? `<p class="note" style="margin:0">Small sample (${f.n} games). Treat as noise.</p>` : ""}`;
  }

  // ---------- similar ----------
  function tabSimilar(feed, p) {
    const sim = feed.similar && feed.similar.players && feed.similar.players[p.pk];
    const codes = (feed.similar && feed.similar.stats) || ["PTS", "REB", "AST", "3PM", "PRA"];
    if (!sim || !codes.includes(p.stat)) return `<div class="empty">Similar players vs this defense: ${UNAVAILABLE}${codes.includes(p.stat) ? "" : ` for ${L.esc(L.statShort(p.stat))} (only ${codes.map(L.statShort).join(", ")})`}.</div>`;
    const rows = [];
    for (const s of sim.list || []) for (const g of s.games || []) {
      const v = g.vals && g.vals[p.stat];
      if (L.num(v) == null) continue;
      const ln = g.lines && L.num(g.lines[p.stat]) != null ? g.lines[p.stat] : null;
      rows.push({ name: s.name, team: s.team, d: g.d, v, ln, res: ln == null ? null : v > ln ? "over" : v < ln ? "under" : "push" });
    }
    if (!rows.length) return `<div class="empty">No similar players have a logged game vs ${L.esc(sim.opp || p.opp)} yet.</div>`;
    const lined = rows.filter((r) => r.ln != null);
    const overs = lined.filter((r) => r.res === "over").length, unders = lined.filter((r) => r.res === "under").length;
    return `<p class="note" style="margin:0 0 8px">Same position group, nearest season profile, their real games vs ${L.esc(sim.opp || p.opp)}. Lines only where one was logged.</p>
      <div class="summary" style="margin:0 0 8px">
        <div class="row"><span>Games</span><b>${rows.length}</b></div>
        <div class="row"><span>Average ${L.esc(L.statShort(p.stat))}</span><b>${L.esc(L.fmt(mean(rows.map((r) => r.v))))}</b></div>
        <div class="row"><span>Went over / under their line</span><b>${lined.length ? `${overs} / ${unders} of ${lined.length}` : "—"}</b></div>
      </div>
      <div class="log"><table><thead><tr><th>Player</th><th>Date</th><th>${L.esc(L.statShort(p.stat))}</th><th>Line</th></tr></thead><tbody>
      ${rows.slice(0, 16).map((r) => `<tr><td>${L.esc(r.name)} <small style="color:var(--dim)">${L.esc(r.team || "")}</small></td><td>${L.esc(r.d || "—")}</td><td>${L.esc(L.fmt(r.v))}</td>
        <td class="${r.res === "over" ? "good" : r.res === "under" ? "bad" : ""}">${r.ln == null ? "—" : L.esc(L.fmt(r.ln))}</td></tr>`).join("")}</tbody></table></div>`;
  }

  // ---------- screen ----------
  function render(app) {
    const feed = app.state.feed;
    const p = currentProp(feed);
    if (!p) return `<div class="empty"><b>Prop Lab is NBA only</b>No NBA props with a line on this board — data unavailable.</div>`;
    const props = labProps(feed);
    const players = [...new Map(props.map((x) => [x.pk, x])).values()].sort((a, b) => a.player.localeCompare(b.player));
    const mine = props.filter((x) => x.pk === p.pk).sort((a, b) => L.bestScore(b) - L.bestScore(a));
    const view = bookView(p, lab.side);
    const s = view.s || (p.sides && p.sides[lab.side]);
    const gp = s ? L.guard(s.prob) : null;
    const inSlip = app.state.slip.some((l) => l.propId === p.id && l.side === lab.side && Math.abs((L.num(l.line) ?? p.line) - view.line) < 1e-9);
    const picker = window.S && S.altPicker ? S.altPicker(p, lab.side) : "";
    const meanN = L.num(p.mean);
    const edge = meanN == null ? "" : `<p class="prop-edge"><b>Model ${L.esc(L.fmt(meanN))}${L.num(p.sd) != null ? ` ±${L.esc(L.fmt(p.sd))}` : ""}</b> (unproven) · ${L.esc(L.fmt(Math.abs(meanN - view.line)))} ${meanN >= view.line ? "over" : "under"} the line</p>`;
    let body = "";
    if (lab.tab === "research") body = window.Bridge ? window.Bridge.research(feed, p, lab.side) : `<div class="empty">${UNAVAILABLE}</div>`;
    else if (lab.tab === "shots") body = tabShots(feed, p);
    else if (lab.tab === "mates") body = tabMates(feed, p);
    else if (lab.tab === "similar") body = tabSimilar(feed, p);
    else body = tabGraph(feed, p);
    save();
    return `<div class="page-head"><h2>Prop Lab</h2><span class="pill">NBA · unproven</span></div>
      <div class="lab-pick">
        <label class="field" style="margin:0"><span class="sr">Player</span>
          <select id="lab-player" class="search">${players.map((x) => `<option value="${L.esc(x.pk)}" ${x.pk === p.pk ? "selected" : ""}>${L.esc(x.player)}</option>`).join("")}</select></label>
        <label class="field" style="margin:0"><span class="sr">Prop</span>
          <select id="lab-prop" class="search">${mine.map((x) => `<option value="${L.esc(x.id)}" ${x.id === p.id ? "selected" : ""}>${L.esc(L.statShort(x.stat))} ${L.esc(L.fmt(bookLine(x)))}</option>`).join("")}</select></label>
      </div>
      <div class="prop" style="margin-top:10px">
        <div class="prop-top"><div><div class="prop-stat">${L.esc(p.player)} · ${L.esc(statTitle(p))}</div>
          <div class="card-meta">${L.esc(p.game || "")}${p.start ? " · " + L.esc(L.etTime(p.start)) : ""}</div></div>
          <div class="prop-line">${L.esc(L.fmt(view.line))}</div></div>
        ${picker}
        ${edge}
        <div class="sides">${["over", "under"].map((k) => {
          const vk = bookView(p, k);
          const sk = vk.s || (p.sides && p.sides[k]);
          return `<button type="button" class="side-btn ${lab.side === k ? "on" : ""}" data-lab-side="${k}">
          <span class="lbl">${L.sideLabel(k)} ${L.esc(L.fmt(vk.line))}</span><span class="hit">${L.esc(L.pct(sk ? L.guard(sk.prob) : null, 0))}</span>
          <span class="sc">${sk ? `score ${L.esc(sk.score ?? "—")} · guarded` : UNAVAILABLE}</span></button>`;
        }).join("")}</div>
        <div class="actions" style="padding:10px 0 0">
          <button type="button" class="${inSlip ? "ghost" : "primary"}" ${s ? "" : "disabled"} data-toggle-leg="${L.esc(p.id)}|${lab.side}">${inSlip ? "On slip · tap to remove" : `Add ${L.sideLabel(lab.side)} to slip`}</button>
        </div>
        ${gp == null ? "" : `<p class="note" style="margin:6px 0 0">Model chance ${L.pct(gp, 0)} after the 5–85% guard. Unproven.</p>`}
      </div>
      <div class="chips" role="tablist">${TABS.map(([k, l]) => `<button type="button" role="tab" class="chip ${lab.tab === k ? "on" : ""}" data-lab-tab="${k}">${l}</button>`).join("")}</div>
      <section class="lab-body">${body}</section>`;
  }

  function onClick(t, app) {
    if (t.dataset.labTab) { lab.tab = t.dataset.labTab; if (window.Bridge) window.Bridge.ui.rsSheet = false; app.render(); return true; }
    if (t.dataset.labSide) { lab.side = t.dataset.labSide; app.render(); return true; }
    if (t.dataset.labSz) { lab.sz = t.dataset.labSz; app.render(); return true; }
    if (t.dataset.labWin) { lab.win = Number(t.dataset.labWin); app.render(); return true; }
    if (t.dataset.labMate) {
      const n = t.dataset.labMate;
      if (lab.without.includes(n)) { lab.without = lab.without.filter((x) => x !== n); lab.with.push(n); }
      else if (lab.with.includes(n)) lab.with = lab.with.filter((x) => x !== n);
      else lab.without.push(n);
      app.render();
      return true;
    }
    return false;
  }
  function bind(app) {
    const feed = app.state.feed;
    const ps = document.getElementById("lab-player");
    if (ps) ps.addEventListener("change", (e) => {
      const mine = labProps(feed).filter((x) => x.pk === e.target.value).sort((a, b) => L.bestScore(b) - L.bestScore(a));
      if (mine[0]) { lab.propId = mine[0].id; lab.side = L.bestSide(mine[0]) || "over"; lab.with = []; lab.without = []; }
      app.render();
    });
    const pr = document.getElementById("lab-prop");
    if (pr) pr.addEventListener("change", (e) => {
      const p = labProps(feed).find((x) => x.id === e.target.value);
      if (p) { lab.propId = p.id; lab.side = L.bestSide(p) || lab.side; }
      app.render();
    });
  }
  function open(propId, side) {
    lab.propId = propId;
    if (side) lab.side = side;
    lab.with = []; lab.without = [];
    save();
  }

  window.Lab = { render, onClick, bind, open, styleView, labProps };
})();
