"""Czytanie eksportu CUE4Parse (out/): pliki zasobów, blueprinty z dziedziczeniem, nazwy."""
import json
import re
from pathlib import Path

CONTENT = Path(__file__).resolve().parent.parent / "out/PioneerGame/Content"
ITEMS = CONTENT / "Pioneer" / "Items"


def load(path: Path) -> list:
    return json.loads(path.read_text(encoding="utf-8"))


def game_path(obj_path: str) -> Path | None:
    """/Game/Pioneer/X/Y.1 -> out/PioneerGame/Content/Pioneer/X/Y.json"""
    if not obj_path.startswith("/Game/"):
        return None
    p = re.sub(r"\.\d+$", "", obj_path[len("/Game/"):])
    return CONTENT / (p + ".json")


def ref_path(ref: dict | None) -> Path | None:
    """Plik, na który wskazuje pole z ObjectPath."""
    return game_path((ref or {}).get("ObjectPath", ""))


def first_properties(path: Path | None) -> dict:
    """Właściwości pierwszego obiektu w pliku, który je ma; bez pliku: {}."""
    if not path or not path.exists():
        return {}
    return next((e["Properties"] for e in load(path) if e.get("Properties")), {})


def defaults(path: Path) -> dict:
    """Właściwości domyślnego obiektu blueprintu razem z odziedziczonymi (rodzic nadpisywany przez dziecko)."""
    chain, cur = [], path
    while cur and cur.exists():
        default = next((e for e in load(cur) if e.get("Name", "").startswith("Default__")), None)
        if not default:
            break
        chain.append(default.get("Properties") or {})
        cur = ref_path(default.get("Template"))
    out: dict = {}
    for props in reversed(chain):
        out.update(props)
    return out


def find_text(obj, key: str) -> str | None:
    """Pierwszy tekst zapisany pod `key` gdziekolwiek w środku."""
    if isinstance(obj, dict):
        value = obj.get(key)
        if isinstance(value, dict) and "SourceString" in value:
            return value["SourceString"]
        inside = obj.values()
    elif isinstance(obj, list):
        inside = obj
    else:
        return None
    return next((text for x in inside if (text := find_text(x, key))), None)


def display_name(folder: Path, wid: str) -> str | None:
    """Nazwa przedmiotu w grze, z jego DA_UIMetaData_*."""
    files = [folder / f"DA_UIMetaData_{wid}.json", *folder.glob("DA_UIMetaData_*.json")]
    return next((name for f in files if f.exists() and (name := find_text(load(f), "ItemName"))), None)


def rounded(x: float | None, digits: int = 4) -> float | None:
    return None if x is None else round(x, digits)


def known(fields: dict) -> dict:
    """Bez pól, których gra nie podaje."""
    return {k: v for k, v in fields.items() if v is not None}
