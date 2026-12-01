#!/bin/bash
# Re-encodes the raw full-width recordings (2940x1360 px, top 680 pt of the display, 60 fps) into footage/.
# usage: footage.sh <raw-dir>
set -euo pipefail
raw=${1:?raw dir}; out="$(cd "$(dirname "$0")/.." && pwd)/footage"
# name  raw-file  start  duration
rows=(
"glow         glow         0.5  7.0"
"approval     approval     0.3 10.7"
"done         done         0.3  6.0"
"attachments  attachments  0.5  6.0"
"usage        usage        3.5  6.5"
)
for row in "${rows[@]}"; do
  read -r name file ss t <<<"$row"
  /opt/homebrew/bin/ffmpeg -hide_banner -loglevel error -y -ss "$ss" -t "$t" -i "$raw/$file.mp4" -vf fps=30 \
    -c:v libx264 -preset slow -crf 22 -pix_fmt yuv420p -movflags +faststart -an "$out/$name.mp4"
  printf '%-12s %8s bytes\n' "$name" "$(stat -f %z "$out/$name.mp4")"
done
