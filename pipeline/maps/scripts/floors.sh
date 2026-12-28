#!/usr/bin/env bash
# Floor numbers and cut-open pictures of one map: scan every spot → floors.json → sections (docs/PIPELINE.md, "Floor labels").
#   scripts/floors.sh <Map>
# Needs the scenes of the map (render_map.sh). SCAN_ONLY=1 stops after the scan.
set -euo pipefail
cd "$(dirname "$0")/.."
MAP=$1
SCANS="cache/floors/$MAP"
BLENDER=${BLENDER:-"$HOME/opt/blender-5.3.0-linux-x64/blender"}

mkdir -p "$SCANS"
LIST=$(mktemp)
trap 'rm -f "$LIST"' EXIT
for scene in scenes/"$MAP"/*.json; do
  id=$(basename "$scene" .json)
  case "$id" in _*) continue ;; esac  # lists for the whole map
  [ -e "$SCANS/$id.json" ] || echo "$scene eye x.jpg" >> "$LIST"
done
[ -s "$LIST" ] && FLOORS="$SCANS" "$BLENDER" -b --factory-startup --python-exit-code 1 -P scripts/blender_render.py -- "@$LIST" 64
[ -n "${SCAN_ONLY:-}" ] && exit 0
python3 scripts/floors.py "$SCANS" "$MAP"
if [ "$MAP" = MountainCompound ]; then  # its storeys interleave: too unsure to show, good enough to choose the cut
  mv public/data/MountainCompound.floors.json cache/
fi
python3 scripts/sections.py "$MAP"
