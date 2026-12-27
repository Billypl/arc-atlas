#!/usr/bin/env python3
"""Copies the `map_loot.py build` output (pipeline/datamine) into public/data, slimmed down.

    python3 scripts/import_data.py [path to out/maploot]
    (usually run by scripts/build_data.py, which first refreshes the cache/ inputs below)

Input:  <maploot>/<Map>.json (default: <datamine out>/maploot, see scripts/paths.py)
        public/maps/materials.json (from the exporter: textures and their rectangles)
        cache/map-layer-volumes.json (scripts/map_layers.py: the game's volumes that switch the map level)
        cache/level-masks.json (exporter `masks`: where each level image has a drawn plan; fallback)
        cache/items-raw.json (exporter `items`: items and the socket containers they can appear in)
        <datamine out>/i18n/items.json (item names in every language)
        <repo>/data/data.json (item names of the Crafting Atlas; optional: without it nothing links to the atlas)
Output: public/data/index.json, public/data/<Map>.json, public/data/items.json,
        public/data/spots.json (for the atlas: item page → possible spots on each map, see spots_for_atlas)
"""
import base64
import heapq
import json
import re
import sys
import unicodedata
from pathlib import Path

import map_layers
import paths

ROOT = paths.ROOT
SRC = Path(sys.argv[1]) if __name__ == "__main__" and len(sys.argv) > 1 else paths.maploot_dir()
DST = ROOT / "public/data"
MATS = json.loads((ROOT / "public/maps/materials.json").read_text(encoding="utf-8"))
ORDER = ["TheDam_02", "Spaceport_01", "BuriedCity_01", "TheBlueGate_01", "RivenTides_01", "FrozenTrail_01", "MountainCompound"]


def xy(p):
    return [round(p[0]), round(p[1]), round(p[2])]


def layers_for(widget):
    """map texture layers: [{texture, rect}] — the MapWidget one first"""
    tex = widget["texture"].rsplit(".", 1)[-1]
    for m in MATS.values():
        if tex in (m["map"], m["underground"]):
            out = [{"id": "map", "texture": m["map"], "rect": m["mapRect"]}]
            if m["underground"]:
                out.append({"id": "underground", "texture": m["underground"], "rect": m["undergroundRect"]})
            if out[0]["texture"] != tex:  # Stella Montis: the MapWidget texture is the material's "underground" one
                out.reverse()
            return out
    return [{"id": "map", "texture": tex, "rect": [0, 0, 1, 1]}]


MASKS_FILE = ROOT / "cache/level-masks.json"
MASKS = json.loads(MASKS_FILE.read_text(encoding="utf-8")) if MASKS_FILE.exists() else {}
for _m in MASKS.values():
    _m["b"] = base64.b64decode(_m["bits"])


def has_plan(widget, layer, p):
    """True when the level image has a drawn plan (not empty background) around the spot, from the exporter's mask"""
    m = MASKS[layer["texture"]]
    r = layer["rect"]
    u = ((p[0] - widget["pos"][0]) / widget["size"][0] - r[0]) / r[2]
    v = ((p[1] - widget["pos"][1]) / widget["size"][1] - r[1]) / r[3]
    if not (0 <= u <= 1 and 0 <= v <= 1):
        return False
    cx, cy = min(m["w"] - 1, int(u * m["w"])), min(m["h"] - 1, int(v * m["h"]))
    n = 0
    for y in range(max(0, cy - 1), min(m["h"], cy + 2)):
        for x in range(max(0, cx - 1), min(m["w"], cx + 2)):
            i = y * m["w"] + x
            n += (m["b"][i >> 3] >> (7 - (i & 7))) & 1
    return n >= 3  # a third of the 3×3 cells around it


def nearest(pts, cand, p, k):
    return heapq.nsmallest(k, cand, key=lambda j: (pts[j][0] - p[0]) ** 2 + (pts[j][1] - p[1]) ** 2)


VOLS_FILE = ROOT / "cache/map-layer-volumes.json"
VOLS = json.loads(VOLS_FILE.read_text(encoding="utf-8")) if VOLS_FILE.exists() else {}


