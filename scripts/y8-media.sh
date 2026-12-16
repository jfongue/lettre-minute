#!/bin/sh
# Y8's media at the exact sizes its Developer Portal asks (y8/submission.md),
# into y8/assets/: the promos from y8/assets/cover.html, the screenshots cut
# from the CrazyGames captures (crazygames/assets/, npm run crazygames:shots),
# and the gameplay video: Y8 wants one continuous clip, no trailer, so a real
# run filmed at 16:9 (crazygames/video/capture.mjs --landscape, against
# crazygames:harness), cut to the run itself.
#
#   sh scripts/y8-media.sh
#
# Headless Chrome runs without its sandbox and GPU: an agent's own sandbox
# refuses them (CLAUDE.md, « Pièges connus »).
set -eu
OUT=y8/assets
SRC=crazygames/assets
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
PROFILE="$(pwd)/.cache/y8-media-chrome"
mkdir -p "$PROFILE"

# Chrome's screenshot leaves the bottom of a tall window unpainted: the page is
# shot in a window 200 px taller, then cut to its exact size.
promo() { # format width height file
  "$CHROME" --headless=new --no-sandbox --disable-gpu --disable-crash-reporter --hide-scrollbars \
    --user-data-dir="$PROFILE" --force-device-scale-factor=1 --window-size="$2,$(($3 + 200))" \
    --virtual-time-budget=1500 --screenshot="$PROFILE/promo.png" "file://$(pwd)/$OUT/cover.html?format=$1" 2>/dev/null
  ffmpeg -loglevel error -y -i "$PROFILE/promo.png" -vf "crop=$2:$3:0:0" "$OUT/$4"
}
promo landscape 1920 1080 promo-landscape-1920x1080.png
promo tall 1080 1920 promo-portrait-1080x1920.png
promo card 760 570 promo-card-760x570.png

# Y8 takes active gameplay only (its answer of 16 December 2026 returned the
# home, the announcement, the summary and a video that opened on the
# countdown): everything below comes from inside the run. Screenshot 1 is the
# portal capture Y8 approved; the others are stills of the filmed run, at
# seconds read off the cut clip — a new capture means reading them again.
shots() { # source n
  ffmpeg -loglevel error -y -i "$1" -vf "scale=1280:720:flags=lanczos" "$OUT/widescreen-$2-1280x720.png"
  ffmpeg -loglevel error -y -i "$1" -vf "crop=1440:1080:240:0,scale=760:570:flags=lanczos" "$OUT/screenshot-$2-760x570.png"
}
shots "$SRC/shot-3-run.png" 1

# The clip to film first: node crazygames/video/capture.mjs <harness> --landscape --words=9
CLIP=crazygames/video/capture-landscape/gameplay.mp4
START="${START:-14.2}" # the clock is running, the countdown gone
END="${END:-48.6}"     # before the recap
ffmpeg -loglevel error -y -ss "$START" -to "$END" -i "$CLIP" -c:v libx264 -crf 18 -pix_fmt yuv420p -an -movflags +faststart "$OUT/gameplay-1920x1080.mp4"
n=2
for at in ${STILLS:-9.4 22.3 33.0}; do
  ffmpeg -loglevel error -y -ss "$at" -i "$OUT/gameplay-1920x1080.mp4" -frames:v 1 "$PROFILE/still.png"
  shots "$PROFILE/still.png" "$n"
  n=$((n + 1))
done
for file in "$OUT"/*.png; do printf '%s %s\n' "$(sips -g pixelWidth -g pixelHeight "$file" | awk '/pixel/ {printf "%s ", $2}')" "$file"; done
