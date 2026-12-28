#!/usr/bin/env bash
# Full 3D-render pipeline for one map: lighting → far background → landscape grass → spot scenes → asset export
# → emissive table → path-traced shots (Blender, resumable).
#   scripts/render_map.sh <Map>
# Hours per map (~6 s per shot, two shots per scene). Run only deliberately.
set -euo pipefail
cd "$(dirname "$0")/.."
MAP=$1
EXP="$HOME/.dotnet/dotnet ../exporter/bin/Debug/net10.0/Exporter.dll"
python3 scripts/lighting.py "$MAP"
# far background: big meshes + tree ring; meshes not exported yet are listed, exported, then the list re-read
python3 scripts/scene.py "$MAP" far
$EXP meshes "scenes/$MAP/far_meshes.txt" public/assets3d
python3 scripts/scene.py "$MAP" far
# all terrain tiles, and their light versions for the distance
$EXP landscape "scenes/$MAP/far_landscape.txt" public/assets3d
python3 scripts/landscape_lod.py
python3 scripts/grass.py "$MAP"
$EXP meshes "scenes/$MAP/grass_meshes.txt" public/assets3d
for kind in spawn placed; do
  python3 scripts/scene.py "$MAP" "$kind"
  $EXP meshes "scenes/$MAP/meshes.txt" public/assets3d
  cp "scenes/$MAP/meshes.txt" "scenes/$MAP/meshes_$kind.txt"
  $EXP landscape "scenes/$MAP/landscape.txt" public/assets3d
done
cat scenes/"$MAP"/{meshes_spawn,meshes_placed,far_meshes}.txt | sort -u > "scenes/$MAP/params_meshes.txt"
# decals and masks: without it signs and wall lettering are missing
$EXP matparams "scenes/$MAP/params_meshes.txt" public/assets3d
python3 scripts/spot_xforms.py "$MAP"
python3 scripts/emissive.py
# ground brightness from the in-game map image
PY=$(ls ~/opt/blender-5.3.0-linux-x64/5.3/python/bin/python3* | head -1)
$PY scripts/ground_albedo.py "$MAP"
[ -n "${PREP:-}" ] && exit 0  # PREP=1: everything but the shots, to check a few spots first
ls scenes/"$MAP"/*.json | grep -v -e meshes -e landscape -e '/_' | xargs scripts/shoot_blender.sh
