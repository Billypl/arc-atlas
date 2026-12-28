"""Loot tables (StaticValueLootTable_*): entries for the page and queries for matching items."""
from .exports import DATAMINE, object_name, objects
from .queries import parse_query, simplify_query


def entry_of(raw: dict) -> tuple[dict, dict]:
    """(entry shown on the page, its query: {positive, negative, exact, stackMin, stackMax})"""
    query, stack = raw.get("ItemQuery", {}), raw.get("StackSize", {})
    kind = query.get("ItemQueryType", "")
    size = {"stackMin": stack.get("min", 1), "stackMax": stack.get("max", 1)}
    text, exact, positive, negative = "", None, [], []
    if "::Query" in kind:
        description = query.get("ItemQuery", {}).get("AutoDescription", "")
        text = simplify_query(description)
        positive, negative = parse_query(description)
    elif "::Exact" in kind and query.get("ExactItem"):
        text = exact = object_name(query["ExactItem"])
    entry = {"query": text, **size}
    if exact:
        entry["exactItem"] = exact
    quality = raw.get("QualityLevel", -1)
    if quality >= 0:
        entry["qualityLevel"] = quality
    return entry, {"positive": positive, "negative": negative, "exact": exact, **size}


def loot_tables() -> tuple[list[dict], list[dict]]:
    """(tables for the page, queries of all their entries, each with its `table`)"""
    tables: dict[str, dict] = {}
    queries: dict[str, list[dict]] = {}
    files = sorted(DATAMINE.rglob("StaticValueLootTable_*.json"))
    for path, obj in objects(files, "StaticValueLootTableDataAsset"):
        name = obj.get("Name", path.stem)
        entries = [entry_of(raw) for raw in obj.get("Properties", {}).get("Entries", [])]
        if entries and name not in tables:  # the same table can be in loot/ and loot_test/
            tables[name] = {"id": name, "entryCount": len(entries), "entries": [entry for entry, _ in entries]}
            queries[name] = [{"table": name, **query} for _, query in entries]
    names = sorted(tables)
    print(f"  loot tables: {len(names)} tables found")
    return [tables[n] for n in names], [q for n in names for q in queries[n]]
