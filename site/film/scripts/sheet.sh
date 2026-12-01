#!/bin/bash
# sheet.sh out.png frame... : a contact sheet of out/f-<frame>.png, four across
cd "$(dirname "$0")/.."
o=$1; shift
args=(); fl=""; i=0; row=""; rows=0; rl=""
for f in "$@"; do
  args+=(-i "out/f-$f.png"); fl+="[${i}:v]scale=640:-1[v${i}];"; row+="[v${i}]"; i=$((i+1))
  if (( i % 4 == 0 )); then rows=$((rows+1)); fl+="${row}hstack=4[r${rows}];"; rl+="[r${rows}]"; row=""; fi
done
/opt/homebrew/bin/ffmpeg -hide_banner -loglevel error -y "${args[@]}" -filter_complex "${fl}${rl}vstack=${rows}" -frames:v 1 "$o"
