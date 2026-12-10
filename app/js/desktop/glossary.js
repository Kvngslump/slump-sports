/* Vendored unchanged from slump-desktop app/js/glossary.js @ 3ba7c7f by tools/sync-desktop.sh. Edit the desktop copy, then re-sync. */
/* Help & Glossary. Text is written from the engine and app code (engine/score.py, prob_guard.py,
   calibration.py, ask_check.py, heater.py, steam.py, edges.py, montecarlo.py, desktop_feed.py and
   this app). If the data feed carries glossary entries from sportstool-app, those are shown first. */
"use strict";
(function () {
  const G = [
    // ---------------------------------------------------------------- metrics
    { cat: "Metrics", term: "Pick score (0–100)", body: [
      "A display score built only from outputs the board already has. It is not a separate model.",
      "Formula (engine/score.py): start at 50; add 200 × (model hit chance − implied chance), capped at ±30; add 40 × EV, capped at ±20; subtract 15 if the player has fewer than 5 saved games at the stat, or 6 if fewer than 10; then round and clip to 1–100.",
      "The implied chance comes from a real American price or Underdog's per-pick multiplier when one exists, otherwise the row's break-even. A missing term is skipped, never invented. The model hit chance used here is the guarded one.",
      "Rows marked insufficient data get no score." ] },
    { cat: "Metrics", term: "Hit chance: guarded vs raw", body: [
      "Guarded is the hit chance the app uses, held to 5–85%. For NBA and NFL, a calibration map (isotonic or Platt, fit per sport and per stat when the sample is large enough) is applied first, on a walk-forward / held-out split of graded boards. Sorting, pick score and EV all use guarded. The model is still unproven.",
      "When a pick is calibrated, the app labels it calibrated and keeps the unmapped model chance next to it (and on hover). Raw is the calibrated chance before the 5–85% cap. ",
      "If no calibration map is active, chances still get the older shrink toward the settled base rate, then the cap. If the feed has no raw number, the app shows —." ] },
    { cat: "Metrics", term: "The 5–85% guard", body: [
      "Some sport notebooks can return 100% or 0% when a game log is empty, all zeros, or has no spread (for example a normal curve with no standard deviation). Those rows are marked insufficient data and are not graded or scored.",
      "As a last-resort guard, any remaining hit chance is clamped to 5–85% (the web app's probability guard: floor 0.05, ceiling 0.85). For NBA and NFL, the recalibration map is applied before that cap. NHL and MLB models are left alone." ] },
    { cat: "Metrics", term: "Break-even", body: [
      "The hit chance a pick needs to pay for itself at the posted price or multiplier. Underdog's per-pick multiplier changes it, so two picks at the same line can have different break-evens." ] },
    { cat: "Metrics", term: "EV (expected value)", body: [
      "On the board, player page and slip legs: EV = guarded hit chance ÷ break-even − 1. Positive means the model's chance is above what the price needs. It is only as good as the model, which is unproven.",
      "The +EV vs books alert uses the market instead: the no-vig fair chance from other two-sided sources (or the sharp-book tape: FanDuel, DraftKings, BetMGM, Pinnacle, bet365) ÷ Underdog's break-even − 1, flagged when above 0 (engine/edges.py)." ] },
    { cat: "Metrics", term: "Fair odds", body: [
      "The American odds that match the guarded hit chance with no margin. At 50% or more: −100 × p ÷ (1 − p). Under 50%: +100 × (1 − p) ÷ p." ] },
    { cat: "Metrics", term: "Kelly", body: [
      "The Kelly fraction for a single pick, computed in the app from the guarded hit chance p and break-even b: decimal profit d = 1 ÷ b − 1, Kelly = (d × p − (1 − p)) ÷ d, shown as 0 when negative. Quarter Kelly (¼) is shown next to it.",
      "It is a sizing reference only. The app never places bets." ] },
    { cat: "Metrics", term: "Unproven", body: [
      "The projections and the game model have not beaten the market in the backtests. Every model number is labeled unproven. Treat them as one input, not a recommendation." ] },
    { cat: "Metrics", term: "Model projection (mean ± sd)", body: [
      "The projected stat average and spread the board graded with (the source is named in the feed, for example Estimator V2). Unproven." ] },
    { cat: "Metrics", term: "Opponent rank (defense vs position)", body: [
      "From ESPN box scores this season: what each team allows to guards, forwards or centers per game. Rank 1 allows the least; rank 30 allows the most.",
      "For an over, a high rank (soft defense) is green and a low rank is red; for an under the colors flip. Combo stats rank the summed parts. NFL has no defense-vs-position table in the feed yet." ] },
    { cat: "Metrics", term: "Double-double and triple-double", body: [
      "Count only points, rebounds and assists. Steals and blocks never count toward them." ] },
    { cat: "Metrics", term: "Fast line move and sharp gap", body: [
      "Fast move (engine/steam.py): Underdog's line moved at least 0.5 in its last step within 6 hours, or at least 1.0 from open.",
      "Sharp gap: Underdog's line minus the median line of FanDuel, DraftKings, BetMGM, Pinnacle and bet365 on the saved odds tape. Soft/stale (engine/edges.py): Underdog differs from the consensus by 0.5 or more, or the consensus moved 0.5 or more while Underdog did not." ] },

    // ---------------------------------------------------------------- screens
    { cat: "Screens", term: "Today's Board", body: [
      "Games for the chosen sport with ESPN logos, records, live scores, and the spread, total and moneyline ESPN lists (— when ESPN has no line, such as games in progress).",
      "Each prop row shows the projection (unproven), guarded and raw hit chance, EV, last-10 hit count, opponent rank and pick score. More / Less chips add the pick to the slip; the chip shows Underdog's multiplier or price.",
      "Tabs: All games, +EV props (model EV above 0 with score 50+), Best picks (score 75+). Auto-build picks the top three scores from different games whose guarded chance beats break-even." ] },
    { cat: "Screens", term: "Player page", body: [
      "Header: line, projection, fair odds, guarded and raw hit chance, break-even, Kelly and EV for the chosen side (More or Less).",
      "Stat chips switch between his props. The hit-rate chart shows each game's value against the line: green cleared the chosen side, red missed, gray pushed; labels show the opponent and date. Windows: L5, L10, L15, Season, H2H (games against tonight's opponent).",
      "Don't bet the average compares his season average, last 10, and averages against bottom-10 and top-10 defenses with the line, plus the median and how often he actually cleared it.",
      "The engine read is the board's own explanation at grading time; the line may have moved since." ] },
    { cat: "Screens", term: "Filters, splits and W/O players", body: [
      "Filters really change which games the chart counts. Quick filters: Home, Away, 3PA 4+, Minutes 33+, Game total 225+ (final combined score) for NBA; Targets 6+, Rush att 15+, Pass att 30+ for NFL when the log has them.",
      "Sliders: minutes played, and the opponent's current rank vs his position for the selected stat (3PM for stats with no direct rank). The bars above each slider show how many games fall in each range.",
      "Suggested filters show the hit count you would get for tonight's venue, usual minutes, bottom-10 defenses, or a missing teammate.",
      "Splits: season, last 10, last 5, home, away, back-to-back, rest, defense tiers and vs tonight's opponent. W/O players lists key teammates who missed some of his games; tap Without to keep only those games." ] },
    { cat: "Screens", term: "Matchup Radar", body: [
      "NBA only. Light blue is his last-10 percentile among players at his position for PTS, REB, AST, 3PM, STL and BLK. Blue dashed is how soft tonight's opponent is at each stat: rank ÷ 30 from the defense-vs-position table." ] },
    { cat: "Screens", term: "Target Zones", body: [
      "Shows an empty state for now. Route and alignment data (wide, slot, inline) and red-zone targets are not in the nflverse feed the app pulls, so no zones are drawn." ] },
    { cat: "Screens", term: "Team Tendencies", body: [
      "NFL. Pass rate and pass/rush attempts per game for the player's team from nflverse weekly stats this season: pass attempts ÷ (pass + rush attempts)." ] },
    { cat: "Screens", term: "Target share", body: [
      "NFL. Each receiver's share of team targets this season, last-5 share and targets per game (nflverse). Overall is filled; Redzone shows an empty state because the feed has no red-zone split." ] },
    { cat: "Screens", term: "Line Movement and Momentum", body: [
      "Momentum lists scored plays (score 60+) with Underdog's open and current line, number of moves, fast flags and the multiplier.",
      "Pick one to see its price history: the line over time (blue) and the More and Less multipliers (green and red) from Underdog snapshots. Fewer than two snapshots shows an empty state.",
      "Moved lines sorts by the size of the move; Sharp-book gaps lists props where a sharp-book consensus line exists." ] },
    { cat: "Screens", term: "Game script and BOTTOM LINE", body: [
      "Built from real data only: ESPN injury reports for both teams, the game model's projected scores and why, and the last-two-season records and head-to-head.",
      "The BOTTOM LINE is the side the game model rates most likely (spread side when a spread is posted, otherwise the winner), with its guarded and raw chance. The game model is unproven. No model means no bottom line." ] },
    { cat: "Screens", term: "Ask: 3 out of 6 checklist", body: [
      "Six checks (the web app's Ask check): Line minimum (hard stop: at least 5 saved games at the stat), AI projection on the pick's side, Market agrees (market chance after the guard at least 50%), Defensive matchup, Injuries and minutes, Game script.",
      "A pick meets the bar only when the line minimum passes and at least 4 of the 6 pass. The team-total read compares the game model's team line with the last 10 actual scores." ] },
    { cat: "Screens", term: "Heat Check", body: [
      "From this season's saved box scores (engine/heater.py). A stat is up or down when the last-5 average differs from the season by at least 8% and by a floor (1.5 points, 0.5 rebounds or assists, 1.5 minutes); it needs 3 recent and 5 season games.",
      "HOT: last 5 is up, or the recent hit rate is at least 60%, and nothing is down. COLD: last 5 is down, or the recent hit rate is at most 40%, and nothing is up. Otherwise neutral." ] },
    { cat: "Screens", term: "Monte Carlo (desktop)", body: [
      "The Monte Carlo screen runs the web app's NBA possession sim (the possession sim) on this computer, in a background worker. The desktop copy is a JavaScript port. Its inputs come from the data feed: each team's rotation, per-possession rates, minute baselines and players listed Out, built by the same the sim's player profiles the web uses.",
      "Type the sim count (default 5,000, 100 to 50,000). The seed is fixed at 7. The JS random stream is not numpy's, so results match the web within sampling error, not draw for draw. The port is checked against the Python on the same inputs (test/1.1.2-montecarlo.js).",
      "It shows guarded (5–85%) and raw win and hit chances, the typical game's full box with simulated minutes, team totals, props from the same simulated games, the chance that every checked prop hits in the same game, and the 1–100 pick score. Double-double and triple-double count only PTS, REB and AST.",
      "With a typed line, the live panel reads the ESPN box and clock about every 20 seconds: Pregame before tip, then the live stat against your line and the sim median, plus a re-sim of the rest of the game. After the final there is no re-sim.",
      "NBA only. The web version's NFL and other-sport sims are not in the desktop app. The sim is unproven against the market." ] },
    { cat: "Screens", term: "Slip Builder", body: [
      "Onyx Odds (default) or Chalkboard. Underdog is only a board data source. Each leg shows guarded and raw hit chance, break-even and EV.",
      "All legs hit multiplies the guarded leg chances, assuming the legs are independent (same-game legs are flagged because they often are not). It shows ≤5% when the product is below 5%.",
      "Neither Onyx Odds nor Chalkboard has a price feed or published payout table here, so break-even, EV and payouts show — unless a leg carries that book's own price. Return per $1 = payout × chance of each hit count from the model, so it is unproven. Onyx Odds publishes no power/flex table, so no payout is shown. Chalkboard has no price feed here: no payout, and break-even/EV show —. Lines are Underdog's board; other apps may post different lines." ] },
    { cat: "Screens", term: "Log to tracker and Tracker", body: [
      "Log to tracker opens the web Grade a Slip with your picks and book filled in. Nothing is written until you tap Grade and then Log in the Prop Tracker, which uses the same tracker as the web app.",
      "The Tracker screen is a read-only snapshot of the latest tracker rows from the data branch, with the win/loss count of graded rows." ] },
    { cat: "Screens", term: "Alerts bell", body: [
      "Lists strong picks (score 85+ with guarded chance above break-even), +EV vs books flags, and fast line moves from the current board. New strong picks can pop up as desktop notifications; turn that off in Settings." ] },
    { cat: "Screens", term: "Where the data comes from", body: [
      "The sportstool-app jobs write a read-only feed (data/desktop/feed.json.gz) to the private data branch each hour. The app reads it with the GitHub token saved under Tracking > Set GitHub token; the token stays in the app and is never shown. Live scores come from ESPN's public scoreboard.",
      "When a piece of data is missing, the app shows an empty state instead of a number." ] },
    // ---------------------------------------------------------------- scouting (NBA)
    { cat: "Scouting (NBA)", term: "Blowout-adjusted average", body: [
      "His current-season average for the prop's stat three ways: all games; ex-blowouts, which leaves out games decided by 15 or more points (either team); and weighted, which counts those games at half.",
      "It needs at least 5 close games and a final margin on 80% or more of his games, otherwise it shows —. It describes his usual game. It is not the model and changes nothing in the hit chance." ] },
    { cat: "Scouting (NBA)", term: "vs opponent history", body: [
      "His real regular-season games against tonight's opponent from every season in the saved logs (about five), newest first, with his stat, minutes and result. The over count uses the line shown. A few games is a small sample; no games shows —." ] },
    { cat: "Scouting (NBA)", term: "Pregame notes", body: [
      "Short factual lines built only from data the app has: his injury status, teammates and opponents listed out or doubtful on ESPN's report, rest days or a back-to-back (with his split when there are 3+ of each), a minutes change of 3+ versus his season average, a spread of 10+, and small samples.",
      "Nothing is guessed. If the data is not there, the note is left out." ] },
    { cat: "Scouting (NBA)", term: "Teammate on/off", body: [
      "His average for the prop's stat in games a teammate played versus games that teammate missed, using only games with his current team. The numbers in brackets are game counts. Teammates out tonight are listed first, then the biggest differences. Needs 3+ games both ways; small samples swing a lot." ] },
    { cat: "Scouting (NBA)", term: "Quick proj", body: [
      "(His season average + what tonight's opponent allows to his position, put on his scale) ÷ 2. Combos add up their parts. A shortcut next to the model's projection, not the model." ] },
    { cat: "Scouting (NBA)", term: "Rewind helper", body: [
      "For Chalkboard's Rewind: type the line and the four cards, and it checks each player's real games in that span that match the Pace, Opp Def. and Minutes hints, then ranks the cards. Estimates only; the tier cutoffs are guesses until calibrated." ] },
  ];

  // Accepts the repo-root glossary.json shape {title, intro, categories:[{id, title, entries:[{id, term, body}]}]},
  // and also a flat list, {entries:[...]}, or a {term: body} map.
  function feedEntries() {
    const g = S.state.feed && S.state.feed.glossary;
    if (!g || typeof g !== "object") return [];
    let list;
    if (Array.isArray(g.categories)) {
      list = [];
      for (const c of g.categories) for (const e of (c && c.entries) || []) list.push(Object.assign({ category: c.title || c.id }, e));
    } else if (Array.isArray(g)) list = g;
    else if (Array.isArray(g.entries)) list = g.entries;
    else list = Object.entries(g).filter(([, v]) => typeof v === "string" || Array.isArray(v)).map(([term, body]) => ({ term, body }));
    return list.map((e) => ({
      cat: e.category || e.section || e.cat || "From the web app",
      term: e.term || e.title || e.name || "",
      // Older feeds' web glossary named config keys (beats_market, engine_ttl_minutes); show them as words.
      body: [].concat(e.body || e.text || e.definition || e.description || []).map((b) => String(b).replace(/\b[a-z0-9]+(?:_[a-z0-9]+)+\b/gi, (k) => S.label(k).toLowerCase())),
      src: "web",
    })).filter((e) => e.term && e.body.length);
  }
  S.glossaryFeedEntries = feedEntries;

  S.glossaryQuery = "";
  S.renderGlossary = function () {
    const fromFeed = feedEntries();
    const seen = new Set(fromFeed.map((e) => e.term.toLowerCase()));
    const all = fromFeed.concat(G.filter((e) => !seen.has(e.term.toLowerCase())));
    const q = S.glossaryQuery.trim().toLowerCase();
    const list = q ? all.filter((e) => `${e.term} ${e.body.join(" ")}`.toLowerCase().includes(q)) : all;
    const cats = [...new Set(list.map((e) => e.cat))];
    const esc = S.esc;
    return `<div class="panel-card glossary"><div class="panel-head"><div class="panel-title">📖 Help &amp; Glossary</div><span class="dim small">${all.length} entries${fromFeed.length ? ` · ${fromFeed.length} from sportstool-app glossary.json` : ""}</span></div>
      ${fromFeed.length && S.state.feed.glossary.intro ? `<p class="dim small">${esc(S.state.feed.glossary.intro)}</p>` : ""}
      <input class="ask-input" id="glossary-input" placeholder="Search: pick score, raw, Kelly, Momentum…" value="${esc(S.glossaryQuery)}" />
      ${list.length ? cats.map((c) => `<div class="fg-label gl-cat">${esc(c)}</div>${list.filter((e) => e.cat === c).map((e) => `<details class="gl-item" ${q ? "open" : ""}><summary>${esc(e.term)}</summary>${e.body.map((p) => `<p>${esc(p)}</p>`).join("")}</details>`).join("")}`).join("")
        : S.emptyState("Nothing matches", "Try another word.")}</div>`;
  };
})();
