"""Phone PWA: bankroll, bet-log payout, Ask answers, Grok copy, promo EV, flags, NFL matchup.

Needs the static server on 8520 (python3 -m http.server 8520 from the repo root).
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_phone_app import BASE, IPHONE, clean, tap_center  # noqa: E402

FEED = {
    "board_date": "2026-12-12",
    "props": [
        {
            "id": "p1", "sport": "NBA", "pk": "tatum", "player": "Jayson Tatum", "team": "BOS", "opp": "NYK",
            "game": "NYK @ BOS", "stat": "PTS", "stat_name": "Points", "line": 27.5, "line_source": "Underdog",
            "mean": 29.1, "sides": {
                "over": {"prob": 0.92, "score": 88, "grade": "A"},
                "under": {"prob": 0.2, "score": 40, "grade": "C"},
            },
            "move": {"open": 26.5, "now": 27.5, "moves": 2, "fast": True},
            "alts": [{"book": "Onyx Odds", "line": 26.5}, {"book": "Chalkboard", "line": 28.5}],
        },
        {
            "id": "p2", "sport": "NFL", "pk": "lamb", "player": "CeeDee Lamb", "team": "DAL", "opp": "PHI",
            "game": "PHI @ DAL", "stat": "REC_YDS", "stat_name": "Receiving Yds", "line": 78.5,
            "line_source": "Underdog", "sides": {
                "over": {"prob": 0.6, "score": 70, "grade": "B"},
                "under": {"prob": 0.4, "score": 50, "grade": "C"},
            },
        },
    ],
    "games": [
        {
            "id": "NBA|NYK @ BOS", "sport": "NBA", "game": "NYK @ BOS", "away": "NYK", "home": "BOS",
            "start": "2026-12-12T00:00:00Z", "espn": {"state": "pre"}, "model_ok": True,
            "odds": {"spread_home": -3.5, "total": 220.5, "ml_home": -150, "ml_away": 130},
            "script": {"bottom": {"label": "BOS -3.5", "prob": 0.58}, "probs": {"home_cover": 0.58, "over": 0.51, "home_win": 0.6}},
        },
        {
            "id": "NFL|PHI @ DAL", "sport": "NFL", "game": "PHI @ DAL", "away": "PHI", "home": "DAL",
            "start": "2026-12-12T18:00:00Z", "espn": {"state": "pre"}, "model_ok": True,
            "odds": {"spread_home": -2.5, "total": 47.5, "ml_home": -130, "ml_away": 110},
            "script": {"bottom": {"label": "DAL -2.5", "prob": 0.55}, "probs": {}},
        },
    ],
    "players": {"NFL|lamb": {"name": "CeeDee Lamb", "pos": "WR", "team": "DAL", "log": [
        {"d": "2026-12-07", "opp": "NYG", "home": True, "min": 55, "s": {"REC_YDS": 90, "RECEPTIONS": 7}}
    ]}},
    "nfl": {
        "asof": "2026-12-10", "source": "nflverse", "redzone": None, "alignment": None,
        "note": "Red-zone targets are not in the nflverse feed.",
        "teams": {"DAL": {"pass_att_pg": 34.2, "rush_att_pg": 26.1, "pass_rate": 0.567, "targets": [
            {"name": "CeeDee Lamb", "pos": "WR", "targets": 9.1, "tgt_share": 0.28, "l5_tgt_share": 0.31, "wopr": 0.62, "adot": 10.4}
        ]}},
    },
    "dvp_nfl": {"table": {"WR": {"PHI": {"REC_YDS": 62.1, "REC_YDS rk": 4}}}},
    "pre_tip": [{"sport": "NBA", "player": "Jayson Tatum", "stat": "PTS", "side": "over", "line": 27.5, "open": 26.5, "now": 27.5, "flags": ["fast", "steep"]}],
    "book_gaps": [{"sport": "NBA", "player": "Jayson Tatum", "stat": "PTS", "onyx": 26.5, "chalkboard": 28.5, "gap": -2}],
}


def main():
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True, args=["--no-sandbox"])
        ctx = browser.new_context(**IPHONE)
        ctx.grant_permissions(["clipboard-read", "clipboard-write"])
        page = ctx.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(BASE, wait_until="domcontentloaded")
        page.evaluate("() => { localStorage.clear(); }")
        page.reload(wait_until="domcontentloaded")
        page.wait_for_function("() => window.SlumpApp && window.PhoneUp")
        page.evaluate("(f) => window.SlumpApp.loadFeedObject(f)", FEED)
        page.wait_for_selector(".card")

        text = clean(page)
        folded = text.lower()
        assert "pre-tip" in folded and "fast" in folded, text
        assert "onyx" in folded and "chalkboard" in folded and "-2" in text, text
        sw = page.evaluate("() => fetch('./sw.js').then(r => r.text())")
        assert "slump-app-shell-v21" in sw and "phone-upgrades.js" in sw

        # NFL matchup parity on the player page
        page.evaluate("() => window.SlumpApp.go('player', 'NFL|lamb')")
        page.wait_for_selector(".nfl-match")
        text = clean(page)
        assert "Matchup · NFL" in text and "56.7%" in text and "28.0%" in text, text
        assert "Red-zone targets: data unavailable" in text and "#4" in text, text
        assert "Receiving Yds" in text or "Rec Yds" in text
        tap_center(page, page.locator("[data-grok-copy=prop]").first)
        page.wait_for_function("() => document.getElementById('toast').textContent.includes('Copied for Grok Bot')")
        copied = page.evaluate("() => window.PhoneUp.lastCopied")
        assert "CeeDee Lamb" in copied and "unproven" in copied and "github_pat" not in copied

        # Bankroll defaults and ledger P/L
        page.evaluate("() => window.SlumpApp.go('more')")
        page.wait_for_selector(".menu-item")
        tap_center(page, page.locator(".menu-item", has_text="Bankroll"))
        page.wait_for_selector("[data-bank-field=bankroll]")
        text = clean(page)
        assert "$75.00" in text and "Remaining stop" in text, text
        assert page.locator("[data-bank-field=bankroll]").input_value() == "75"
        assert page.locator("[data-bank-field=unitPct]").input_value() == "2"
        assert page.locator("[data-bank-field=maxPct]").input_value() == "5"
        assert page.locator("[data-bank-field=stopPct]").input_value() == "10"
        page.evaluate("""() => {
          const day = Lib.etDateKey(new Date());
          Tracker.store([{ id: "T1", date: day, app: "Onyx Odds", type: "single", stake: 2, mult: null, payout: 0,
            legs: [{ sport: "NBA", pk: "", player: "A", stat: "PTS", line: 10, side: "over", result: "miss", date: day }],
            created: new Date().toISOString() }]);
          window.SlumpApp.render();
        }""")
        page.wait_for_selector("text=$73.00")
        text = clean(page)
        assert "-$2.00" in text and "$5.50" in text, text
        assert page.evaluate("() => window.PhoneUp.storedSettings()") is None

        # Bet log: odds auto-calc, manual override still wins
        page.evaluate("() => window.SlumpApp.go('tracker')")
        page.wait_for_selector("#tk-log-stake")
        page.fill("#tk-log-stake", "10")
        page.fill("#tk-log-odds", "-110")
        page.wait_for_function("() => document.getElementById('tk-log-preview').textContent.includes('$19.09')")
        page.fill("#tk-log-pay", "20")
        page.wait_for_function("() => document.getElementById('tk-log-preview').textContent.includes('$20.00')")
        page.fill("#tk-log-desc", "Tatum over 27.5 points")
        tap_center(page, page.locator("[data-tk-log]"))
        saved = page.evaluate("() => JSON.parse(localStorage.getItem('slump.ledger')).find(s => s.source === 'phone log')")
        assert saved["stake"] == 10 and saved["mult"] == 2 and saved["payout"] is None, saved
        assert "Tatum over" in saved["legs"][0]["player"]
        text = clean(page)
        assert "Potential payout $20.00" in text, text

        # Slip promo EV + Onyx straight odds + bankroll check + copy
        page.evaluate("""() => {
          const s = window.SlumpApp.state;
          s.slip = [{ propId: 'p1', side: 'over' }];
          s.book = 'Chalkboard';
          s.stake = 10;
          s.slipPayout = '';
          s.promo = 'off';
          window.SlumpApp.render();
        }""")
        page.evaluate("() => { location.hash = '#/slip'; }")
        page.wait_for_selector(".ev-help")
        tap_center(page, page.locator("[data-set-promo=cb5]"))
        text = clean(page)
        assert "20.0%" in text and "85.0%" in text and "guarded 5–85%" in text and "unproven" in text, text
        assert "over the 5% max" in text and "remaining stop-loss" in text, text
        page.evaluate("""() => { const s = window.SlumpApp.state; s.book = 'Onyx Odds'; s.promo = 'off'; s.slipPayout = '-110'; s.stake = 1; window.SlumpApp.render(); }""")
        page.wait_for_selector("text=52.4%")
        text = clean(page)
        assert "straight bet" in text.lower() and "52.4%" in text, text
        tap_center(page, page.locator("[data-grok-copy=slip]"))
        page.wait_for_function("() => document.getElementById('toast').textContent.includes('Copied for Grok Bot')")
        slip_copy = page.evaluate("() => window.PhoneUp.lastCopied")
        assert "Tatum" in slip_copy and "unproven" in slip_copy

        # Ask answers a typed question from the board, and Gemini gets that summary
        posts = []

        def gemini(route, request):
            if request.method == "POST":
                posts.append(request.post_data or "")
            if "gemini-4-hydrogen" in request.url and request.method == "POST":
                route.fulfill(status=404, content_type="application/json", body='{"error":{"status":"NOT_FOUND","message":"model not found"}}')
                return
            body = {"candidates": [{"content": {"parts": [{"text": "App numbers vs book odds:\\n- From the board summary, unproven.\\nBottom line:\\nModels are unproven. Analysis only, nothing is placed."}]}}]}
            route.fulfill(status=200, content_type="application/json", body=json.dumps(body))

        page.route("https://generativelanguage.googleapis.com/**", gemini)
        page.evaluate("() => window.SlumpApp.go('ask')")
        page.wait_for_selector("#ask-q")
        page.fill("#ask-q", "what stands out tonight")
        tap_center(page, page.locator("[data-ask-run]"))
        page.wait_for_selector(".ask-card")
        text = clean(page)
        assert "Tonight's board" in text and "Tatum" in text and "unproven" in text, text
        page.evaluate("() => localStorage.setItem('slump.geminiKey', 'AIzaSyFAKEKEYFORTESTS0123456789wxyz')")
        page.fill("#ask-q", "what stands out tonight")
        tap_center(page, page.locator("[data-ask-run]"))
        page.wait_for_selector(".ai-text", timeout=15000)
        assert any("board_summary" in p for p in posts), posts
        assert "AIzaSyFAKEKEYFORTESTS0123456789wxyz" not in page.content()
        tap_center(page, page.locator("[data-grok-copy=ask]"))
        page.wait_for_function("() => document.getElementById('toast').textContent.includes('Copied for Grok Bot')")

        # Game copy
        page.evaluate("() => window.SlumpApp.go('games')")
        page.wait_for_selector(".game-head")
        tap_center(page, page.locator(".game-head").first)
        page.wait_for_selector("[data-grok-copy=game]")
        tap_center(page, page.locator("[data-grok-copy=game]"))
        page.wait_for_function("() => window.PhoneUp.lastCopied.includes('NYK')")
        assert not errors, errors
        browser.close()
    print("test_phone_upgrades ui ok")


if __name__ == "__main__":
    main()
