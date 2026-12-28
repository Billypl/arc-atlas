"""Gdzie co leży w out/ i jak nazywają się obiekty w plikach poziomów."""
import re
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "out"
MAPS = OUT / "maps/PioneerGame/Content/Pioneer/Maps"
ASSETS = OUT / "assets"
DST = OUT / "maploot"
CACHE = DST / "cache"
I18N = OUT / "i18n"


def map_files(mid: str) -> list[Path]:
    base = MAPS / mid
    return sorted(base.glob("*_P.json")) + sorted(base.glob("*_P/_Generated_/*.json"))


def okey(objname: str) -> str:
    """"Type'Pkg:PersistentLevel.Actor.Comp'" -> "Actor.Comp" (klucz obiektu w poziomie)."""
    inner = objname.split("'", 1)[1].rstrip("'") if "'" in objname else objname
    inner = inner.split(":", 1)[-1]
    return inner[len("PersistentLevel"):].lstrip(".") if inner.startswith("PersistentLevel") else inner


def cls_name(objname: str) -> str:
    m = re.search(r"'([^']+)'", objname)
    return m.group(1) if m else objname


def pak_path(obj_path: str, ext: str = ".uasset") -> str:
    return "PioneerGame/Content/" + obj_path[len("/Game/"):].split(".", 1)[0] + ext


_CI: dict[str, Path] = {}


def _ci_index() -> dict[str, Path]:
    """Ścieżki w paczkach mają niespójną wielkość liter (Drainpipe_01 vs DrainPipe_01)."""
    if not _CI:
        for f in ASSETS.rglob("*.json"):
            _CI[str(f).lower()] = f
    return _CI


def asset_file(obj_path: str) -> Path | None:
    """/Game/A/B.C(.N) -> out/assets/PioneerGame/Content/A/B.json"""
    if not obj_path or not obj_path.startswith("/Game/"):
        return None
    p = obj_path[len("/Game/"):]
    p = p.split(".", 1)[0]
    f = ASSETS / "PioneerGame/Content" / (p + ".json")
    return f if f.exists() else _ci_index().get(str(f).lower(), f)