# Spots outside every volume whose guessed level is wrong: map → [(x, y, z in cm, level id)].
# Stella Montis fuse box: on the same floor (40.5 m) as the backpack and salvage container 10-16 m away, both upper.
LEVEL_FIXES = {"MountainCompound": [(-2060, -10240, 4150, "underground")]}


def assign_levels(mid, widget, layers, pts):
    """Which level (index into layers) each spot is on: the level the in-game map shows when the player stands there.
    The game's map-layer volumes (scripts/map_layers.py) decide: in an underground volume → the "underground" layer
    (it wins where both kinds overlap), in a surface one → the "map" layer; on maps with underground volumes only,
    outside them → the "map" layer. Spots outside every volume on a map with both kinds (18 on Stella Montis) and
    maps without volume data fall back to guess_levels()."""
    if len(layers) < 2:
        return [0] * len(pts)
    vols = VOLS.get(mid)
    if not vols:
        print("  no map-layer volumes (run: build_data.py): levels guessed", file=sys.stderr)
        return guess_levels(widget, layers, pts)
    idx = {l["id"]: k for k, l in enumerate(layers)}
    both = {v["layer"] for v in vols} == {"underground", "map"}
    lv = []
    for p in pts:
        hit = {v["layer"] for v in vols if map_layers.inside(v, p)}
        lv.append(idx["underground"] if "underground" in hit else idx["map"] if hit or not both else None)
    if None in lv:
        guess = guess_levels(widget, layers, pts)
        print(f"  {lv.count(None)} spots outside every map-layer volume: levels guessed", file=sys.stderr)
        fixes = [(f[:3], idx[f[3]]) for f in LEVEL_FIXES.get(mid, [])]
        lv = [next((k for q, k in fixes if max(abs(a - b) for a, b in zip(p, q)) < 50), g) if x is None else x
              for x, g, p in zip(lv, guess, pts)]
    return lv


