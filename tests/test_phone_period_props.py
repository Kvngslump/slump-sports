"""Phone quarter / half props (1.8.6): own chip row, unproven tag, never mixed into Popular or other markets.
Needs the local static server on 8520. The feed is built in the test (no real data)."""
from __future__ import annotations

import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_phone_app import BASE, IPHONE, clean  # noqa: E402


def prop(player, stat, line, score):
    s = lambda side, prob: {"prob": prob, "score": score, "price": None}
    return {"sport": "NBA", "pk": player.lower().replace(" ", "-"), "player": player, "team": "BOS", "opp": "NYK", "game": "NYK @ BOS", "stat": stat, "line": line,
            "sides": {"over": s("over", 0.55), "under": s("under", 0.45)}, "start": "2026-12-11T00:00:00Z"}


FEED = {"sports": ["NBA"], "games": [], "players": {}, "injuries": {}, "props": [
    prop("Jayson Tatum", "PTS", 27.5, 70), prop("Jayson Tatum", "PTS_1Q", 7.5, 99), prop("Jayson Tatum", "PRA_1H", 22.5, 95),
    prop("Jaylen Brown", "REB", 5.5, 60), prop("Jaylen Brown", "REB_1Q", 1.5, 99)]}


def main():
    with sync_playwright() as p:
        b = p.chromium.launch()
        page = b.new_context(**IPHONE).new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(BASE)
        page.wait_for_function("() => window.SlumpApp && window.SlumpApp.loadFeedObject")
        page.evaluate("(f) => window.SlumpApp.loadFeedObject(f)", FEED)
        page.goto(BASE + "#/board")
        page.wait_for_selector(".card")
        text = page.inner_text("body")
        assert "1Q" not in page.inner_text(".grid") and "1H" not in page.inner_text(".grid"), page.inner_text(".grid")
        assert "1Q" in text and "1H" in text and "Qtr/half (unproven)" in text, text
        assert page.evaluate("() => Lib.statShort('PRA_1H')") == "1H PRA" or "1H" in page.evaluate("() => Lib.statShort('PRA_1H')")
        assert page.evaluate("() => Lib.isPaused({stat: 'PTS_1Q'})") is False
        assert page.evaluate("() => Lib.isPaused({stat: 'FIRST_HALF_TOTAL'})") is True
        page.locator("[data-set-market='PERIOD:1Q']").first.tap()
        page.wait_for_timeout(300)
        grid = page.inner_text(".grid")
        assert page.locator(".card-stat + small").count() == 2 and "27.5" not in grid and "7.5" in grid and "1.5" in grid, grid
        page.locator("[data-set-market='REB']").first.tap()
        page.wait_for_timeout(300)
        assert page.locator(".card-stat + small").count() == 0
        clean(page)
        assert not errors, errors
        b.close()
    print("test_phone_period_props ok")


if __name__ == "__main__":
    main()
