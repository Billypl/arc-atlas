#!/bin/bash
# Tooltip thumbnails, whole chain: resolve each group's model → export what is missing → render.
#
#   scripts/thumbs.sh                  every group on every map (≈205 objects, a couple of minutes)
#   FORCE=1 scripts/thumbs.sh          render again over existing pictures
#   scripts/thumbs.sh <group id> …     render only these (always overwrites)
#
# Needs the exporter built from this repo (`dotnet build ../exporter`, for the `sockets` mode) and Blender 5.3.
# Output: public/thumbs/<group id>.webp + index.json. Details: docs/PIPELINE.md, "Object thumbnails".
set -euo pipefail
cd "$(dirname "$0")/.."
D=scenes/_thumbs
EXPORTER=${EXPORTER:-"$HOME/.dotnet/dotnet ../exporter/bin/Debug/net10.0/Exporter.dll"}
BLENDER=${BLENDER:-"$HOME/opt/blender-5.3.0-linux-x64/blender"}

python3 scripts/thumb_list.py "$D"
$EXPORTER meshes "$D/meshes.txt" public/assets3d     # meshes already exported are skipped
$EXPORTER matparams "$D/meshes.txt" public/assets3d  # tint swatches and decal parameters
$EXPORTER sockets "$D/meshes.txt" "$D/sockets.json"
python3 scripts/thumb_list.py "$D"                   # again, now with the sockets the lids and doors attach to
"$BLENDER" -b --factory-startup -P scripts/thumbs.py -- "$D/thumbs.json" public/thumbs "${SAMPLES:-32}" "$@"
