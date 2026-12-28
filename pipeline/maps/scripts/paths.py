"""Where the map pipeline finds its inputs.

The datamine output is ARC_DATAMINE_OUT when set, else pipeline/datamine/out of this checkout (gitignored: in a new git
worktree link it with pipeline/game_files.py, see the root README).
"""
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent  # pipeline/maps
REPO = ROOT.parent.parent
CACHE = ROOT / "cache"
DATA = REPO / "data"


def datamine_out():
    return Path(os.environ.get("ARC_DATAMINE_OUT") or ROOT.parent / "datamine/out")


def maploot_dir():
    return datamine_out() / "maploot"


def maps_dir():
    return datamine_out() / "maps/PioneerGame/Content/Pioneer/Maps"
