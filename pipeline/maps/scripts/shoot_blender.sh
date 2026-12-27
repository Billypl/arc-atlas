#!/usr/bin/env bash
# Path-traced spot renders for the viewer → public/shots/<Map>/<id>.<eye|top>.jpg
#   scripts/shoot_blender.sh <scene.json …>
# Thin wrapper around scripts/shoot_blender.py (duplicate scenes rendered once, JOBS parallel Blender processes,
# resumable via public/shots/<Map>/blender.txt, FORCE=1 re-renders, SAMPLES sets the sample count).
cd "$(dirname "$0")/.."
exec python3 scripts/shoot_blender.py "$@"
