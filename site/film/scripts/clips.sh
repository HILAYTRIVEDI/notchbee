#!/bin/bash
# Cuts the site's cropped clips from the full-width raw recordings.
# usage: clips.sh <raw-dir> <out-dir>
# Raw recordings are 2940x1360 px (the top 680 pt of a 1470x956 pt display at 2x), 60 fps.
# Notch centre is x = 735 pt; the 179x32 pt notch's left edge is x = 645.5 pt.
set -euo pipefail
raw=${1:?raw dir}; out=${2:?out dir}
ff=/opt/homebrew/bin/ffmpeg
# name  raw-file  start  duration  poster-time  left(pt) width(pt) height(pt)
clips=(
"glow         glow         1.0  6.2  3.4  435 600 130"
"attention    attention    0.3  6.3  0.9  425 620 150"
"approval     approval     3.2  7.0  9.3  425 620 600"
"question     question     0.5  6.5  4.0  425 620 680"
"done         done         0.4  6.3  1.2  435 600 140"
"sessions     sessions     0.4  7.6  5.0  425 620 560"
"thread       thread       0.4  7.6  4.0  425 620 680"
"new-session  newsession   3.0  6.8  7.5  425 620 330"
"workspace    workspace    3.5  7.4 10.2  425 620 680"
"hover        hover        1.8  6.5  5.0  435 600 260"
"attachments  attachments  0.4  7.0  4.0  425 620 680"
"usage        usage        1.5  8.5  7.2  425 620 380"
)
for row in "${clips[@]}"; do
  read -r name file ss t pt l w h <<<"$row"
  crop="crop=$((w*2)):$((h*2)):$((l*2)):0"
  $ff -hide_banner -loglevel error -y -ss "$ss" -t "$t" -i "$raw/$file.mp4" -vf "$crop" \
    -c:v libx264 -preset slow -crf 23 -pix_fmt yuv420p -movflags +faststart -an "$out/$name.mp4"
  $ff -hide_banner -loglevel error -y -ss "$pt" -i "$raw/$file.mp4" -vf "$crop" -frames:v 1 -q:v 3 "$out/$name.jpg"
  printf '%-12s %8s bytes  region left=%s width=%s height=%s\n' "$name" "$(stat -f %z "$out/$name.mp4")" "$l" "$w" "$h"
done
