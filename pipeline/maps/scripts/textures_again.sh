#!/usr/bin/env bash
# Every texture of the renderer exported once more, at the size it has and in one quality (docs/PIPELINE.md, "Textures were
# multiplied by their alpha"). A map's export alone gives the same pictures, but packed harder, so other bytes.
#   scripts/textures_again.sh
# About 4 minutes. After render_map.sh of all the maps.
set -euo pipefail
cd "$(dirname "$0")/.."
TEXTURES=${TEXTURES:-public/assets3d/t}
AGAIN="$TEXTURES-again"
EXP="$HOME/.dotnet/dotnet ../exporter/bin/Debug/net10.0/Exporter.dll"
PARTS=5

running=()
for ((part = 0; part < PARTS; part++)); do
  $EXP retex "$TEXTURES" "$AGAIN" "$part" "$PARTS" &
  running+=($!)
done
for job in "${running[@]}"; do wait "$job"; done
find "$AGAIN" -name '*.webp' -exec mv -f -t "$TEXTURES" {} +
rmdir "$AGAIN"
