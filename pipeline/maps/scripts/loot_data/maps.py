"""One map: the loot builder's output slimmed down to what the page reads (types: site/src/game/loot-map/types.ts)."""
import json

import paths

from .items import items_for_tag
from .levels import Levels

MATERIALS_FILE = paths.ROOT / "public/maps/materials.json"


def layers_for(widget: dict, materials: dict) -> list[dict]:
    """map texture layers: [{id, texture, rect}], the MapWidget one first"""
    texture = widget["texture"].rsplit(".", 1)[-1]
    for m in materials.values():
        if texture not in (m["map"], m["underground"]):
            continue
        layers = [{"id": "map", "texture": m["map"], "rect": m["mapRect"]}]
        if m["underground"]:
            layers.append({"id": "underground", "texture": m["underground"], "rect": m["undergroundRect"]})
        if layers[0]["texture"] != texture:  # Stella Montis: the MapWidget texture is the material's "underground" one
            layers.reverse()
        return layers
    return [{"id": "map", "texture": texture, "rect": [0, 0, 1, 1]}]


def whole(p: list) -> list[int]:
    return [round(p[0]), round(p[1]), round(p[2])]


def slim_choice(c: dict) -> dict:
    return {"title": c["title"], "branch": c["branch_title"], "min": c["min"], "max": c["max"], "of": c["of"], "p": c["p"]}


def slim_activity(a: dict) -> dict:
    return {**{k: a[k] for k in ("activity", "rounds", "min", "max", "of", "pool", "p")},
            "choices": [{"node": c["node"], **slim_choice(c), "weighted": c["weighted"]} for c in a["choices"]]}


def slim_group(g: dict, place: list[list[dict]]) -> dict:
    """Points are [x, y, z] or [x, y, z, round variant]; `can` are the items that can appear in a socket container."""
    layers = g.get("point_layers") or {}
    out = {
        "id": g["id"], "kind": g["kind"], "name": g["name"], "tag": g.get("tag"), "category": g.get("category"),
        "points": [whole(p) + ([layers[str(i)]] if str(i) in layers else []) for i, p in enumerate(g["points"])],
        "no_activity": g.get("no_activity", 0),
    }
    if g["kind"] == "socket" and g.get("tag") and place:
        out["can"] = items_for_tag(g["tag"], place)
    return out


def slim_spawner(s: dict) -> dict:
    return {
        "id": s["id"], "pos": whole(s["pos"]), "points": [whole(p) for p in s["points"]],
        "types": [{"group": t["class"], "w": t["w"]} for t in s["types"]],
        "layer": s["layer"], "source": s["source"],
        "activities": [slim_activity(a) for a in s["activities"]],
    }


def slim_pool(p: dict) -> dict:
    return {**{k: p[k] for k in ("id", "activity", "rounds", "min", "max", "of", "p_spawner", "spawners")},
            "choices": [slim_choice(c) for c in p["choices"]]}


def round_variants(groups: list[dict], spawners: list[dict]) -> list[str]:
    of_activities = {r for s in spawners for a in s["activities"] for r in a["rounds"]}
    return sorted(of_activities | {p[3] for g in groups for p in g["points"] if len(p) > 3})


def add_levels(out: dict, levels: Levels) -> None:
    """spot → level: spawners get "lv", groups a "lv" list parallel to their points"""
    spots = [s["pos"] for s in out["spawners"]] + [p for g in out["groups"] for p in g["points"]]
    found = levels.assign(out["map"], out["widget"], out["layers"], spots)
    following = iter(found)
    for s in out["spawners"]:
        s["lv"] = next(following)
    for g in out["groups"]:
        g["lv"] = [next(following) for _ in g["points"]]
    print(f"  levels: {[found.count(k) for k in range(len(out['layers']))]} spots on {[l['texture'] for l in out['layers']]}")


def slim_map(data: dict, name: dict, place: list[list[dict]], levels: Levels) -> dict:
    groups, spawners = [slim_group(g, place) for g in data["groups"]], [slim_spawner(s) for s in data["spawners"]]
    out = {
        "map": data["map"], "name": name,
        "widget": {"pos": data["map_widget"]["pos"], "size": data["map_widget"]["size"]},
        "layers": layers_for(data["map_widget"], json.loads(MATERIALS_FILE.read_text(encoding="utf-8"))),
        "rounds": round_variants(groups, spawners),
        "groups": groups, "spawners": spawners, "pools": [slim_pool(p) for p in data["pools"]],
    }
    if len(out["layers"]) > 1:
        add_levels(out, levels)
    return out
