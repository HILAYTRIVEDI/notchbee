#!/bin/bash
# Builds footage/desktop.png and footage/feather.png.
#  - desktop.png: a clean frame of the recorded wallpaper (top 600 pt), carried on down to the bottom of the display.
#    The extension is a blurred stretch of the wallpaper's bottom edge taken from the recording itself, so the colours match.
#  - feather.png: the alpha mask that fades the recordings out over their last 50 pt, so the join is soft.
set -euo pipefail
cd "$(dirname "$0")/.."
ff=/opt/homebrew/bin/ffmpeg
$ff -hide_banner -loglevel error -y -ss 5 -i footage/glow.mp4 -frames:v 1 -filter_complex \
"[0]crop=2940:1200:0:0,split[a][b];[b]crop=2940:400:0:800,vflip,scale=2940:812:flags=bicubic,gblur=sigma=70[e];[a]pad=2940:1912:0:0:color=black[p];[p][e]overlay=0:1100,format=rgb24" \
footage/desktop.png
$ff -hide_banner -loglevel error -y -f lavfi -i "color=black:s=2940x1200" -vf "format=gray,geq=lum='255*clip((1200-Y)/100,0,1)'" -frames:v 1 footage/feather.png
