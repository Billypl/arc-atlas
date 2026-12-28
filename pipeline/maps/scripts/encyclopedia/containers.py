"""Containers: the ones that roll their loot in a round (dynamic) and families of furniture with loot (static)."""
from collections import defaultdict
from pathlib import Path

from .container_names import ACTIVITY_CONTAINERS, CONTAINER_NAMES, CONTAINER_THUMBS, FAMILY_PICTURES, FAMILY_TABLES
from .exports import DATAMINE, object_name, objects

SOCKET_PREFIXES = ("Socket.LootContainer.", "Socket.LootCOntainer.")  # the second one is a typo in the game's data
EXAMPLES = 5


def container_assets() -> list[tuple[str, dict]]:
    """[(container tag, DA_LootContainer_* object)]"""
    out = []
    for _, obj in objects(DATAMINE.rglob("DA_LootContainer_*.json"), "LootContainerDataAsset"):
        tag = obj.get("Properties", {}).get("LootContainerTag", {}).get("TagName", "")
        if tag:
            out.append((tag, obj))
    return out


def known_tables(assets: list[tuple[str, dict]]) -> dict[str, list[str]]:
    """container tag → loot tables named in its asset"""
    known = defaultdict(list)
    for tag, obj in assets:
        table = obj["Properties"].get("ValueLootTable", {})
        if table:
            known[tag].append(object_name(table))
    print(f"  loot container associations: {len(known)} containers mapped")
    return dict(known)


def slots_of(stacks: list[dict]) -> list[dict]:
    """[{count, probability}] from the weights of the possible numbers of stacks"""
    total = sum(s.get("Weight", 0) for s in stacks)
    return [{"count": s.get("Target", 0), "probability": round(s.get("Weight", 0) / total, 3) if total > 0 else 0}
            for s in stacks]


def container(short_id: str, name: dict, loot_type: str, props: dict, tables: list[str]) -> dict:
    out = {
        "id": short_id,
        "name": name,
        "dynamicLootType": loot_type,
        "slots": slots_of(props.get("StaticLootSpawnTargetStacks", [])),
        "containerTags": props.get("ContainerTags", []),
        "lootTableKnown": bool(tables),
        "notes": "datamine" if tables else "server-side",
    }
    if short_id in CONTAINER_THUMBS:
        out["thumb"] = CONTAINER_THUMBS[short_id]
    if tables:
        out["lootTables"] = tables
    return out


def dynamic_containers(tables_of: dict[str, list[str]]) -> list[dict]:
    """BP_SocketContainer_*Dynamic* blueprints; `tables_of` is the result of known_tables()"""
    found: dict[str, dict] = {}
    files = [path for folder in ("loot", "assets") for path in (DATAMINE / folder).rglob("BP_SocketContainer_*Dynamic*.json")]
    for _, obj in objects(files, "ItemContainerComponent"):
        props = obj.get("Properties", {})
        loot_type = props.get("DynamicLootType", {}).get("TagName", "")
        short_id = loot_type.replace("Loot.Container.", "")
        if loot_type and short_id not in found:  # the same container can be in loot/ and assets/
            plain = short_id.replace(".", " ")
            name = CONTAINER_NAMES.get(short_id, {"en": plain, "pl": plain})
            found[short_id] = container(short_id, name, loot_type, props, tables_of.get(loot_type, []))
    for short_id in ACTIVITY_CONTAINERS:
        if short_id not in found:
            loot_type = f"Loot.Activity.{short_id}"
            found[short_id] = container(short_id, CONTAINER_NAMES[short_id], loot_type, {}, tables_of.get(loot_type, []))
    result = sorted(found.values(), key=lambda c: c["id"])
    print(f"  containers: {len(result)} dynamic container types found, {sum('thumb' in c for c in result)} with thumbnails")
    return result


def family_of(tag: str) -> str:
    """Socket.LootContainer.Family.SubType… → Family"""
    for prefix in SOCKET_PREFIXES:
        tag = tag.replace(prefix, "")
    return tag.split(".")[0]


def family_picture(family: str, pictures: list[str]) -> str | None:
    """A picture of a container from the family, of a static one if there is any."""
    static = [name for name in pictures if "Dynamic" not in name]
    words = FAMILY_PICTURES.get(family, [family])
    return next((name for names in (static, pictures) for word in words for name in names if word in name), None)


def static_containers(assets: list[tuple[str, dict]], thumbs: Path) -> list[dict]:
    """One entry per family of DA_LootContainer_* assets."""
    tags, names = defaultdict(set), defaultdict(set)
    for tag, obj in assets:
        tags[family_of(tag)].add(tag)
        names[family_of(tag)].add(obj.get("Name", ""))
    files = thumbs.iterdir() if thumbs.exists() else []
    pictures = sorted(f.name for f in files if f.suffix == ".webp" and "BP_SocketContainer" in f.name)
    result = []
    for family in sorted(tags):
        entry = {
            "id": f"static.{family}",
            "family": family,
            "type": "static",
            "name": {"en": f"{family} Containers", "pl": f"Kontenery: {family}"},
            "instanceCount": len(tags[family]),  # one tag per kind of slot
            "exampleContainers": sorted(names[family])[:EXAMPLES],
            "associatedTables": FAMILY_TABLES.get(family, []),
        }
        picture = family_picture(family, pictures)
        if picture:
            entry["thumb"] = picture
        result.append(entry)
    print(f"  static containers: {len(result)} families ({sum(map(len, tags.values()))} instances)")
    return result
