"""Which loot tables can drop an item."""
from collections import defaultdict

RARITIES = {"Common", "Uncommon", "Rare", "Epic", "Legendary"}
MAPS = {"FrozenTrail", "BuriedCity", "RivenTides", "Spaceport", "TheDam", "StellaMontis", "BlueGate", "ColdSnap"}
# item types a query type also stands for
TYPE_ALIASES = {
    "Material": {"CraftingMaterial", "Misc"},
    "Weapon": {"Rifle", "Pistol", "Shotgun", "SMG"},
    "Healing": {"Consumable"},
}


def type_matches(item_type: str | None, query_type: str) -> bool:
    return bool(item_type) and (item_type == query_type or item_type in TYPE_ALIASES.get(query_type, ()))


def path_matches(item: dict, term: str) -> bool:
    """Category.Type[.Rarity[.Subtype…]]"""
    category, kind, *more = term.split(".")
    if item.get("category") != category:
        return False
    if kind and not type_matches(item.get("type"), kind):
        return False
    rarity = more[0] if more and more[0] in RARITIES else None
    return rarity is None or item.get("rarity") == rarity


def item_matches_term(item: dict, term: str) -> bool:
    if term.startswith("DA_Item_"):
        return item["id"] == term
    if term.startswith("Tier."):
        return any(f"Tier.{term.split('.')[-1]}" in tag for tag in item.get("tags", []))
    if "." in term:
        return path_matches(item, term)
    if item.get("subcategory") == term:
        return True
    if term in RARITIES:
        return item.get("rarity") == term
    if term in MAPS:
        return term in item.get("maps", [])
    return any(term in tag for tag in item.get("tags", []))


def is_excluded(item: dict, negative: str | list[str]) -> bool:
    if isinstance(negative, list):
        return all(item_matches_term(item, term) for term in negative)
    return item_matches_term(item, negative)


def item_matches_query(item: dict, positive: list[str], negative: list) -> bool:
    """Every positive term and none of the negative ones; an empty query matches nothing."""
    if not positive or not all(item_matches_term(item, term) for term in positive):
        return False
    return not any(is_excluded(item, term) for term in negative)


def without_repeats(drops: list[dict]) -> list[dict]:
    kept: dict[tuple, dict] = {}
    for d in drops:
        kept.setdefault((d["table"], d["stackMin"], d["stackMax"]), d)
    return sorted(kept.values(), key=lambda d: d["table"])


def add_found_in(items: list[dict], queries: list[dict]) -> None:
    """Adds `foundIn` to every item: [{table, stackMin, stackMax}]. `queries` come from loot_tables.loot_tables()."""
    exact, by_query = defaultdict(list), []
    for q in queries:
        drop = {"table": q["table"], "stackMin": q["stackMin"], "stackMax": q["stackMax"]}
        if q["exact"]:
            exact[q["exact"]].append(drop)
        else:
            by_query.append((q["positive"], q["negative"], drop))
    for item in items:
        found = [drop for positive, negative, drop in by_query if item_matches_query(item, positive, negative)]
        item["foundIn"] = without_repeats([*exact.get(item["id"], []), *found])
    matched = sum(1 for item in items if item["foundIn"])
    print(f"  foundIn: {matched} items matched to at least one loot table")
