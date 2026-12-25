# Slump Sports phone app

Static PWA for the phone (and desktop-width browsers). Hosted on this public GitHub Pages
site at `/app/`. The board itself lives on the private `sportstool-app` `data` branch and
is fetched at runtime.

## What is in this folder

Only the app shell: HTML, CSS, JS, and links to the existing launcher icons. There is no
board data, no tokens, and no secrets in this repo. Do not add any.

## How it loads the board

In Settings, paste a fine-grained GitHub token that can **read** `Kvngslump/sportstool-app`.
The token is stored only in this device's `localStorage` and is never written to the repo,
the service worker cache, or the logs.

The app then downloads `data/desktop/feed.json.gz` from the `data` branch through the
GitHub API — the same desktop feed the Electron app already uses.

Rewind helper (More → Rewind helper) ranks Chalkboard Rewind cards on the phone.
Pace, Opp Def. and Minutes are 1-tap pills. Rankings update live once the line and a
card are filled. Screenshot auto-fill uses the same Gemini key as Ask (`slump.geminiKey`
in `localStorage`); without a key, manual entry still works.

## Add to the iPhone home screen

Open the `/app/` URL in Safari → Share → Add to Home Screen. The icon launches the app
full screen, with an offline shell if the network is down (the latest saved board stays
in IndexedDB on the phone).
