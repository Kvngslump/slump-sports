"""No raw keys on screen: fail if any visible text matches \\w+_\\w+ on any phone screen or state.

Walks every screen, both sports, a player page for every snake_case stat on the board, Ask for each,
Prop Lab tabs, open game cards, cheat-sheet tabs and the Tracker with the sheet history imported.
"""
import json
import re
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from playwright.sync_api import sync_playwright
from test_phone_app import BASE, IPHONE, load_fixture
RX = re.compile(r"\w+_\w+")
found = {}
def grab(page, where):
    for m in set(RX.findall(page.inner_text("body"))):
        found.setdefault(m, set()).add(where)
with sync_playwright() as pw:
    b = pw.chromium.launch(channel="chrome", headless=True, args=["--no-sandbox"])
    p = b.new_context(**IPHONE).new_page()
    p.goto(BASE); p.evaluate("()=>localStorage.clear()"); p.reload(); load_fixture(p)
    feed = json.load(open(Path(__file__).resolve().parents[1] / 'app' / '.local' / 'feed.json'))
    for sport in ["NBA", "NFL"]:
        p.evaluate(f"()=>{{SlumpApp.state.sport='{sport}';SlumpApp.state.market='Popular';location.hash='#/board';SlumpApp.render()}}"); p.wait_for_timeout(300); grab(p, f"board {sport}")
        p.locator(".filters-row [data-tbl-open]").first.click(); p.wait_for_timeout(300); grab(p, f"table settings {sport}")
        p.locator("[data-tbl-close]").first.click(); p.wait_for_timeout(200); grab(p, f"table {sport}")
        p.locator("[data-board-view='cards']").first.click(); p.wait_for_timeout(200)
    # player pages for each underscore stat
    seen = set()
    for pr in feed['props']:
        if pr['sport'] in ('NBA','NFL') and ('_' in pr['stat']) and pr['stat'] not in seen and pr.get('pk'):
            seen.add(pr['stat'])
            p.evaluate(f"()=>location.hash='#/player/'+encodeURIComponent('{pr['sport']}|{pr['pk']}')"); p.wait_for_timeout(300); grab(p, f"player {pr['stat']}")
            btn = p.locator("[data-toggle-leg]").first
            if btn.count(): btn.click(); p.wait_for_timeout(100)
            ab = p.locator("[data-ask-prop]").first
            if ab.count(): ab.click(); p.wait_for_timeout(300); grab(p, f"ask {pr['stat']}")
    for r in ["slip","lab","more","settings","picks","games","moves","tracker","ask","modelcheck","trends","cheats","calc","throwback"]:
        p.evaluate(f"()=>location.hash='#/{r}'"); p.wait_for_timeout(350); grab(p, r)
    for sel in ["[data-lab-tab=research]", "[data-rs-sheet='1']", "[data-lab-tab=graph]", "[data-lab-tab=shots]","[data-lab-tab=mates]","[data-lab-tab=similar]"]:
        p.evaluate("()=>{location.hash='#/lab'; Bridge.ui.rsSheet=false; SlumpApp.render()}"); p.wait_for_timeout(300)
        if sel.startswith("[data-rs-sheet") and p.locator("[data-lab-tab=research]").count(): p.locator("[data-lab-tab=research]").first.click(); p.wait_for_timeout(300)
        if p.locator(sel).count(): p.locator(sel).first.click(); p.wait_for_timeout(300); grab(p, "lab "+sel)
    for sp in ["NBA","NFL"]:
        p.evaluate("()=>location.hash='#/games'"); p.wait_for_timeout(300)
        if p.locator(f"[data-gl-sport={sp}]").count(): p.locator(f"[data-gl-sport={sp}]").click(); p.wait_for_timeout(200)
        for i in range(min(3, p.locator("[data-gl-open]").count())):
            p.locator("[data-gl-open]").nth(i).click(); p.wait_for_timeout(150)
        grab(p, f"games open {sp}")
        for scr, attr in [("picks","data-tp-sport"),("moves","data-lm-sport"),("trends","data-tl-sport"),("cheats","data-tl-sport")]:
            p.evaluate(f"()=>location.hash='#/{scr}'"); p.wait_for_timeout(300)
            if p.locator(f"[{attr}={sp}]").count(): p.locator(f"[{attr}={sp}]").first.click(); p.wait_for_timeout(300)
            grab(p, f"{scr} {sp}")
            if scr == "cheats":
                for tab in ["dvp","soft","gaps"]:
                    p.locator(f"[data-cs-tab={tab}]").click(); p.wait_for_timeout(250); grab(p, f"cheats {tab} {sp}")
                p.locator("[data-cs-tab=streaks]").click()
    p.evaluate("()=>location.hash='#/tracker'"); p.wait_for_timeout(300)
    if p.locator("[data-tk-import]").count(): p.locator("[data-tk-import]").click(); p.wait_for_timeout(300)
    for i in range(min(5, p.locator("[data-tk-open]").count())): p.locator("[data-tk-open]").nth(i).click(); p.wait_for_timeout(100)
    grab(p, "tracker open")
    b.close()
if found:
    raise SystemExit("raw keys on screen: " + "; ".join(f"{k} ({', '.join(sorted(v)[:3])})" for k, v in sorted(found.items())))
print("test_phone_no_raw_keys ok")
