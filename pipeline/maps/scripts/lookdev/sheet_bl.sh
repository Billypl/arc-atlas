#!/usr/bin/env bash
# Blender versions of the 6 sample spots (eye + top) → two contact sheets: $1 = tag, env passed through
S=${S:-/tmp/lookdev}; L=$(dirname "$(readlink -f "$0")")
cd "$(dirname "$0")/../.."
OUT=$S/bl/$1
SPOTS=$(awk 'NR%2==1' $L/sample.txt)
source $L/render.sh

pictures() {  # of all spots in one view
  for sc in $SPOTS; do echo $OUT/$(basename $sc .json).$1.jpg; done
}

mkdir -p $OUT
for sc in $SPOTS; do
  for v in eye top; do
    render $sc $v $OUT/$(basename $sc .json).$v.jpg | grep -i "traceback\|error:"
  done
done
for v in eye top; do
  montage $(pictures $v) -tile 3x2 -geometry 640x360+4+4 $S/sheet_bl_$1_$v.jpg
done
