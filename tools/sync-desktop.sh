#!/usr/bin/env bash
# Copy the desktop renderer modules the phone runs unchanged (filters, alt-line slider, board table, line picker).
# Usage: tools/sync-desktop.sh /path/to/slump-desktop
set -euo pipefail
SRC="${1:?path to slump-desktop}"
REV="$(git -C "$SRC" rev-parse --short HEAD)"
for f in core shrink research scouting boardtable alts rewind-core rewind glossary boxgrade liveslips-core ledger-sync-core; do
  { echo "/* Vendored unchanged from slump-desktop app/js/$f.js @ $REV by tools/sync-desktop.sh. Edit the desktop copy, then re-sync. */"
    cat "$SRC/app/js/$f.js"; } > "app/js/desktop/$f.js"
done
echo "synced desktop @ $REV"
