"""Items that can appear in socket containers, and their pages in the atlas."""
import json
import re
import sys
import unicodedata

import paths

ITEMS_FILE = paths.CACHE / "items-raw.json"
RARITY = {1: "Common", 2: "Uncommon", 3: "Rare", 4: "Epic", 5: "Legendary"}


def tag_under(tag: str, parent: str) -> bool:
    """gameplay-tag hierarchy, case-insensitive: tag is parent or one of its children"""
    t, p = tag.lower(), parent.lower()
    return t == p or t.startswith(p + ".")


def item_texts() -> dict[str, dict]:
    """string table → key → {language: text}, with lower-case names of both (the game mixes the case)"""
    f = paths.datamine_out() / "i18n/items.json"
    if not f.exists():
        return {}
    tables = json.loads(f.read_text(encoding="utf-8"))
    return {table.lower(): {key.lower(): text for key, text in keys.items()} for table, keys in tables.items()}


def names_of(name: dict, texts: dict[str, dict]) -> dict | None:
    """{en, pl}; None without an English name"""
    table = (name["table"] or "").rsplit(".", 1)[-1].lower()
    text = texts.get(table, {}).get((name["key"] or "").lower(), {})
    en = text.get("en") or name["source"]
    return {"en": en, "pl": text.get("pl") or en} if en else None


def load_items() -> tuple[list[dict], list[list[dict]]]:
    """(entries, place) of the exporter's `items`; place[k] = the StaticLootPlacement rules of entry k.

    Items with the same English name (variants of one thing) become one entry. Empty when the export is missing."""
    if not ITEMS_FILE.exists():
        print("  no item export (run: build_data.py): search by item disabled", file=sys.stderr)
        return [], []
    texts, by_name = item_texts(), {}
    for raw in json.loads(ITEMS_FILE.read_text(encoding="utf-8")):
        name = names_of(raw["name"], texts) if raw["place"] and raw["name"] else None
        if not name:
            continue
        entry, place = by_name.setdefault(name["en"].lower(), (
            {"ids": [], "name": name, "rarity": RARITY.get(raw["quality"]), "icon": raw["icon"]}, []))
        entry["ids"].append(raw["id"])
        place += raw["place"]
    found = sorted(by_name.values(), key=lambda e: e[0]["name"]["en"].lower())
    return [entry for entry, _ in found], [place for _, place in found]


def items_for_tag(tag: str, place: list[list[dict]]) -> list[int]:
    """Indexes of the items that can appear in a container with this tag."""
    def fits(rule: dict) -> bool:
        return tag_under(tag, rule["socket"]) and not any(tag_under(tag, x) for x in rule["exclude"])

    return [k for k, rules in enumerate(place) if any(fits(rule) for rule in rules)]


def slug(name: str) -> str:
    """The atlas's page address of an item: the same rule as slug() in site/src/game/names.ts"""
    return re.sub(r"^-|-$", "", re.sub(r"[^a-z0-9]+", "-", unicodedata.normalize("NFKD", name.lower())))


def link_to_atlas(items: list[dict]) -> None:
    """Adds `atlas`, the address of the item's page, to the items the atlas has."""
    f = paths.DATA / "data.json"
    if not f.exists():
        print(f"  no {f}: items will not link to the Crafting Atlas", file=sys.stderr)
        return
    known = {slug(name) for name in json.loads(f.read_text(encoding="utf-8"))["items"]}
    for item in items:
        address = slug(item["name"]["en"])
        if address in known:
            item["atlas"] = address


def spots_for_atlas(items: list[dict], counts: list[dict[str, int]]) -> dict[str, dict]:
    """{atlas slug: {"i": the item in a map link (#<map>/i=…), "n": {map: possible spots, most first}}}, only items
    the atlas has. Spots = every point of the containers that can hold the item, as the item panel counts them."""
    return {item["atlas"]: {"i": item["ids"][0].removeprefix("DA_Item_"), "n": dict(sorted(n.items(), key=lambda x: -x[1]))}
            for item, n in zip(items, counts) if n and "atlas" in item}
