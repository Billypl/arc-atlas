"""Spike: which items can appear in which loot container (client-side data only).

Inputs (exported with the datamine tool into ./out):
  - DA_Item_*        -> DropTags, StaticLootPlacement (SocketTag + ExcludeTags)
  - DA_UIMetaData_*  -> ItemName (TableId + Key) -> out/i18n/items.json
  - StaticValueLootTable_* -> Entries[].ItemQuery (gameplay-tag query over DropTags) or ExactItem
Usage: python3 -I proof.py <spike_dir> <i18n_items.json> <maploot public/data dir>
"""
import collections
import glob
import json
import os
import sys

SPIKE, I18N, MAPDATA = sys.argv[1], sys.argv[2], sys.argv[3]
OUT = os.path.join(SPIKE, "out")


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def tag_matches(have, want):
    """Gameplay-tag hierarchy match, case-insensitive: `have` is `want` or a child of it."""
    h, w = have.lower(), want.lower()
    return h == w or h.startswith(w + ".")


# --- names -----------------------------------------------------------------
i18n = {ns.lower(): {k.lower(): v for k, v in keys.items()} for ns, keys in load(I18N).items()}


def item_name(folder):
    for f in glob.glob(os.path.join(folder, "DA_UIMetaData_*.json")):
        for e in load(f):
            n = e.get("Properties", {}).get("ItemName")
            if n:
                ns = n["TableId"].rsplit(".", 1)[-1].lower()
                t = i18n.get(ns, {}).get(n["Key"].lower())
                return (t or {}).get("en") or n.get("SourceString"), bool(t)
    return None, False


# --- items -----------------------------------------------------------------
items = {}
for f in glob.glob(os.path.join(OUT, "**", "DA_Item_*.json"), recursive=True):
    for e in load(f):
        if e["Type"] != "ItemDataAsset":
            continue
        p = e.get("Properties", {})
        name, resolved = item_name(os.path.dirname(f))
        items[e["Name"]] = {
            "name": name, "i18n": resolved,
            "drop": p.get("DropTags", []),
            "place": [(s["SocketTag"]["TagName"], s.get("ExcludeTags", []))
                      for s in p.get("StaticLootPlacement", []) if s.get("SocketTag", {}).get("TagName") not in (None, "None")],
            "release": p.get("Tags", []),
        }

# --- static value tables ---------------------------------------------------


def eval_query(q, tags):
    s, d = q["QueryTokenStream"], [t["TagName"] for t in q["TagDictionary"]]
    pos = 2  # [version, hasRoot, ...]
    if len(s) < 2 or s[1] == 0:
        return False

    def has(i):
        return any(tag_matches(t, d[i]) for t in tags)

    def expr():
        nonlocal pos
        kind, n = s[pos], s[pos + 1]
        pos += 2
        if kind in (1, 2, 3):
            idx = s[pos:pos + n]
            pos += n
            hits = [has(i) for i in idx]
            return {1: any(hits), 2: all(hits), 3: not any(hits)}[kind]
        subs = [expr() for _ in range(n)]
        return {4: any(subs), 5: all(subs), 6: not any(subs)}[kind]

    return expr()


tables = {}
for f in glob.glob(os.path.join(OUT, "**", "LootTables", "**", "*.json"), recursive=True):
    for e in load(f):
        if "Entries" not in e.get("Properties", {}):
            continue
        hits = set()
        for ent in e["Properties"]["Entries"]:
            iq = ent.get("ItemQuery", {})
            if iq.get("ItemQueryType", "").endswith("Exact") and iq.get("ExactItem"):
                hits.add(iq["ExactItem"]["ObjectName"].split("'")[1])
            elif iq.get("ItemQuery"):
                hits |= {k for k, it in items.items() if eval_query(iq["ItemQuery"], it["drop"])}
        tables[e["Name"]] = sorted(hits)
in_any_table = {i for v in tables.values() for i in v}


# --- container sockets -----------------------------------------------------
def items_for_socket(socket):
    res = []
    for k, it in items.items():
        for want, excl in it["place"]:
            if tag_matches(socket, want) and not any(tag_matches(socket, x) for x in excl):
                res.append(k)
                break
    return sorted(res, key=lambda k: items[k]["name"] or k)


sockets = collections.Counter()
for f in glob.glob(os.path.join(MAPDATA, "*.json")):
    d = load(f)
    if not isinstance(d, dict):
        continue
    for g in d.get("groups", []):
        if g.get("kind") == "socket" and g.get("tag"):
            sockets[g["tag"]] += len(g["points"])

coverage = {s: len(items_for_socket(s)) for s in sockets}
proof_sockets = [
    "Socket.LootContainer.Medical.Rsr.CabinetM01.Drawer",
    "Socket.LootContainer.Tech.Computer01.Screen",
    "Socket.LootContainer.Industrial.Lockers.Door",
]


def row(k):
    it = items[k]
    return {"id": k, "name": it["name"], "in_static_table": k in in_any_table}


proof = {
    "method": "item.StaticLootPlacement[].SocketTag is a parent of (or equal to) the container's socket tag, "
              "and no ExcludeTags match. Weights/odds are NOT in client data (StaticValueLootTables carry only "
              "StackSize + DistributionMethod; the per-map LootPlacementHandler actors that pick tables + SpawnValue "
              "budgets are stripped from the client cook).",
    "socket_containers": {s: [row(k) for k in items_for_socket(s)] for s in proof_sockets},
    "dynamic_containers_unresolved": {
        "Loot.Container.AmmoBox": "DynamicLootTableDataAsset (/Game/Pioneer/Items/LootTables/DynamicLootTables) not in client paks",
        "Loot.Container.RaiderBackpack": "same",
        "Loot.Container.MedicalBag": "same",
    },
    "stats": {
        "items": len(items),
        "items_with_StaticLootPlacement": sum(1 for i in items.values() if i["place"]),
        "items_name_resolved_via_i18n": sum(1 for i in items.values() if i["i18n"]),
        "items_with_any_name": sum(1 for i in items.values() if i["name"]),
        "static_tables": len(tables),
        "socket_tags_on_maps": len(sockets),
        "socket_tags_with_items": sum(1 for v in coverage.values() if v),
        "socket_points_on_maps": sum(sockets.values()),
        "socket_points_with_items": sum(n for s, n in sockets.items() if coverage[s]),
    },
    "socket_coverage": dict(sorted(coverage.items())),
    "battery_search_example": sorted({s for s in sockets if "DA_Item_Salvage_Battery" in items_for_socket(s)}),
}
with open(os.path.join(SPIKE, "proof.json"), "w", encoding="utf-8") as f:
    json.dump(proof, f, indent=1, ensure_ascii=False)
print(json.dumps(proof["stats"], indent=1))
print("zero-item sockets:", [s for s, v in coverage.items() if not v])
print("battery:", proof["battery_search_example"])
