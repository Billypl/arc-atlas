#!/usr/bin/env bash
# Snapshot of the generated game data (all gitignored) into a restic repository.
# Only changed chunks are sent, every run is a snapshot you can go back to.
#
#   scripts/backup.sh            snapshot (tag "manual")
#   scripts/backup.sh nightly    snapshot tagged "nightly" (the timer uses this)
#   scripts/backup.sh prune      drop old snapshots by the keep rules and free the space
#   scripts/backup.sh check      verify the repository
#
# Restore, e.g. one folder as of the latest snapshot:
#   restic -r "$RESTIC_REPOSITORY" --password-file ~/.config/restic/arc.pass restore latest \
#     --include "$PWD/assets/loot/data" --target /tmp/restore
set -euo pipefail

export RESTIC_REPOSITORY=${RESTIC_REPOSITORY:?set it to the restic repository, e.g. sftp:user@host:/path}
export RESTIC_PASSWORD_FILE=${RESTIC_PASSWORD_FILE:-$HOME/.config/restic/arc.pass}
RESTIC=$(command -v restic || echo "$HOME/.local/bin/restic")

here=$(cd "$(dirname "$(readlink -f "$0")")/../../.." && pwd -P)
main=$(git -C "$here" worktree list --porcelain | sed -n '1s/^worktree //p') # in a worktree these are only links
dm=${ARC_DATAMINE:-$main/pipeline/datamine}
paths=()
for p in "$main/assets" "$main"/assets/* "$main"/assets/loot/* "$main/data/local" "$main/pipeline/maps/scenes" "$dm/out" "$dm/keys"; do
  [ -e "$p" ] && paths+=("$(readlink -f "$p")") # restic does not follow links
done
# frozen game builds (paks + key per build), when present
for b in /mnt/d/ArcRaiders-backup/build-*; do [ -d "$b" ] && [ "${ARC_PAKS_BACKUP:-1}" = 1 ] && paths+=("$b"); done

case "${1:-manual}" in
  prune) exec "$RESTIC" forget --prune --keep-last 10 --keep-daily 7 --keep-weekly 4 --keep-monthly 12 ;;
  check) exec "$RESTIC" check ;;
  *)
    "$RESTIC" cat config >/dev/null 2>&1 || "$RESTIC" init
    exec "$RESTIC" backup --tag "${1:-manual}" --exclude-caches "${paths[@]}" ;;
esac
