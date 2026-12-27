#!/bin/sh
# Rebuilds every picture in public/art. Needs Blender 4.5 and Chrome. Takes a few minutes with a graphics card.
set -e
B="${BLENDER:-/c/Program Files/Blender Foundation/Blender 4.5/blender.exe}"
D="$(pwd -W 2>/dev/null || pwd)/art/render"
node art/chip-faces.mjs
"$B" -b -P art/chips.py -- "$D/tex" "$D" 160 160
for felt in spruce midnight plum; do
  "$B" -b -P art/table.py -- wide $felt "$D/wide-$felt.png" 2000 256
  "$B" -b -P art/table.py -- long $felt "$D/long-$felt.png" 1800 256
  "$B" -b -P art/table.py -- snug $felt "$D/snug-$felt.png" 1240 256
  "$B" -b -P art/table.py -- mid $felt "$D/mid-$felt.png" 1240 256
  "$B" -b -P art/table.py -- tall $felt "$D/tall-$felt.png" 1240 256
done
node art/pack.mjs
