#!/usr/bin/env bash
# The picture chat apps show under a shared link, in every language:
# public/invite/card-<lang>.png, and public/invite-card.png, the French one,
# at the address the links already shared read.
set -euo pipefail
cd "$(dirname "$0")/.."
chrome="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
for lang in fr en de es it nl pt; do
  profile="$(mktemp -d)"
  "$chrome" --headless=new --user-data-dir="$profile" --no-first-run --hide-scrollbars --window-size=1200,630 \
    --allow-file-access-from-files --screenshot="$PWD/public/invite/card-$lang.png" \
    "file://$PWD/assets/source/invite-card.html#$lang" 2>/dev/null
  rm -rf "$profile"
done
cp public/invite/card-fr.png public/invite-card.png
