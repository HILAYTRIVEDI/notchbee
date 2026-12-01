#!/bin/bash
# stills.sh frame... : renders single frames to out/f-<frame>.png (for camera and lighting checks)
cd "$(dirname "$0")/.."
for f in "$@"; do npx remotion still src/index.ts Film out/f-$f.png --frame=$f --props='{"hasMusic":false}' 2>&1 | tail -1; done
