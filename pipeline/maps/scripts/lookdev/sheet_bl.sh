#!/usr/bin/env bash
# Blender versions of the 6 sample spots (eye + top) → two contact sheets: $1 = tag, env passed through
S=${S:-/tmp/lookdev}; L=$(dirname "$(readlink -f "$0")")
cd "$(dirname "$0")/../.."
mkdir -p $S/bl/$1
for sc in $(awk 'NR%2==1' $L/sample.txt); do
  id=$(basename $sc .json)
  for v in eye top; do
    ~/opt/blender-5.3.0-linux-x64/blender -b --factory-startup -P scripts/blender_render.py -- $sc $v $S/bl/$1/$id.$v.jpg ${SAMPLES:-128} 2>&1 | grep -i "traceback\|error:" 
  done
done
for v in eye top; do
  montage $(for sc in $(awk 'NR%2==1' $L/sample.txt); do echo $S/bl/$1/$(basename $sc .json).$v.jpg; done) -tile 3x2 -geometry 640x360+4+4 $S/sheet_bl_$1_$v.jpg
done