def guess_levels(widget, layers, pts):
    """Fallback when the game's volumes do not decide: worked out from the level images and heights.
    1. the plan is drawn under the spot on one level image only: that level;
    2. maps with an underground: a spot more than 5 m below the surface spots around it is underground, one at most
       3 m below is on the surface (the underground plans sit under drawn surface, so 1. rarely decides there);
    3. the rest: the level of the nearby decided spot whose height is closest.
    Against the volumes this gets about 80% right on Stella Montis (floors interleave in height). See docs/PIPELINE.md."""
    n = len(pts)
    lv = [None] * n
    if not all(l["texture"] in MASKS for l in layers):
        print("  no level masks (run: build_data.py): every spot on the first level", file=sys.stderr)
        return [0] * n
    plan = [[has_plan(widget, l, p) for l in layers] for p in pts]
    for i in range(n):
        if sum(plan[i]) == 1:
            lv[i] = plan[i].index(True)
    ug = next((k for k, l in enumerate(layers) if l["id"] == "underground" and l["texture"].lower().endswith("underground")), None)
    if ug is not None:
        surf = 1 - ug
        for i in range(n):
            if not plan[i][ug]:
                lv[i] = surf  # the underground plan is complete: no plan there, not underground
        sure_surf = [i for i in range(n) if lv[i] == surf]
        for i in range(n):
            if lv[i] is None:
                zs = sorted(pts[j][2] for j in nearest(pts, sure_surf, pts[i], 8))
                dz = (pts[i][2] - zs[len(zs) // 2]) / 100
                lv[i] = ug if dz < -5 else surf if dz > -3 else None
    sure = [i for i in range(n) if lv[i] is not None]
    guess = {}
    for i in range(n):
        if lv[i] is None:
            best = {}
            for j in nearest(pts, sure, pts[i], 12):
                best[lv[j]] = min(best.get(lv[j], 1e12), abs(pts[j][2] - pts[i][2]))
            guess[i] = min(best, key=best.get) if best else 0
    for i, v in guess.items():
        lv[i] = v
    return lv


def slim_activity(a):
    return {"activity": a["activity"], "rounds": a["rounds"], "min": a["min"], "max": a["max"], "of": a["of"],
            "pool": a["pool"], "p": a["p"],
            "choices": [{"node": c["node"], "title": c["title"], "branch": c["branch_title"], "min": c["min"],
                         "max": c["max"], "of": c["of"], "p": c["p"], "weighted": c["weighted"]} for c in a["choices"]]}


ITEMS_FILE = paths.CACHE / "items-raw.json"
RARITY = {1: "Common", 2: "Uncommon", 3: "Rare", 4: "Epic", 5: "Legendary"}


def tag_under(tag, parent):
    """gameplay-tag hierarchy, case-insensitive: tag is parent or one of its children"""
    t, p = tag.lower(), parent.lower()
    return t == p or t.startswith(p + ".")


def load_items():
    """Items that can appear in socket containers (exporter `items`), named in English and Polish.
    Items with the same English name (variants of one thing) become one entry. Returns (entries, place) where
    place[k] = the StaticLootPlacement rules of entry k. Empty when the export is missing."""
    if not ITEMS_FILE.exists():
        print("  no item export (run: build_data.py): search by item disabled", file=sys.stderr)
        return [], []
    i18n_file = paths.datamine_out() / "i18n/items.json"
    i18n = {ns.lower(): {k.lower(): v for k, v in keys.items()}
            for ns, keys in json.loads(i18n_file.read_text(encoding="utf-8")).items()} if i18n_file.exists() else {}
    by_name = {}
    for it in json.loads(ITEMS_FILE.read_text(encoding="utf-8")):
        if not it["place"] or not it["name"]:
            continue
        n = it["name"]
        tr = i18n.get((n["table"] or "").rsplit(".", 1)[-1].lower(), {}).get((n["key"] or "").lower(), {})
        en = tr.get("en") or n["source"]
        if not en:
            continue
        e = by_name.setdefault(en.lower(), {"ids": [], "name": {"en": en, "pl": tr.get("pl") or en},
                                              "rarity": RARITY.get(it["quality"]), "icon": it["icon"], "place": []})
        e["ids"].append(it["id"])
        e["place"] += it["place"]
    entries = sorted(by_name.values(), key=lambda e: e["name"]["en"].lower())
    return [{k: e[k] for k in ("ids", "name", "rarity", "icon")} for e in entries], [e["place"] for e in entries]


def slug(name):
    """The atlas's page address of an item: the same rule as slug() in site/src/data/util.ts"""
    return re.sub(r"^-|-$", "", re.sub(r"[^a-z0-9]+", "-", unicodedata.normalize("NFKD", name.lower())))


def atlas_slugs():
    f = paths.DATA / "data.json"
    if not f.exists():
        print(f"  no {f}: items will not link to the Crafting Atlas", file=sys.stderr)
        return set()
    return {slug(n) for n in json.loads(f.read_text(encoding="utf-8"))["items"]}


def atlas_map_names():
    """Map names as the atlas shows them (places.json), so a link opens a map with the same name. map_loot.py
    calls FrozenTrail_01 "Frozen Trail"; the atlas, like the item names ("Pendola Pass Observatory Key"), Pendola Pass."""
    f = paths.DATA / "places.json"
    return json.loads(f.read_text(encoding="utf-8")).get("maps", {}) if f.exists() else {}


def spots_for_atlas(items, counts):
    """{atlas slug: {"i": the item in a map link (#<map>/i=…), "n": {map: possible spots, most first}}}, only items
    the atlas has. Spots = every point of the containers that can hold the item, as the item panel counts them."""
    return {it["atlas"]: {"i": it["ids"][0].removeprefix("DA_Item_"), "n": dict(sorted(n.items(), key=lambda x: -x[1]))}
            for it, n in zip(items, counts) if n and "atlas" in it}


def items_for_tag(tag, place):
    return [k for k, rules in enumerate(place)
            if any(tag_under(tag, r["socket"]) and not any(tag_under(tag, x) for x in r["exclude"]) for r in rules)]


def main():
    DST.mkdir(parents=True, exist_ok=True)
    index = []
    items, place = load_items()
    known, map_names = atlas_slugs(), atlas_map_names()
    for it in items:
        if slug(it["name"]["en"]) in known:
            it["atlas"] = slug(it["name"]["en"])
    counts = [{} for _ in items]  # item → map → possible spots
    for mid in ORDER:
        f = SRC / f"{mid}.json"
        if not f.exists():
            print(f"missing {f}", file=sys.stderr)
            continue
        d = json.loads(f.read_text(encoding="utf-8"))
        d["name"] = map_names.get(mid, d["name"])
        groups = []
        for g in d["groups"]:
            pl = g.get("point_layers") or {}
            groups.append({
                "id": g["id"], "kind": g["kind"], "name": g["name"], "tag": g.get("tag"),
                "category": g.get("category"),
                "points": [xy(p) + ([pl[str(i)]] if str(i) in pl else []) for i, p in enumerate(g["points"])],
                "no_activity": g.get("no_activity", 0),
            })
            # socket containers: the items that can appear in them (index into data/items.json)
            if g["kind"] == "socket" and g.get("tag") and items:
                groups[-1]["can"] = items_for_tag(g["tag"], place)
                for k in groups[-1]["can"]:
                    counts[k][mid] = counts[k].get(mid, 0) + len(g["points"])
        cls2group = {g["id"]: g["id"] for g in d["groups"]}
        spawners = []
        for s in d["spawners"]:
            spawners.append({
                "id": s["id"], "pos": xy(s["pos"]), "points": [xy(p) for p in s["points"]],
                "types": [{"group": cls2group.get(t["class"], t["class"]), "w": t["w"]} for t in s["types"]],
                "layer": s["layer"], "source": s["source"],
                "activities": [slim_activity(a) for a in s["activities"]],
            })
        pools = [{k: p[k] for k in ("id", "activity", "rounds", "min", "max", "of", "p_spawner", "spawners")}
                 | {"choices": [{"title": c["title"], "branch": c["branch_title"], "min": c["min"], "max": c["max"],
                                 "of": c["of"], "p": c["p"]} for c in p["choices"]]}
                 for p in d["pools"]]
        rounds = sorted({r for s in spawners for a in s["activities"] for r in a["rounds"]}
                        | {p[3] for g in groups for p in g["points"] if len(p) > 3})
        widget = {"pos": d["map_widget"]["pos"], "size": d["map_widget"]["size"]}
        layers = layers_for(d["map_widget"])
        if len(layers) > 1:  # spot → level: spawners get "lv", groups a "lv" list parallel to their points
            spots = [s["pos"] for s in spawners] + [p for g in groups for p in g["points"]]
            lv = assign_levels(mid, widget, layers, spots)
            it = iter(lv)
            for s in spawners:
                s["lv"] = next(it)
            for g in groups:
                g["lv"] = [next(it) for _ in g["points"]]
            print(f"  levels: {[sum(1 for x in lv if x == k) for k in range(len(layers))]} spots on {[l['texture'] for l in layers]}")
        out = {"map": mid, "name": d["name"], "widget": widget,
               "layers": layers, "rounds": rounds,
               "groups": groups, "spawners": spawners, "pools": pools}
        (DST / f"{mid}.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        index.append({"map": mid, "name": d["name"], "points": sum(len(g["points"]) for g in groups),
                      "spawners": len(spawners)})
        print(f"{mid}: {index[-1]['points']} points, {len(spawners)} spawners, {len(pools)} pools, layers "
              f"{[l['texture'] for l in out['layers']]}")
    if not index:
        sys.exit(f"no map data in {SRC}: pass the path to map_loot.py's output")
    (DST / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding="utf-8")
    (DST / "items.json").write_text(json.dumps(items, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    spots = spots_for_atlas(items, counts)
    (DST / "spots.json").write_text(json.dumps(spots, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    if items:
        print(f"items: {len(items)} that can appear in socket containers, {sum(map(bool, counts))} of them on the maps, "
              f"{len(spots)} linked with the Crafting Atlas")


if __name__ == "__main__":
    main()
