"""The items: names from items.json, weight, stack and tags from the game's DA_Item_* files."""
import json
import sys
from pathlib import Path

from .exports import DATAMINE, load_json
from .item_tags import infer_from_id, parse_drop_tags, parse_item_category


def asset_index() -> dict[str, Path]:
    """DA_Item name → file; the base item goes before its Ascended and Permutation variants"""
    index: dict[str, Path] = {}
    for path in DATAMINE.rglob("DA_Item_*.json"):
        known = str(index.get(path.stem, ""))
        if not known or "Ascended" in known or "Permutation" in known:
            index[path.stem] = path
    return index


def asset_properties(path: Path | None) -> dict | None:
    """Properties of the item's asset; None when the export doesn't have it"""
    if not path or not path.exists():
        return None
    try:
        return next((obj.get("Properties", {}) for obj in load_json(path) if obj.get("Type") == "ItemDataAsset"), None)
    except json.JSONDecodeError as exc:
        print(f"  warning: failed to parse {path}: {exc}", file=sys.stderr)
        return None


def fields_from_asset(props: dict, rarity: str | None) -> dict:
    tags = props.get("DropTags", [])
    parsed = parse_drop_tags(tags)
    return {
        "weight": props.get("Weight"),
        "maxStack": props.get("MaxStackCount"),
        "category": parsed["category"],
        "subcategory": parsed["subcategory"],
        "type": parse_item_category(props.get("ItemCategory")) or parsed["type"],
        "rarity": rarity or parsed["rarity"],
        "maps": parsed["maps"],
        "tags": tags,
        "source": "datamine",
    }


def item_of(entry: dict, index: dict[str, Path]) -> dict:
    item_id = entry["ids"][0]  # the first id is the canonical one
    item = {
        "id": item_id,
        "name": entry["name"],
        "rarity": entry.get("rarity"),
        "icon": entry.get("icon", item_id),
        "weight": None,
        "maxStack": None,
        "category": None,
        "subcategory": None,
        "type": None,
        "maps": [],
        "tags": [],
        "source": "items.json",
    }
    props = asset_properties(index.get(item_id))
    item.update(infer_from_id(item_id) if props is None else fields_from_asset(props, item["rarity"]))
    return item


def build_items(items_json: Path) -> list[dict]:
    index = asset_index()
    items = [item_of(entry, index) for entry in load_json(items_json)]
    from_game = sum(item["source"] == "datamine" for item in items)
    guessed = sum(item["source"] == "items.json" and bool(item["category"]) for item in items)
    print(f"  items: {len(items)} total, {from_game} enriched from datamine, {guessed} inferred from ID")
    return items
