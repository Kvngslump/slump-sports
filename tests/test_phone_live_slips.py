"""Phone Live slips: menu entry, empty state, live legs with progress/cleared/lost, slip status, read-only ledger,
polling stops when leaving the screen. ESPN is mocked. Needs the local static server on 8520."""
from __future__ import annotations

import json
import sys
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_phone_app import BASE, IPHONE, clean  # noqa: E402

TODAY = datetime.now(ZoneInfo("America/New_York")).strftime("%Y-%m-%d")


def leg(player, team, line, side="over"):
    return {"sport": "NBA", "pk": player.lower(), "player": player, "team": team, "opp": None, "stat": "PTS", "line": line,
            "side": side, "date": TODAY, "actual": None, "result": "pending"}


SLIPS = [{"id": "CB-x", "date": TODAY, "app": "Chalkboard", "type": "power", "stake": 5, "mult": 5, "legs": [
    leg("Davion Mitchell", "MIA", 19.5), leg("Tyrese Haliburton", "IND", 6.5, "under"), leg("Bennedict Mathurin", "IND", 25.5)]}]

SB = {"events": [{"id": "1", "date": TODAY + "T00:00Z", "competitions": [{"competitors": [
    {"homeAway": "home", "team": {"abbreviation": "IND"}}, {"homeAway": "away", "team": {"abbreviation": "MIA"}}],
    "status": {"type": {"state": "in", "shortDetail": "5:12 - 2nd"}}}]}, {"id": "2", "competitions": [{"competitors": [
    {"homeAway": "home", "team": {"abbreviation": "BOS"}}, {"homeAway": "away", "team": {"abbreviation": "NY"}}],
    "status": {"type": {"state": "in", "shortDetail": "Q1"}}}]}]}


def ath(i, name, pts):
    return {"athlete": {"id": i, "displayName": name, "position": {"abbreviation": "G"}}, "stats": [str(pts)]}


SUM = {"boxscore": {"players": [
    {"team": {"abbreviation": "MIA"}, "statistics": [{"keys": ["points"], "athletes": [ath("1", "Davion Mitchell", 21)]}]},
    {"team": {"abbreviation": "IND"}, "statistics": [{"keys": ["points"], "athletes": [ath("2", "Tyrese Haliburton", 9), ath("3", "Bennedict Mathurin", 8)]}]},
]}}


def main():
    calls = []
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(**IPHONE)
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))

        def route(r):
            calls.append(r.request.url)
            body = SB if "scoreboard" in r.request.url else SUM
            r.fulfill(status=200, content_type="application/json", headers={"access-control-allow-origin": "*"}, body=json.dumps(body))
        page.route("**/site.api.espn.com/**", route)
        page.goto(BASE)
        page.evaluate("() => localStorage.removeItem('slump.ledger')")
        page.goto(BASE + "#/more")
        page.reload()
        page.wait_for_selector(".menu-item")
        item = page.locator(".menu-item").filter(has_text="Live slips")
        assert item.count() == 1, "Live slips missing from More"
        item.first.tap()
        page.wait_for_selector(".ls-empty")
        assert "Nothing live right now" in page.inner_text(".ls-empty")
        assert not calls, "no fetch when nothing is live"
        clean(page)

        raw = json.dumps(SLIPS)
        page.evaluate("(r) => localStorage.setItem('slump.ledger', r)", raw)
        page.tap("[data-ls-refresh]")
        page.wait_for_selector(".ls-leg.ls-cleared")
        text = page.inner_text(".ls-wrap")
        assert page.locator(".ls-leg.ls-cleared").count() == 1, text
        assert page.locator(".ls-leg.ls-lost").count() == 1, text
        assert "5:12 - 2nd" in text and "Busted" in text, text
        assert page.locator(".ls-bar").count() == 3
        assert any("summary?event=1" in c for c in calls) and not any("summary?event=2" in c for c in calls), calls
        assert page.evaluate("() => localStorage.getItem('slump.ledger')") == raw, "ledger must not change"
        assert page.evaluate("() => LiveSlips._poller.running()"), "polling while open"
        clean(page)
        page.goto(BASE + "#/more")
        page.wait_for_timeout(200)
        assert not page.evaluate("() => LiveSlips._poller.running()"), "polling stops when the tab is closed"
        assert not errors, errors
        b.close()
    print("test_phone_live_slips ok")


if __name__ == "__main__":
    main()
