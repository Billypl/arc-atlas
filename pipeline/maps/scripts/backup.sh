#!/usr/bin/env bash
# Snapshot of the game files, which are not in the repository (pipeline/GAME_FILES.md), into a restic repository.
# Only changed chunks are sent, every run is a snapshot you can go back to.
#
#   scripts/backup.sh            snapshot (tag "manual")
#   scripts/backup.sh nightly    snapshot tagged "nightly" (the timer uses this)
#   scripts/backup.sh prune      drop old snapshots by the keep rules and free the space
#   scripts/backup.sh check      verify the repository
#
# Restore, e.g. one folder as of the latest snapshot:
#   restic -r "$RESTIC_REPOSITORY" --password-file ~/.config/restic/arc.pass restore latest \
#     --include '*/arc-atlas-files/assets/loot/data' --target /tmp/restore
# and compare it with the saved checksums: ARC_FILES=<restored folder> pipeline/game_files.py link, then check
set -euo pipefail

export RESTIC_REPOSITORY=${RESTIC_REPOSITORY:?set it to the restic repository, e.g. sftp:user@host:/path}
export RESTIC_PASSWORD_FILE=${RESTIC_PASSWORD_FILE:-$HOME/.config/restic/arc.pass}
RESTIC=$(command -v restic || echo "$HOME/.local/bin/restic")

here=$(cd "$(dirname "$(readlink -f "$0")")/../../.." && pwd -P)
main=$(git -C "$here" worktree list --porcelain | sed -n '1s/^worktree //p') # in a worktree these are only links
store=${ARC_FILES:-$main/../arc-atlas-files}
[ -d "$store" ] || { echo "no $store: set ARC_FILES or run pipeline/game_files.py link" >&2; exit 1; }
paths=("$(readlink -f "$store")")
only_here="${paths[0]}/old-repositories" # history of the old repositories: stays on this computer
[ -d "$main/data/local" ] && paths+=("$main/data/local") # the only one that is not in the store
# frozen game builds (paks + key per build), when present
for b in /mnt/d/ArcRaiders-backup/build-*; do [ -d "$b" ] && [ "${ARC_PAKS_BACKUP:-1}" = 1 ] && paths+=("$b"); done

case "${1:-manual}" in
  prune) exec "$RESTIC" forget --prune --keep-last 10 --keep-daily 7 --keep-weekly 4 --keep-monthly 12 ;;
  check) exec "$RESTIC" check ;;
  *)
    "$RESTIC" cat config >/dev/null 2>&1 || "$RESTIC" init
    exec "$RESTIC" backup --tag "${1:-manual}" --exclude-caches --exclude "$only_here" "${paths[@]}" ;;
esac
