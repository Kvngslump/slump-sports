"""Final smoke pass: every phone screen, with feed and without, at iPhone, small-phone and desktop widths.

For each screen: no undefined/NaN/None/[object Object]/null text, no horizontal scroll, no page errors,
no console errors, every visible tap target at least 44x44 px, and a screenshot.
Needs the local static server on 8520 and the gitignored fixture app/.local/feed.json.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_phone_app import BASE, DESKTOP, FIXTURE, IPHONE, SHOTS, load_fixture  # noqa: E402

ROUTES = [
    ("board", "#/board"), ("player", "#/player/NBA%7Cjoel%20embiid"), ("slip", "#/slip"), ("lab", "#/lab"),
    ("more", "#/more"), ("settings", "#/settings"), ("picks", "#/picks"), ("games", "#/games"), ("moves", "#/moves"),
    ("tracker", "#/tracker"), ("ask", "#/ask"), ("modelcheck", "#/modelcheck"), ("trends", "#/trends"),
    ("cheats", "#/cheats"), ("calc", "#/calc"), ("throwback", "#/throwback"),
    ("rewind", "#/rewind"), ("glossary", "#/glossary"),
]
BAD = ("undefined", "NaN", "None", "[object Object]", "null")
SMALL = dict(IPHONE, viewport={"width": 360, "height": 740})


def check(page, label, problems, targets=True):
    text = page.inner_text("body")
    for bad in BAD:
        if bad in text:
            problems.append(f"{label}: {bad!r} painted")
    raw = sorted(set(re.findall(r"\w+_\w+", text)))
    if raw:
        problems.append(f"{label}: raw keys on screen {raw[:6]}")
    if not page.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1"):
        problems.append(f"{label}: horizontal scroll")
    if targets:
        small = page.evaluate("""() => [...document.querySelectorAll('button, a[href], input, textarea, select, label.tk-file')].filter(el => {
            const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
            if (cs.visibility === 'hidden' || cs.display === 'none' || el.hidden || el.type === 'hidden' || el.type === 'file') return false;
            if (r.width === 0 || r.height === 0) return false;
            return r.height < 43.5 || r.width < 43.5;
        }).slice(0, 6).map(el => (el.dataset ? Object.keys(el.dataset).join(',') : '') + ':' + (el.innerText || el.placeholder || el.tagName).slice(0, 20) + ':' + Math.round(el.getBoundingClientRect().width) + 'x' + Math.round(el.getBoundingClientRect().height))""")
        if small:
            problems.append(f"{label}: small targets {small}")


def main():
    assert FIXTURE.exists()
    problems, errors = [], []
    shots = SHOTS / "final-smoke"
    shots.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True, args=["--no-sandbox"])
        for ctx_name, opts in (("iphone", IPHONE), ("small", SMALL), ("desktop", DESKTOP)):
            ctx = browser.new_context(**opts)
            page = ctx.new_page()
            page.on("pageerror", lambda e, n=ctx_name: errors.append(f"{n}: {e}"))
            page.on("console", lambda m, n=ctx_name: errors.append(f"{n}: console {m.text}") if m.type == "error" else None)
            page.goto(BASE, wait_until="domcontentloaded")
            page.evaluate("() => localStorage.clear()")
            # with no feed loaded: every screen explains itself instead of breaking
            for name, route in ROUTES:
                page.goto(BASE + route, wait_until="domcontentloaded")
                page.wait_for_timeout(250)
                check(page, f"{ctx_name}/{name}/nofeed", problems, targets=False)
                if ctx_name == "iphone":
                    page.screenshot(path=str(shots / f"nofeed-{name}.png"))
            page.goto(BASE, wait_until="domcontentloaded")
            load_fixture(page)
            page.wait_for_selector(".card")
            for name, route in ROUTES:
                page.evaluate(f"() => {{ location.hash = '{route}'; }}")
                page.wait_for_timeout(450)
                check(page, f"{ctx_name}/{name}", problems)
                if ctx_name in ("iphone", "desktop"):
                    page.screenshot(path=str(shots / f"{ctx_name}-{name}.png"), full_page=(ctx_name == "iphone"))
            ctx.close()
        # installable + offline shell
        ctx = browser.new_context(**IPHONE)
        page = ctx.new_page()
        page.goto(BASE, wait_until="domcontentloaded")
        page.wait_for_function("() => navigator.serviceWorker && navigator.serviceWorker.ready.then(() => true)")
        cached = page.evaluate("() => caches.keys().then(ks => Promise.all(ks.map(k => caches.open(k).then(c => c.keys().then(r => r.map(x => new URL(x.url).pathname)))))).then(a => a.flat())")
        for need in ("/app/js/tools.js", "/app/js/analysis.js", "/app/js/ask.js", "/app/js/tracker.js", "/app/js/gemini-client.js", "/app/js/views.js", "/app/js/lab.js"):
            if need not in cached:
                problems.append(f"offline shell is missing {need}")
        mf = page.evaluate("() => fetch('./manifest.json').then(r => r.json())")
        if not mf.get("icons") or mf.get("display") not in ("standalone", "fullscreen"):
            problems.append(f"manifest not installable: {mf.get('display')}")
        ctx.close()
        browser.close()
    errors = [e for e in errors if "favicon" not in e and "ERR_FAILED" not in e]
    if problems or errors:
        print("\n".join(problems + errors))
        raise SystemExit(1)
    print("test_phone_smoke_all ok")


if __name__ == "__main__":
    main()
