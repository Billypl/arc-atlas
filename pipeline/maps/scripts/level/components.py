"""Properties of components that the scan cache of maploot leaves out, read from the raw level files."""
import json
import re
from collections.abc import Callable, Iterator
from pathlib import Path

ACTOR = re.compile(r"PersistentLevel\.([^'.]+)")


def read_exports(file: Path) -> list[dict]:
    try:
        return json.loads(file.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []


def component_keys(export: dict, file: Path) -> tuple[str, str] | None:
    """How the scan cache may call a component: actor names used in several cells carry the cell"""
    actor = ACTOR.search((export.get("Outer") or {}).get("ObjectName", ""))
    return (f"{actor[1]}.{export['Name']}", f"{actor[1]}@{file.stem}.{export['Name']}") if actor else None


def raw_components(files: list[Path], word: str, wanted: Callable[[dict], bool]) -> dict[str, dict]:
    """Component → properties, of the exports that are `wanted`. Files without `word` are not parsed"""
    out: dict[str, dict] = {}
    for file, export in exports_with(files, word):
        keys = component_keys(export, file) if wanted(export) else None
        for key in keys or ():
            out.setdefault(key, export.get("Properties") or {})
    return out


def exports_with(files: list[Path], word: str) -> Iterator[tuple[Path, dict]]:
    for file in files:
        if word in file.read_text(encoding="utf-8"):
            for export in read_exports(file):
                yield file, export
