"""Skan poziomu: z gigabajtów JSON-a zostają obiekty z polami, których potrzebuje budowa (KEEP)."""
import json
import re
from collections import defaultdict
from pathlib import Path

from .files import CACHE, asset_file, cls_name, map_files, okey, pak_path

KEEP = {"RelativeLocation", "RelativeRotation", "RelativeScale3D", "AttachParent", "StaticMesh", "RootComponent",
        "WeightedActorTypes", "PlacementMethod", "PlacementPointList", "Title", "ContentTags", "Subnodes", "SubnodesMin",
        "SubnodesMax", "Activities", "SpawnerConfigs", "SpawnersMin", "SpawnersMax", "StaticSpawners", "StaticSpawnersMin",
        "StaticSpawnersMax", "GameplayTags", "Volumes", "DataLayers", "DataLayerAsset", "CookedWorldAsset", "LevelInstance",
        "bUseWeightingForChildNodeSelection", "Weight", "SpawnerMode", "RandomActorCount"}
# nazwa aktora stojącego wprost w poziomie
ACTOR_NAME = re.compile(r'"Name": "([^"]+)",\s*"Flags": "[^"]*",\s*"Class": "[^"]*",\s*'
                        r'"Outer": \{\s*"ObjectName": "Level\'[^\']*:PersistentLevel\'"')


def scan_map(mid: str) -> dict:
    return scan_files(map_files(mid))


def cell_of(f: Path) -> str:
    """Nazwa komórki World Partition; pusta dla głównego poziomu."""
    return f.stem if f.parent.name == "_Generated_" else ""


def duplicate_actor_names(files: list[Path]) -> set[str]:
    """Nazwy aktorów użyte w więcej niż jednej komórce (np. MergedScatterActor_0)."""
    seen: set[str] = set()
    dup = set()
    for f in files:
        if not cell_of(f):
            continue
        names = set(ACTOR_NAME.findall(f.read_text(encoding="utf-8")))
        dup |= names & seen
        seen |= names
    return dup


def rename_actors(text: str, names: set[str], cell: str) -> str:
    """Aktorzy o tej samej nazwie w kilku komórkach nadpisaliby się nawzajem (i rodziców swoich komponentów):
    dostają nazwę "<nazwa>@<komórka>", także w odwołaniach wewnątrz komórki."""
    for name in names:
        text = text.replace(f"PersistentLevel.{name}.", f"PersistentLevel.{name}@{cell}.")
        text = text.replace(f"PersistentLevel.{name}'", f"PersistentLevel.{name}@{cell}'")
        text = text.replace(f'"Name": "{name}",', f'"Name": "{name}@{cell}",')
    return text


def record(e: dict, owner: str, cell: str) -> dict:
    """Obiekt w cache: t typ, o właściciel, p pola, inst instancje siatki, tpl klasa, f komórka aktora."""
    props = e.get("Properties") or {}
    rec = {"t": e["Type"], "o": owner, "p": {k: v for k, v in props.items() if k in KEEP}}
    if e.get("PerInstanceSMData"):
        rec["inst"] = [i["TransformData"] for i in e["PerInstanceSMData"]]
    if isinstance(e.get("Template"), dict):
        rec["tpl"] = e["Template"].get("ObjectPath")
    if not owner and cell:
        rec["f"] = cell
    return rec


def children_of(objs: dict[str, dict]) -> dict[str, list[str]]:
    children = defaultdict(list)
    for k, r in objs.items():
        if r["o"]:
            children[r["o"]].append(k)
    return dict(children)


def layer_names(objs: dict[str, dict], cell_layers: dict[str, list[str]]) -> dict[str, list[str]]:
    """Komórka → nazwy warstw danych (DataLayerInstance → asset, np. RoundConfiguration_Frigate)."""
    names = {k.rsplit(".", 1)[-1]: cls_name(r["p"]["DataLayerAsset"]["ObjectName"]) for k, r in objs.items()
             if r["t"].startswith("DataLayerInstance") and isinstance(r["p"].get("DataLayerAsset"), dict)}
    return {c: sorted(names.get(x, x) for x in v) for c, v in cell_layers.items()}


def scan_files(files: list[Path]) -> dict:
    objs: dict[str, dict] = {}
    cell_layers: dict[str, list[str]] = {}
    dups = duplicate_actor_names(files)
    for f in files:
        cell = cell_of(f)
        text = f.read_text(encoding="utf-8")
        for e in json.loads(rename_actors(text, dups, cell) if cell else text):
            if not cell and e["Type"] == "WorldPartitionRuntimeLevelStreamingCell":
                cell_layers[e["Name"]] = ((e.get("Properties") or {}).get("DataLayers") or {}).get("DataLayers", [])
            outer = e.get("Outer")
            owner = okey(outer["ObjectName"]) if isinstance(outer, dict) else ""
            objs[f"{owner}.{e['Name']}" if owner else e["Name"]] = record(e, owner, cell)
    # klasy aktorów → ścieżki BP (do pobrania przy brakujących właściwościach)
    class_paths = {r["t"]: r["tpl"] for r in objs.values() if r["t"].endswith("_C") and r.get("tpl")}
    return {"objs": objs, "children": children_of(objs), "class_paths": class_paths,
            "cell_layers": layer_names(objs, cell_layers)}


def sublevel(path: str, missing: set) -> dict | None:
    """Instancja poziomu (LI_*.umap) → zeskanowane dane (z cache)."""
    f = asset_file(path)
    if f is None or not f.exists():
        missing.add(pak_path(path, ".umap"))
        return None
    cf = CACHE / "li" / (f.stem + ".json")
    if cf.exists() and cf.stat().st_mtime >= f.stat().st_mtime:
        return json.loads(cf.read_text(encoding="utf-8"))
    data = scan_files([f])
    cf.parent.mkdir(parents=True, exist_ok=True)
    cf.write_text(json.dumps(data), encoding="utf-8")
    return data
