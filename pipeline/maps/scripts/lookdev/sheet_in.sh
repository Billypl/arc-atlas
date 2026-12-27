#!/usr/bin/env bash
# 5 indoor spots × eye/top → sheet_in_$1.jpg (rows = spots, left eye, right top)
S=${S:-/tmp/lookdev}; L=$(dirname "$(readlink -f "$0")")
cd "$(dirname "$0")/../.."
mkdir -p $S/bl/in_$1
for sc in $(cat $L/indoor.txt); do id=$(basename $sc .json | cut -c1-40)
  for v in eye top; do
    ~/opt/blender-5.3.0-linux-x64/blender -b --factory-startup -P scripts/blender_render.py -- $sc $v $S/bl/in_$1/$id.$v.jpg ${SAMPLES:-128} 2>&1 | grep -i "traceback\|error\|auto exposure\|emiss"
  done
done
montage $(for sc in $(cat $L/indoor.txt); do id=$(basename $sc .json | cut -c1-40); echo $S/bl/in_$1/$id.eye.jpg $S/bl/in_$1/$id.top.jpg; done) -tile 2x5 -geometry 640x360+4+4 $S/sheet_in_$1.jpg
