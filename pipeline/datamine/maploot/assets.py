"""Zasoby, do których odwołują się mapy: klasy blueprintów z rodzicami, sockety siatek, tabele pojemników.

`missing` zbiera ścieżki plików, których nie ma w eksporcie; `map_loot.py scan` zapisuje je do refs.txt.
"""
import json
from pathlib import Path

from .files import ASSETS, asset_file, pak_path
from .transforms import vec

LOOT_COMPONENTS = {"LootInteractionComponent", "ItemContainerComponent", "DynamicLootComponent"}
LOOT_SOCKET = "Socket.LootContainer."

_asset_cache: dict[Path, list | None] = {}


def load_asset(path: Path | None):
    if path is None:
        return None
    if path not in _asset_cache:
        _asset_cache[path] = json.loads(path.read_text(encoding="utf-8")) if path.exists() else None
    return _asset_cache[path]


def class_chain(bp_path: str, missing: set, *, blueprints: bool = False) -> list[list]:
    """Exports of a blueprint and its parents, the child first.

    A parent that is a blueprint too is followed only with `blueprints`: the loot data does without, because most
    containers would get the name of their common parent ("Container") instead of their own."""
    out, cur = [], bp_path
    while cur and cur.startswith("/Game/"):
        exp = load_asset(asset_file(cur))
        if exp is None:
            missing.add(pak_path(cur))
            break
        out.append(exp)
        gen = next((e for e in exp if e["Type"] == "BlueprintGeneratedClass"), None) or {}
        parent = (blueprints and gen.get("Super")) or gen.get("SuperStruct") or {}
        cur = parent.get("ObjectPath", "")
    return out


def class_component_templates(bp_path: str, missing: set) -> dict[str, dict]:
    """nazwa komponentu → właściwości szablonu (z rodzicami; dziecko nadpisuje)."""
    res: dict[str, dict] = {}
    for exp in reversed(class_chain(bp_path, missing)):
        for e in exp:
            name = e["Name"].removesuffix("_GEN_VARIABLE")
            outer = (e.get("Outer") or {}).get("ObjectName", "")
            if e["Name"].endswith("_GEN_VARIABLE") or "Default__" in outer:
                res.setdefault(name, {"t": e["Type"]}).update(e.get("Properties") or {})
    return res


def class_has_loot(bp_path: str, missing: set) -> bool:
    return any(e["Type"] in LOOT_COMPONENTS for exp in class_chain(bp_path, missing) for e in exp)


def class_ping_title(bp_path: str, missing: set):
    """Nazwa obiektu z danych pingu (PingInfoDataAsset klasy albo jej rodzica)."""
    for exp in class_chain(bp_path, missing):
        for e in exp:
            da = (e.get("Properties") or {}).get("PingInfoDataAsset")
            if not isinstance(da, dict):
                continue
            d = load_asset(asset_file(da.get("ObjectPath", "")))
            if d is None:
                missing.add(pak_path(da["ObjectPath"]))
                continue
            title = (d[0].get("Properties") or {}).get("Title")
            if title:
                return title
    return None


def mesh_sockets(mesh_path: str, missing: set) -> list[tuple[str, list]]:
    """[(tag LootContainer, pozycja w siatce)]"""
    exp = load_asset(asset_file(mesh_path))
    if exp is None:
        missing.add(pak_path(mesh_path))
        return []
    out = []
    for e in exp:
        if e["Type"] == "StaticMeshGameplayTagSocket":
            p = e.get("Properties") or {}
            out += [(t, vec(p.get("RelativeLocation"))) for t in p.get("GameplayTags", []) if t.startswith(LOOT_SOCKET)]
    return out


def loot_container_das() -> dict[str, list[str]]:
    """tag → [ścieżka klasy]"""
    res = {}
    for f in ASSETS.glob("**/DA_LootContainer_*.json"):
        for e in load_asset(f) or []:
            if e["Type"] == "LootContainerDataAsset":
                p = e["Properties"]
                res[p["LootContainerTag"]["TagName"]] = [c["ObjectPath"] for c in p.get("ContainerClasses", [])]
    return res
