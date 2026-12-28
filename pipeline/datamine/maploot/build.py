"""Łup jednej mapy w postaci zapisywanej do out/maploot/<Mapa>.json."""
import json
from collections.abc import Callable

from .files import MAPS
from .groups import Groups
from .level import Level, MapLoot
from .names import map_name
from .transforms import rounded_point

POOL_FIELDS = ("activity", "rounds", "min", "max", "of", "choices")


def map_widget(mid: str) -> dict | None:
    """Kwadrat mapy z gry: punkt (x, y) → u = (x - pos.x) / size.x, v = (y - pos.y) / size.y na teksturze."""
    for f in (MAPS / mid).glob("DA_*MapWidgetMetaData.json"):
        for e in json.loads(f.read_text(encoding="utf-8")):
            st = (e.get("Properties") or {}).get("MapWidgetSettings")
            if st:
                return {"pos": [st["WorldPosition"]["X"], st["WorldPosition"]["Y"]],
                        "size": [st["WorldSize"]["X"], st["WorldSize"]["Y"]],
                        "texture": st["MapTexture"]["AssetPathName"]}
    return None


def pools_of(spawners: list[dict]) -> list[dict]:
    """Pule: kontener → spawnery, z których gra losuje min..max; do tego gałęzie wyboru nad pulą."""
    pools: dict[str, dict] = {}
    for sp in spawners:
        for a in sp["activities"]:
            fresh = {"id": a["pool"], **{x: a[x] for x in POOL_FIELDS}, "p_spawner": a["p"], "spawners": []}
            pools.setdefault(a["pool"], fresh)["spawners"].append(sp["id"])
    return list(pools.values())


def build_map(mid: str, data: dict, das: dict, i18n: dict, missing: set, place: Callable = rounded_point) -> dict:
    """`data` to wynik skanu mapy; `place` zamienia (transformację, punkt) na punkt zapisywany w wyniku."""
    widget = map_widget(mid)
    loot = MapLoot(das, missing, Groups(widget, i18n, missing), place)
    Level(loot, data).collect()
    return {"map": mid, "name": map_name(mid, i18n), "units": "cm (współrzędne świata UE)", "map_widget": widget,
            "groups": loot.groups.finished(), "spawners": loot.spawners, "pools": pools_of(loot.spawners)}
