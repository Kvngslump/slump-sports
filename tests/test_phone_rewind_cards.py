"""Phone Rewind helper: 2 to 10 cards, "How many picks" 1/2/3 (default 2), saved entries kept.

Needs the local static server and the gitignored fixture app/.local/rewind.json.gz.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_phone_app import BASE, IPHONE, clean  # noqa: E402
from test_phone_scouting_rewind import open_more  # noqa: E402

ROUND = [("Brandon Ingram", "2020-2025", "22.8", "Med", "Elite", "High"), ("LaMarcus Aldridge", "2010-2015", "22.3", "Fast", "Med", "High"),
         ("Andre Iguodala", "2005-2010", "17.2", "Fast", "Med", "High"), ("Kevin Martin", "2005-2010", "19.9", "Fast", "Weak", "Med")]
EXTRA = [("Nikola Jokic", "2018-2023", "", "Med", "Med", "High"), ("Brandon Ingram", "2019-2024", "", "Fast", "Med", "Med"),
         ("LaMarcus Aldridge", "2012-2017", "", "Med", "Weak", "High"), ("Kevin Martin", "2006-2010", "", "Slow", "Med", "Med"),
         ("Andre Iguodala", "2006-2011", "", "Med", "Elite", "Med"), ("Nikola Jokic", "2016-2021", "", "Slow", "Weak", "High")]


def tap_pill(page, kind, i, val):
    page.click(f"[data-rw-pill='{kind}'][data-i='{i}'][data-val='{val}']")


def fill(page, i, row):
    n, sp, av, pace, de, mi = row
    page.fill(f"[data-rw=player][data-i='{i}']", n)
    page.fill(f"[data-rw=spanText][data-i='{i}']", sp)
    page.fill(f"[data-rw=avg][data-i='{i}']", av)
    tap_pill(page, "pace", i, pace)
    tap_pill(page, "def", i, de)
    tap_pill(page, "min", i, mi)


def picks_value(page):
    on = page.locator("[data-rw=picks][aria-pressed='true']")
    return on.get_attribute("data-val")


def n_cards(page):
    return page.locator(".rw-pc").count()


def main():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True, args=["--no-sandbox"])
        page = browser.new_context(**IPHONE).new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(BASE)
        page.evaluate("() => { localStorage.clear(); }")
        page.reload()
        page.evaluate("() => { window.__rwFixtureUrl = './.local/rewind.json.gz'; }")
        open_more(page, "Rewind helper")
        page.wait_for_selector(".rw-phone")

        assert n_cards(page) == 4, "starts with 4 cards"
        assert picks_value(page) == "2", "picks default 2"
        assert page.locator("[data-rw-pill=pace]").count() == 12, "3 pace pills on 4 cards"
        for _ in range(6):
            page.click("[data-rw-add]")
        assert n_cards(page) == 10
        assert page.locator("[data-rw-add]").is_disabled(), "cannot go past 10"
        page.click("[data-rw-remove]")
        assert n_cards(page) == 9
        page.click("[data-rw-add]")
        # remove one specific card (the last) with its own x, then re-add
        page.click("[data-rw-del='9']")
        assert n_cards(page) == 9
        page.click("[data-rw-add]")
        assert n_cards(page) == 10

        page.fill("[data-rw=line]", "16.5")
        for i, row in enumerate(ROUND + EXTRA):
            fill(page, i, row)
        page.click("[data-rw=picks][data-val='3']")
        page.wait_for_selector(".rw-results .rw-badge", timeout=20000)
        page.click("[data-rw-go]")
        page.wait_for_selector(".rw-results", timeout=20000)
        badges = page.locator(".rw-results .rw-badge").all_inner_texts()
        assert badges == ["Top 3"] * 3, badges
        heads = page.locator(".rw-results .rw-card").all_inner_texts()
        assert len(heads) == 10, len(heads)
        # the screenshot round's four hit rates are unchanged by the new controls
        text = clean(page)
        for h in ("17/17", "13/14", "19/24", "5/8"):
            assert h in text, h

        # saved on the phone: reload and the 10 cards, the picks and the entries are still there
        page.reload()
        page.evaluate("() => { window.__rwFixtureUrl = './.local/rewind.json.gz'; }")
        page.goto(BASE + "#/rewind")
        page.wait_for_selector(".rw-phone")
        assert n_cards(page) == 10
        assert picks_value(page) == "3"
        assert page.locator("[data-rw=player][data-i='0']").input_value() == "Brandon Ingram"

        # back down to 2 cards
        for _ in range(8):
            page.click("[data-rw-remove]")
        assert n_cards(page) == 2
        assert page.locator("[data-rw-remove]").is_disabled(), "cannot go below 2"

        # old saved entries (4 cards, no picks) still load
        page.evaluate("() => localStorage.setItem('slump.rewind', JSON.stringify({line: '16.5', cards: [1,2,3,4].map(() => ({player: 'Kevin Martin', spanText: '2005-2010', avg: '', pace: '', def: '', min: ''}))}))")
        page.reload()
        page.evaluate("() => { window.__rwFixtureUrl = './.local/rewind.json.gz'; }")
        page.goto(BASE + "#/rewind")
        page.wait_for_selector(".rw-phone")
        assert n_cards(page) == 4 and picks_value(page) == "2"

        # shorthand span + live ranking without a Rank tap, then New round keeps count and picks
        page.fill("[data-rw=line]", "16.5")
        page.fill("[data-rw=player][data-i='0']", "Durant")
        page.fill("[data-rw=spanText][data-i='0']", "10-15")
        page.locator("[data-rw=spanText][data-i='0']").blur()
        page.fill("[data-rw=player][data-i='1']", "Aldridge")
        page.fill("[data-rw=spanText][data-i='1']", "10-15")
        page.wait_for_selector(".rw-sticky .rw-badge", timeout=20000)
        assert page.locator("[data-rw=spanText][data-i='0']").input_value() == "2010-2015"
        page.click("[data-rw=picks][data-val='3']")
        page.click("[data-rw-add]")
        assert n_cards(page) == 5
        page.click("[data-rw-new]")
        assert n_cards(page) == 5
        assert picks_value(page) == "3"
        assert page.locator("[data-rw=line]").input_value() == ""
        assert page.locator("[data-rw=player][data-i='0']").input_value() == ""

        wide = page.evaluate("() => document.documentElement.scrollWidth")
        assert wide <= 390, f"horizontal scroll: {wide}"
        assert not errors, errors
        browser.close()
    print("test_phone_rewind_cards ok")


if __name__ == "__main__":
    main()
