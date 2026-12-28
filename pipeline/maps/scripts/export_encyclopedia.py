#!/usr/bin/env python3
"""Exports the data of the items and containers page.

    python3 scripts/export_encyclopedia.py

Reads:
  - public/data/items.json              (base item list with localised names)
  - datamine exports                    (DA_Item, BP_SocketContainer, StaticValueLootTable, DA_LootContainer)

Writes public/data/encyclopedia.json. The code is in encyclopedia/.
"""
import json
import sys
from datetime import datetime, timezone

from encyclopedia.containers import container_assets, dynamic_containers, known_tables, static_containers
from encyclopedia.exports import DATAMINE
from encyclopedia.items import build_items
from encyclopedia.loot_tables import loot_tables
from encyclopedia.matching import add_found_in
from paths import ROOT

PUBLIC = ROOT / "public"
ITEMS_JSON = PUBLIC / "data/items.json"
OUT_JSON = PUBLIC / "data/encyclopedia.json"


def build() -> dict:
    items = build_items(ITEMS_JSON)
    assets = container_assets()
    containers = dynamic_containers(known_tables(assets))
    families = static_containers(assets, PUBLIC / "thumbs")
    tables, queries = loot_tables()
    add_found_in(items, queries)
    return {
        "items": items,
        "containers": containers,
        "staticContainers": families,
        "lootTables": tables,
        "meta": {
            "exportedAt": datetime.now(timezone.utc).isoformat(),
            "itemCount": len(items),
            "containerCount": len(containers),
            "staticContainerFamilyCount": len(families),
            "lootTableCount": len(tables),
            "datamineDir": str(DATAMINE),
        },
    }


def main() -> None:
    print(f"Datamine output: {DATAMINE}")
    for needed in (DATAMINE, ITEMS_JSON):
        if not needed.exists():
            sys.exit(f"ERROR: not found: {needed}")
    encyclopedia = build()
    OUT_JSON.write_text(json.dumps(encyclopedia, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Wrote {OUT_JSON} ({OUT_JSON.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
