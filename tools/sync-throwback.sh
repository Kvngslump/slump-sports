#!/usr/bin/env bash
# Throwback is written once here (app/js/shared/throwback.js + app/css/throwback.css) and copied unchanged to
# the desktop app and the Streamlit site. Edit it here, then re-sync.
# Usage: tools/sync-throwback.sh /path/to/slump-desktop /path/to/sportstool-app   (desktop: app/js/throwback.js + app/throwback.css; Streamlit: web/throwback/)
set -euo pipefail
DESK="${1:?path to slump-desktop}"; ST="${2:?path to sportstool-app}"
REV="$(git rev-parse --short HEAD)"
put() { # src dst
  { echo "/* Shared Throwback game. Vendored unchanged from slump-sports app by tools/sync-throwback.sh @ $REV. Edit it there, then re-sync. */"
    cat "$1"; } > "$2"
}
mkdir -p "$DESK/app/js"
put app/js/shared/throwback.js "$DESK/app/js/throwback.js"
put app/css/throwback.css "$DESK/app/throwback.css"
mkdir -p "$ST/web/throwback"
put app/js/shared/throwback.js "$ST/web/throwback/throwback.js"
put app/css/throwback.css "$ST/web/throwback/throwback.css"
echo "synced throwback @ $REV"
