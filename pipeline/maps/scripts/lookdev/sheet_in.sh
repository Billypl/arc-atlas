#!/usr/bin/env bash
# 5 indoor spots × eye/top → sheet_in_$1.jpg (rows = spots, left eye, right top)
S=${S:-/tmp/lookdev}; L=$(dirname "$(readlink -f "$0")")
cd "$(dirname "$0")/../.."
OUT=$S/bl/in_$1
SPOTS=$(cat $L/indoor.txt)
source $L/render.sh

picture() {  # <scene> <view>
  echo $OUT/$(basename $1 .json | cut -c1-40).$2.jpg
}

pictures() {
  for sc in $SPOTS; do echo $(picture $sc eye) $(picture $sc top); done
}

mkdir -p $OUT
for sc in $SPOTS; do
  for v in eye top; do
    render $sc $v $(picture $sc $v) | grep -i "traceback\|error\|auto exposure\|emiss"
  done
done
montage $(pictures) -tile 2x5 -geometry 640x360+4+4 $S/sheet_in_$1.jpg
