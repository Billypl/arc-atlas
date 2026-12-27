#!/usr/bin/env python3
"""Export enriched encyclopedia data for the items/containers page.

    python3 -I scripts/export_encyclopedia.py

Reads:
  - public/data/items.json              (base item list with localised names)
  - datamine exports                    (DA_Item, BP_SocketContainer, StaticValueLootTable, DA_LootContainer)

Writes:
  - public/data/encyclopedia.json
"""
import json
import os
import re
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

import paths

ROOT = Path(__file__).resolve().parent.parent
ITEMS_JSON = ROOT / "public" / "data" / "items.json"
OUT_JSON = ROOT / "public" / "data" / "encyclopedia.json"
THUMBS_DIR = ROOT / "public" / "thumbs"

DATAMINE = paths.datamine_out()

# ---------------------------------------------------------------------------
# Container name map  (DynamicLootType tag suffix -> human-readable names)
# ---------------------------------------------------------------------------
CONTAINER_NAMES = {
    "AmmoBox":              {"en": "Ammo Box",              "pl": "Skrzynia z amunicją"},
    "AmmoBoxHigh":          {"en": "Ammo Box (High Tier)",  "pl": "Skrzynia z amunicją (wysokiej klasy)"},
    "WeaponCase":           {"en": "Weapon Case",           "pl": "Skrzynia z bronią"},
    "WeaponCaseHigh":       {"en": "Weapon Case (High Tier)", "pl": "Skrzynia z bronią (wysokiej klasy)"},
    "WeaponsRack":          {"en": "Weapons Rack",          "pl": "Stojak na broń"},
    "GrenadeContainer":     {"en": "Grenade Container",     "pl": "Pojemnik na granaty"},
    "MedicalBag":           {"en": "Medical Bag",           "pl": "Torba medyczna"},
    "FruitBasket":          {"en": "Fruit Basket",          "pl": "Kosz z owocami"},
    "FruitBasket.WinterEvent": {"en": "Fruit Basket (Winter Event)", "pl": "Kosz z owocami (zimowe wydarzenie)"},
    "RaiderBackpack":       {"en": "Raider Backpack",       "pl": "Plecak bandyty"},
    "BlizzardEmergencyBox": {"en": "Blizzard Emergency Box", "pl": "Skrzynia ratunkowa (blizzard)"},
    "Collector.Hatch":      {"en": "Collector Hatch",       "pl": "Właz kolektora"},
    "Collector.Payload":    {"en": "Collector Payload",     "pl": "Ładunek kolektora"},
    "Frigate.Hatches":      {"en": "Frigate Hatches",       "pl": "Włazy fregaty"},
}

EXTRA_CONTAINERS = [
    {"id": "Frigate.Hatches",    "dynamicLootType": "Loot.Activity.Frigate.Hatches",   "name": {"en": "Frigate Hatches",    "pl": "Luki fregate"}},
    {"id": "Collector.Hatch",    "dynamicLootType": "Loot.Activity.Collector.Hatch",   "name": {"en": "Collector Hatch",    "pl": "Luk kolektora"}},
    {"id": "Collector.Payload",  "dynamicLootType": "Loot.Activity.Collector.Payload", "name": {"en": "Collector Payload",  "pl": "Ładunek kolektora"}},
]

# ---------------------------------------------------------------------------
# Dynamic container thumbnail mapping
# ---------------------------------------------------------------------------
CONTAINER_THUMBS = {
    "AmmoBox":              "BP_SocketContainer_Raider_AmmoBox_01_Lid_A_Dynamic.webp",
    "AmmoBoxHigh":          "BP_SocketContainer_Raider_AmmoBox_01_Lid_A_DynamicHighTier.webp",
    "WeaponCase":           "BP_SocketContainer_Raider_WeaponCase_01_Lid_A_01_Dynamic.webp",
    "WeaponCaseHigh":       "BP_SocketContainer_Raider_WeaponCase_01_Lid_A_01_DynamicHigh.webp",
    "WeaponsRack":          "BP_SocketContainer_Rsr_WeaponsRack_01_Dynamic.webp",
    "GrenadeContainer":     "BP_SocketContainer_Raider_GrenadeContainer_01_Lid_A_Dynamic.webp",
    "MedicalBag":           "BP_SocketContainer_Raider_MedicalBag_01_Lid_A__Dynamic.webp",
    "FruitBasket":          "BP_SocketContainer_Raider_FruitBasket_01_Dynamic.webp",
    "FruitBasket.WinterEvent": "BP_SocketContainer_Raider_FruitBasket_01_Dynamic_WinterEvent.webp",
    "RaiderBackpack":       "BP_SocketContainer_Raider_Backpack_Dynamic.webp",
    "BlizzardEmergencyBox": "BP_StackingBox_Dynamic_Blizzard.webp",
    "Collector.Hatch":      "BP_WalkerPanel_Dynamic_01.webp",
    "Collector.Payload":    "BP_WalkerPayload_Dynamic_01.webp",
    # Frigate.Hatches: no thumb available
}

# ---------------------------------------------------------------------------
# Heuristic mapping: static container family -> likely loot table(s)
# Based on naming conventions between Socket.LootContainer.X and
# StaticValueLootTable_XAll / StaticValueLootTable_X*
# ---------------------------------------------------------------------------
FAMILY_TABLE_HEURISTIC = {
    "ARC":          ["StaticValueLootTable_ARC"],
    "Commercial":   ["StaticValueLootTable_CommercialAll",
                     "StaticValueLootTable_TrinketsCommercial",
                     "StaticValueLootTable_RecyclablesCommercial"],
    "Electrical":   ["StaticValueLootTable_ElectricalAll",
                     "StaticValueLootTable_ElectricalTechMixedMaterialsAll"],
    "Exodus":       ["StaticValueLootTable_ExodusMixed",
                     "StaticValueLootTable_EpicMaterialsExodus"],
    "Generic":      ["StaticValueLootTable_GlobalCommonMaterials"],
    "Industrial":   ["StaticValueLootTable_IndustrialAll",
                     "StaticValueLootTable_MechanicalIndustrialMixedAll"],
    "Mechanical":   ["StaticValueLootTable_MechanicalAll",
                     "StaticValueLootTable_MechanicalIndustrialMixedAll"],
    "Medical":      ["StaticValueLootTable_MedicalMixed",
                     "StaticValueLootTable_RecyclablesMedical"],
    "Military":     ["StaticValueLootTable_SecurityAll"],
    "Nature":       ["StaticValueLootTable_Nature"],
    "OldWorld":     ["StaticValueLootTable_OldWorldAll",
                     "StaticValueLootTable_TrinketsOldWorld"],
    "Raider":       ["StaticValueLootTable_MechanicalAll"],
    "Residential":  ["StaticValueLootTable_ResidentialAll",
                     "StaticValueLootTable_TrinketsResidential",
                     "StaticValueLootTable_RecyclablesResidential"],
    "Security":     ["StaticValueLootTable_SecurityAll",
                     "StaticValueLootTable_RecyclablesSecurity"],
    "Tech":         ["StaticValueLootTable_ElectricalTechMixedMaterialsAll",
                     "StaticValueLootTable_RecyclablesTechnological"],
}

# Static container family -> thumbnail search patterns
_FAMILY_THUMB_PATTERNS = {
    "ARC":          ["ArcPayload", "WasabiPanel"],
    "Commercial":   ["Cmr_CashRegister", "Cmr_CoffeeMachine", "Cmr_Shelf"],
    "Electrical":   ["Gvt_Machine", "AntennaSet", "AnalogDisplay"],
    "Exodus":       ["Rocketparts"],
    "Generic":      ["TimeStamp", "CrateCart", "StackingBox"],
    "Industrial":   ["Rsr_Machine", "Crate_M", "Rsr_Lockers"],
    "Mechanical":   ["AirCompressor", "Car_01", "Car_02", "Car_03"],
    "Medical":      ["LockerMedical", "Rsr_Cabinet", "MedicalLocker"],
    "Military":     ["Rsr_WeaponsRack"],
    "Nature":       ["BirdNest", "SalvageContainer_Moss"],
    "OldWorld":     ["CUL_MuseumCrate", "StudyDesk"],
    "Residential":  ["Res_Suitcase", "ConsoleChestDrawer", "AlpineWardrobe"],
    "Security":     ["Sct_SecurityCamera", "TruckScanner"],
    "Tech":         ["Coms_Console", "Gvt_Computer", "Gvt_Server"],
}

# ---------------------------------------------------------------------------
# Constants for matching
# ---------------------------------------------------------------------------
KNOWN_RARITIES = {"Common", "Uncommon", "Rare", "Epic", "Legendary"}
KNOWN_MAPS = {
    "FrozenTrail", "BuriedCity", "RivenTides", "Spaceport",
    "TheDam", "StellaMontis", "BlueGate", "ColdSnap",
}

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def load_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def find_files(root, pattern):
    """Glob for files matching *pattern* under root, deduplicated by basename."""
    return list(root.rglob(pattern))


def find_da_item(item_id, index):
    """Look up a DA_Item JSON in the datamine index."""
    return index.get(item_id)


def parse_drop_tags(tags):
    """Extract structured info from DropTags list.

    Tags look like:
      Item.Drop.Type.Salvage.Material.Rare
      Item.Drop.Category.Area.Electrical
      Item.Drop.Category.Map.FrozenTrail
      Item.Drop.Type.Equipment.Weapon.Firearm.LightAmmo
      Item.Drop.Rarity.02Uncommon
      Item.Drop.Tier.Mid
    """
    result = {
        "category": None,       # Salvage, Equipment, Consumable, ...
        "subcategory": None,    # Electrical, Mechanical, Commercial, ...
        "type": None,           # Material, Weapon, Trinket, ...
        "rarity": None,
        "maps": [],
    }

    for tag in tags:
        parts = tag.split(".")

        # Category.Area.* -> subcategory (Electrical, Mechanical, etc.)
        if "Category" in parts and "Area" in parts:
            idx = parts.index("Area")
            if idx + 1 < len(parts):
                result["subcategory"] = parts[idx + 1]

        # Category.Map.* -> map restriction
        if "Category" in parts and "Map" in parts:
            idx = parts.index("Map")
            if idx + 1 < len(parts):
                result["maps"].append(parts[idx + 1])

        # Type.Salvage.Material.Rare -> category=Salvage, type=Material
        if "Type" in parts:
            idx = parts.index("Type")
            remaining = parts[idx + 1:]
            if remaining:
                result["category"] = remaining[0]
                if len(remaining) > 1:
                    result["type"] = remaining[1]

        # Rarity.02Uncommon -> strip leading digits
        if "Rarity" in parts:
            idx = parts.index("Rarity")
            if idx + 1 < len(parts):
                raw = parts[idx + 1]
                result["rarity"] = re.sub(r"^\d+", "", raw)

    return result


def parse_item_category(raw):
    """Parse EItemCategory::Misc -> Misc."""
    if raw and "::" in raw:
        return raw.split("::")[-1]
    return raw


def infer_from_id(item_id):
    """Infer category/subcategory/type from the item ID pattern when no datamine data is available."""
    result = {"category": None, "subcategory": None, "type": None, "maps": []}

    if "_Salvage_Trinket_" in item_id:
        result["category"] = "Salvage"
        result["type"] = "Trinket"
    elif "_Salvage_Mat_" in item_id:
        result["category"] = "Salvage"
        result["type"] = "CraftingMaterial"
        # Further classify by known patterns
        if "_ARC_" in item_id or "_Baron_" in item_id or "_Arc" in item_id:
            result["subcategory"] = "ARC"
        elif "_Junk_" in item_id:
            result["subcategory"] = "Commercial"
        elif "GunParts" in item_id:
            result["subcategory"] = "Mechanical"
    elif "_Salvage_FrozenTrail" in item_id or "_FrozenTrail" in item_id:
        result["category"] = "Salvage"
        result["maps"] = ["FrozenTrail"]
        # Classify by FrozenTrail sub-type
        if "Mechanical" in item_id:
            result["subcategory"] = "Mechanical"
        elif "Tech" in item_id:
            result["subcategory"] = "Electrical"
        elif "Mat" in item_id:
            result["subcategory"] = "Industrial"
        elif "Key" in item_id or "Observatory" in item_id or "Station" in item_id or "Village" in item_id or "RailYard" in item_id:
            result["subcategory"] = "Commercial"
            result["type"] = "Key"
    elif "_Salvage_Event_" in item_id:
        result["category"] = "Salvage"
        result["type"] = "Event"
    elif "_Consumable_" in item_id:
        result["category"] = "Consumable"
        result["subcategory"] = "Nature"
    elif "_HealingHoT_" in item_id or "_HealthPack_" in item_id or "_HealthSpray" in item_id:
        result["category"] = "Equipment"
        result["subcategory"] = "Medical"
        result["type"] = "Consumable"
    elif "_Defibrillator" in item_id:
        result["category"] = "Equipment"
        result["subcategory"] = "Medical"
    elif "_AdrenalinShot" in item_id:
        result["category"] = "Equipment"
        result["subcategory"] = "Medical"
        result["type"] = "Consumable"
    elif "_Armorpack" in item_id or "_IntegratedShield" in item_id:
        result["category"] = "Equipment"
        result["type"] = "Shield"
    elif "_SprayCan_" in item_id:
        result["category"] = "Equipment"
        result["type"] = "Throwable"
    elif "_Throwable_" in item_id:
        result["category"] = "Equipment"
        result["type"] = "Throwable"
    elif "_Salvage_" in item_id:
        result["category"] = "Salvage"
        result["type"] = "Material"
        # Classify by known item name patterns
        if any(kw in item_id for kw in ["Battery", "Electrical", "Wires", "Circuit",
                                         "Processor", "Radio", "Magnet", "Power",
                                         "Sensor", "Speaker", "Frequency", "Signal",
                                         "Spectr", "Telemetry", "Rotary", "Voltage",
                                         "RemoteControl", "Charger", "Flashlight",
                                         "Scanner", "FriedMotherboard", "AlarmClock",
                                         "GuidanceSystem"]):
            result["subcategory"] = "Electrical"
        elif any(kw in item_id for kw in ["GunParts", "Gun", "Motor", "Spring",
                                           "Bolts", "Gear", "RustedTools", "Metal",
                                           "Bracket", "Rubber", "Coolant", "Pump",
                                           "Thruster", "Accelerator", "Magnetron",
                                           "FlowController", "CoolingCoil", "CoolingFan",
                                           "ShotgunParts", "Weapon", "Mod",
                                           "MechanicalComponents", "BrokenARC",
                                           "DamagedHeatSink", "Thermostat",
                                           "Handcuffs", "RiotShield", "Baton",
                                           "TacticalWest", "Taser"]):
            result["subcategory"] = "Mechanical"
        elif any(kw in item_id for kw in ["Chemicals", "Syringe", "AntiSeptic",
                                           "MedicalKit", "Reagent", "Centrifuge",
                                           "Microscope", "SampleCleaner", "Fertilizer",
                                           "PollutedAirFilter"]):
            result["subcategory"] = "Medical"
        elif any(kw in item_id for kw in ["Oil", "Canister", "SheetMetal", "Planks",
                                           "Rope", "DuctTape", "Fabric", "Cloth",
                                           "Plastic", "RubberPad", "Seeds", "Roots",
                                           "Explosive", "Fuel", "WaterFilter", "WaterPump",
                                           "IonSputter", "Paint", "Stencil"]):
            result["subcategory"] = "Industrial"
        elif any(kw in item_id for kw in ["Trinket", "BoatModel", "Watch", "Jewelry",
                                           "Statuette", "MusicBox", "MusicAlbum", "Pottery",
                                           "Vase", "Lamp", "Rosary", "CameraLens", "Film",
                                           "NumberPlate", "Toaster", "Projector", "Humidifier",
                                           "Headphones", "PortableTV", "Poster", "PottedPlant",
                                           "PaintedBox", "DartBoard", "GeigerCounter",
                                           "RailwayLantern", "FineWristwatch", "CatBed",
                                           "BicyclePump", "DivingGoggles", "RockSalt",
                                           "CandleHolder", "MajolicaTazza", "BronzeMask",
                                           "SilverTeaspoon", "RedCoral", "Accordion",
                                           "FryingPan", "TrainModel", "Pillow",
                                           "SteeringWheel", "ExodusBook", "ExodusPrototype",
                                           "ArchiveDeskLamp", "BureauDeskLamp", "DeskLamp",
                                           "OldBook", "Parachute", "FootballShoes",
                                           "DeadFlower", "HouseholdCleaner", "TorchGinger",
                                           "TornBlanket", "TatteredClothes",
                                           "CrumpledPlastic", "PlasticTrash"]):
            result["subcategory"] = "Commercial"
        elif any(kw in item_id for kw in ["UtilityKey", "Key", "AccessCard", "Keycard"]):
            result["subcategory"] = "Commercial"
            result["type"] = "Key"
            # Infer map from key name
            if "FrozenTrail" in item_id or "Pendola" in item_id:
                result["maps"] = ["FrozenTrail"]
            elif "BuriedCity" in item_id:
                result["maps"] = ["BuriedCity"]
            elif "Spaceport" in item_id:
                result["maps"] = ["Spaceport"]
            elif "TheDam" in item_id or "Dam" in item_id:
                result["maps"] = ["TheDam"]
            elif "RivenTides" in item_id:
                result["maps"] = ["RivenTides"]

    return result


def simplify_query(auto_desc):
    """Simplify the AutoDescription of a loot table query into readable text.

    Example input:
      " ALL(  ALL( Item.Drop.Category.Area.Electrical,\n Item.Drop.Type.Salvage.Material.Uncommon ),\n  NONE( ... ) )"
    """
    if not auto_desc:
        return "unknown"

    # Extract meaningful tag names, skip Item.Drop prefix
    tags = re.findall(r"Item\.Drop\.([A-Za-z0-9_.]+)", auto_desc)

    # Build a compact description from the positive (ALL/ANY) portion
    # We focus on the first ALL/ANY block
    positive = []
    negative = []

    # Split by NONE to separate positive and negative
    none_match = re.search(r"NONE\(([^)]+)\)", auto_desc)
    all_match = re.search(r"ALL\(\s*(?:ALL\(|ANY\()?\s*([^)]+)", auto_desc)
    any_match = re.search(r"ANY\(\s*([^)]+)\)", auto_desc)

    if all_match:
        block = all_match.group(1)
        positive = re.findall(r"Item\.Drop\.([A-Za-z0-9_.]+)", block)
    elif any_match:
        block = any_match.group(1)
        positive = re.findall(r"Item\.Drop\.([A-Za-z0-9_.]+)", block)

    if not positive:
        positive = tags[:3]  # fallback: first 3 tags

    # Simplify each tag: Category.Area.Electrical -> Electrical, Type.Salvage.Material.Uncommon -> Salvage.Material.Uncommon
    simplified = []
    for t in positive:
        simplified.append(_simplify_tag(t))

    return " + ".join(s for s in simplified if s) if simplified else "all items"


# ---------------------------------------------------------------------------
# Structured query parsing (for item matching)
# ---------------------------------------------------------------------------

def _simplify_tag(tag):
    """Simplify a single tag fragment into a query term.

    Category.Area.Electrical  -> Electrical
    Type.Salvage.Material.Uncommon -> Salvage.Material.Uncommon
    Rarity.02Uncommon -> Uncommon
    Tier.High -> Tier.High
    """
    parts = tag.split(".")
    if parts[0] == "Category" and len(parts) > 2:
        return parts[-1]
    elif parts[0] == "Type" and len(parts) > 1:
        return ".".join(parts[1:])
    elif parts[0] == "Rarity":
        rarity = re.sub(r"^\d+", "", parts[-1])
        return rarity
    elif parts[0] == "Tier":
        return ".".join(parts)
    else:
        return ".".join(parts)


def parse_query_structured(auto_desc):
    """Parse AutoDescription into structured positive and negative terms.

    Returns (positive_terms, negative_terms).

    negative_terms is a list where each element is either:
      - str: a simple exclusion term (item must not match)
      - list[str]: a conjunctive exclusion (item must not match ALL of them)
    """
    if not auto_desc:
        return [], []

    positive = []
    negative = []

    # --- Extract NONE blocks (handle nested parens) ---
    none_regions = []
    idx = 0
    while True:
        pos = auto_desc.find("NONE(", idx)
        if pos == -1:
            break
        # Find matching close paren by counting depth
        depth = 0
        start = pos + 5  # character after "NONE("
        matched = False
        for i in range(start, len(auto_desc)):
            if auto_desc[i] == "(":
                depth += 1
            elif auto_desc[i] == ")":
                if depth == 0:
                    none_regions.append((pos, i + 1))
                    matched = True
                    break
                depth -= 1
        if not matched:
            # Unbalanced -- skip
            break
        idx = pos + 1

    # Extract negative terms from each NONE region
    for rstart, rend in none_regions:
        block = auto_desc[rstart:rend]
        tags = re.findall(r"Item\.Drop\.([A-Za-z0-9_.]+)", block)
        simplified = [_simplify_tag(t) for t in tags]
        simplified = [s for s in simplified if s]

        # Check if this NONE wraps an ALL (conjunctive exclusion)
        inner = block[5:]  # strip "NONE("
        has_inner_all = "ALL(" in inner
        if has_inner_all and len(simplified) > 1:
            negative.append(simplified)  # conjunctive: exclude only when ALL match
        else:
            for s in simplified:
                negative.append(s)  # simple: each term individually

    # --- Extract positive terms (everything outside NONE blocks) ---
    remaining = auto_desc
    for rstart, rend in reversed(none_regions):
        remaining = remaining[:rstart] + remaining[rend:]

    pos_tags = re.findall(r"Item\.Drop\.([A-Za-z0-9_.]+)", remaining)
    for t in pos_tags:
        s = _simplify_tag(t)
        if s:
            positive.append(s)

    return positive, negative


# ---------------------------------------------------------------------------
# Item-to-loot-table matching
# ---------------------------------------------------------------------------

def _type_matches(item_type, query_type):
    """Check if an item's type matches a query type term, handling aliases."""
    if not item_type:
        return False
    if item_type == query_type:
        return True
    aliases = {
        "Material":     {"Material", "CraftingMaterial", "Misc"},
        "Weapon":       {"Weapon", "Rifle", "Pistol", "Shotgun", "SMG"},
        "Healing":      {"Consumable", "Healing"},
        "Recyclables":  {"Recyclables"},
        "Trinket":      {"Trinket"},
    }
    expected = aliases.get(query_type)
    if expected:
        return item_type in expected
    return False


def item_matches_term(item, term):
    """Check if a single query term matches an item."""
    # 1. Exact item reference
    if term.startswith("DA_Item_"):
        return item["id"] == term

    # 2. Tier terms -- requires drop tags
    if term.startswith("Tier."):
        tier_name = term.split(".")[-1]
        for tag in item.get("tags", []):
            if f"Tier.{tier_name}" in tag:
                return True
        return False

    # 3. Dotted path: Category.Type[.Rarity[.Subtype...]]
    if "." in term:
        parts = term.split(".")
        cat = parts[0]
        typ = parts[1] if len(parts) > 1 else None

        # Check for rarity as the third component
        rar = None
        if len(parts) >= 3 and parts[2] in KNOWN_RARITIES:
            rar = parts[2]

        if item.get("category") != cat:
            return False
        if typ and not _type_matches(item.get("type"), typ):
            return False
        if rar and item.get("rarity") != rar:
            return False
        return True

    # 4. Single word
    # Subcategory match
    if item.get("subcategory") == term:
        return True

    # Rarity match (standalone rarity term like "Common")
    if term in KNOWN_RARITIES:
        return item.get("rarity") == term

    # Map match
    if term in KNOWN_MAPS:
        return term in item.get("maps", [])

    # Tag match (for items with datamine data)
    for tag in item.get("tags", []):
        if term in tag:
            return True

    return False


def item_matches_query(item, positive_terms, negative_terms):
    """Check if item matches ALL positive terms and NONE of the negative terms."""
    if not positive_terms:
        return False  # skip empty queries

    # Must match every positive term
    for term in positive_terms:
        if not item_matches_term(item, term):
            return False

    # Must not match any negative term
    for neg in negative_terms:
        if isinstance(neg, list):
            # Conjunctive exclusion: exclude only if ALL terms in the group match
            if all(item_matches_term(item, t) for t in neg):
                return False
        else:
            if item_matches_term(item, neg):
                return False

    return True


def build_found_in(items, table_queries):
    """Add ``foundIn`` arrays to items based on loot table query matching.

    *table_queries* is the internal list returned alongside the display tables
    from ``build_loot_tables()``.
    """
    # Pre-index exact-item entries for fast lookup
    exact_index = defaultdict(list)
    query_entries = []

    for tq in table_queries:
        for entry in tq["entries"]:
            rec = {
                "table": tq["table_id"],
                "stackMin": entry["stackMin"],
                "stackMax": entry["stackMax"],
            }
            if entry.get("exact_item"):
                exact_index[entry["exact_item"]].append(rec)
            else:
                query_entries.append({
                    **rec,
                    "positive": entry.get("positive", []),
                    "negative": entry.get("negative", []),
                })

    found_in_map = defaultdict(list)

    for item in items:
        item_id = item["id"]

        # Exact matches
        if item_id in exact_index:
            found_in_map[item_id].extend(exact_index[item_id])

        # Query matches
        for qe in query_entries:
            if item_matches_query(item, qe["positive"], qe["negative"]):
                found_in_map[item_id].append({
                    "table": qe["table"],
                    "stackMin": qe["stackMin"],
                    "stackMax": qe["stackMax"],
                })

    # Attach to items (deduplicated)
    matched_count = 0
    for item in items:
        matches = found_in_map.get(item["id"], [])
        if matches:
            seen = set()
            deduped = []
            for m in matches:
                key = (m["table"], m["stackMin"], m["stackMax"])
                if key not in seen:
                    seen.add(key)
                    deduped.append(m)
            item["foundIn"] = sorted(deduped, key=lambda x: x["table"])
            matched_count += 1
        else:
            item["foundIn"] = []

    print(f"  foundIn: {matched_count} items matched to at least one loot table")


# ---------------------------------------------------------------------------
# Build DA_Item index: item_name -> file path
# ---------------------------------------------------------------------------

def build_da_item_index():
    """Build a dict mapping DA_Item names (e.g. 'DA_Item_Salvage_Battery') to file paths."""
    index = {}
    for path in DATAMINE.rglob("DA_Item_*.json"):
        name = path.stem
        # Prefer non-Ascended, non-Permutation variants (the base item)
        if name in index:
            existing = str(index[name])
            if "Ascended" in existing or "Permutation" in existing:
                index[name] = path
        else:
            index[name] = path
    return index


# ---------------------------------------------------------------------------
# Step 1: Load and enrich items
# ---------------------------------------------------------------------------

def build_items():
    items_raw = load_json(ITEMS_JSON)
    da_index = build_da_item_index()

    items = []
    enriched_count = 0

    for entry in items_raw:
        # Use the first id as the canonical one
        item_id = entry["ids"][0]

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

        # Try to enrich from datamine
        da_path = da_index.get(item_id)
        if da_path and da_path.exists():
            try:
                da_data = load_json(da_path)
                # Find the ItemDataAsset object
                for obj in da_data:
                    if obj.get("Type") == "ItemDataAsset":
                        props = obj.get("Properties", {})

                        item["weight"] = props.get("Weight")
                        item["maxStack"] = props.get("MaxStackCount")

                        raw_category = props.get("ItemCategory")
                        if raw_category:
                            item["type"] = parse_item_category(raw_category)

                        drop_tags = props.get("DropTags", [])
                        item["tags"] = drop_tags

                        parsed = parse_drop_tags(drop_tags)
                        if parsed["category"]:
                            item["category"] = parsed["category"]
                        if parsed["subcategory"]:
                            item["subcategory"] = parsed["subcategory"]
                        if parsed["type"] and not item["type"]:
                            item["type"] = parsed["type"]
                        if parsed["rarity"]:
                            # Only override if the original is null
                            if not item["rarity"]:
                                item["rarity"] = parsed["rarity"]
                        if parsed["maps"]:
                            item["maps"] = parsed["maps"]

                        item["source"] = "datamine"
                        enriched_count += 1
                        break
            except (json.JSONDecodeError, KeyError, IndexError) as exc:
                print(f"  warning: failed to parse {da_path}: {exc}", file=sys.stderr)

        # For items without datamine data, infer from the ID pattern
        if item["source"] == "items.json":
            inferred = infer_from_id(item_id)
            if inferred["category"] and not item["category"]:
                item["category"] = inferred["category"]
            if inferred["subcategory"] and not item["subcategory"]:
                item["subcategory"] = inferred["subcategory"]
            if inferred["type"] and not item["type"]:
                item["type"] = inferred["type"]
            if inferred["maps"] and not item["maps"]:
                item["maps"] = inferred["maps"]

        items.append(item)

    inferred_count = sum(1 for i in items if i["source"] == "items.json" and i["category"])
    print(f"  items: {len(items)} total, {enriched_count} enriched from datamine, {inferred_count} inferred from ID")
    return items


# ---------------------------------------------------------------------------
# Step 2: Build container data from BP_SocketContainer_*Dynamic* files
# ---------------------------------------------------------------------------

def build_containers():
    containers = {}

    # Search both loot/ and assets/ directories for dynamic containers
    search_dirs = [DATAMINE / "loot", DATAMINE / "assets"]
    for search_dir in search_dirs:
        if not search_dir.exists():
            continue
        for path in search_dir.rglob("BP_SocketContainer_*Dynamic*.json"):
            try:
                data = load_json(path)
            except (json.JSONDecodeError, OSError) as exc:
                print(f"  warning: failed to parse {path}: {exc}", file=sys.stderr)
                continue

            for obj in data:
                if obj.get("Type") != "ItemContainerComponent":
                    continue
                props = obj.get("Properties", {})
                dlt = props.get("DynamicLootType", {})
                tag_name = dlt.get("TagName", "")
                if not tag_name:
                    continue

                # Extract container short id from the tag: Loot.Container.WeaponCase -> WeaponCase
                short_id = tag_name.replace("Loot.Container.", "")

                # Skip duplicates (we might see same container in loot/ and assets/)
                if short_id in containers:
                    continue

                # Parse slot weights
                stacks = props.get("StaticLootSpawnTargetStacks", [])
                slots = []
                if stacks:
                    total_weight = sum(s.get("Weight", 0) for s in stacks)
                    for s in stacks:
                        weight = s.get("Weight", 0)
                        prob = round(weight / total_weight, 3) if total_weight > 0 else 0
                        slots.append({
                            "count": s.get("Target", 0),
                            "probability": prob,
                        })

                # Look up human-readable name
                name = CONTAINER_NAMES.get(short_id, {
                    "en": short_id.replace(".", " "),
                    "pl": short_id.replace(".", " "),
                })

                container_tags = props.get("ContainerTags", [])

                # Look up thumbnail
                thumb = CONTAINER_THUMBS.get(short_id)

                entry = {
                    "id": short_id,
                    "name": name,
                    "dynamicLootType": tag_name,
                    "slots": slots,
                    "containerTags": container_tags,
                    "lootTableKnown": False,
                    "notes": "server-side",
                }
                if thumb:
                    entry["thumb"] = thumb

                containers[short_id] = entry

    for ec in EXTRA_CONTAINERS:
        if ec["id"] not in containers:
            thumb = CONTAINER_THUMBS.get(ec["id"])
            entry = {
                "id": ec["id"],
                "name": ec["name"],
                "dynamicLootType": ec["dynamicLootType"],
                "slots": [],
                "containerTags": [],
                "lootTableKnown": False,
                "notes": "server-side",
            }
            if thumb:
                entry["thumb"] = thumb
            containers[ec["id"]] = entry

    result = sorted(containers.values(), key=lambda c: c["id"])
    thumbed = sum(1 for c in result if c.get("thumb"))
    print(f"  containers: {len(result)} dynamic container types found, {thumbed} with thumbnails")
    return result


# ---------------------------------------------------------------------------
# Step 3: Build loot table summaries
# ---------------------------------------------------------------------------

def build_loot_tables():
    """Build loot table display entries and structured query data for matching.

    Returns ``(tables, table_queries)`` where *tables* goes into the JSON
    output and *table_queries* is used internally by ``build_found_in()``.
    """
    tables = []
    table_queries = []

    for path in sorted(DATAMINE.rglob("StaticValueLootTable_*.json")):
        try:
            data = load_json(path)
        except (json.JSONDecodeError, OSError) as exc:
            print(f"  warning: failed to parse {path}: {exc}", file=sys.stderr)
            continue

        for obj in data:
            if obj.get("Type") != "StaticValueLootTableDataAsset":
                continue
            name = obj.get("Name", path.stem)
            props = obj.get("Properties", {})
            entries_raw = props.get("Entries", [])

            entries = []
            q_entries = []

            for e in entries_raw:
                iq = e.get("ItemQuery", {})
                query_type = iq.get("ItemQueryType", "")
                query_desc = ""
                exact_item = None
                positive_terms = []
                negative_terms = []

                if "::Query" in query_type:
                    inner = iq.get("ItemQuery", {})
                    auto_desc = inner.get("AutoDescription", "")
                    query_desc = simplify_query(auto_desc)
                    positive_terms, negative_terms = parse_query_structured(auto_desc)
                elif "::Exact" in query_type:
                    exact = iq.get("ExactItem")
                    if exact:
                        obj_name = exact.get("ObjectName", "")
                        match = re.search(r"'([^']+)'", obj_name)
                        exact_item = match.group(1) if match else obj_name
                        query_desc = exact_item

                stack = e.get("StackSize", {})
                stack_min = stack.get("min", 1)
                stack_max = stack.get("max", 1)

                quality = e.get("QualityLevel", -1)

                entry = {
                    "query": query_desc,
                    "stackMin": stack_min,
                    "stackMax": stack_max,
                }
                if exact_item:
                    entry["exactItem"] = exact_item
                if quality >= 0:
                    entry["qualityLevel"] = quality

                entries.append(entry)
                q_entries.append({
                    "positive": positive_terms,
                    "negative": negative_terms,
                    "stackMin": stack_min,
                    "stackMax": stack_max,
                    "exact_item": exact_item,
                })

            if entries:
                tables.append({
                    "id": name,
                    "entryCount": len(entries),
                    "entries": entries,
                })
                table_queries.append({
                    "table_id": name,
                    "entries": q_entries,
                })

    # Deduplicate by id (same table may appear in loot/ and loot_test/)
    seen = {}
    seen_q = {}
    for t, q in zip(tables, table_queries):
        if t["id"] not in seen:
            seen[t["id"]] = t
            seen_q[t["id"]] = q

    result = sorted(seen.values(), key=lambda t: t["id"])
    result_q = [seen_q[t["id"]] for t in result]

    print(f"  loot tables: {len(result)} tables found")
    return result, result_q


# ---------------------------------------------------------------------------
# Step 4: Map DA_LootContainer -> loot table associations
# ---------------------------------------------------------------------------

def build_loot_container_map():
    """Scan DA_LootContainer_*.json files for container -> table associations.

    Returns a dict of container_tag -> list of associated loot table references.
    """
    associations = {}

    for path in DATAMINE.rglob("DA_LootContainer_*.json"):
        try:
            data = load_json(path)
        except (json.JSONDecodeError, OSError) as exc:
            print(f"  warning: failed to parse {path}: {exc}", file=sys.stderr)
            continue

        for obj in data:
            if obj.get("Type") != "LootContainerDataAsset":
                continue
            props = obj.get("Properties", {})
            container_tag = props.get("LootContainerTag", {}).get("TagName", "")
            if not container_tag:
                continue

            # Look for loot table references in the properties
            loot_table_ref = props.get("ValueLootTable", {})
            if loot_table_ref:
                obj_name = loot_table_ref.get("ObjectName", "")
                match = re.search(r"'([^']+)'", obj_name)
                table_name = match.group(1) if match else obj_name
                if container_tag not in associations:
                    associations[container_tag] = []
                associations[container_tag].append(table_name)

    print(f"  loot container associations: {len(associations)} containers mapped")
    return associations


# ---------------------------------------------------------------------------
# Step 5: Build static container families
# ---------------------------------------------------------------------------

def _find_family_thumb(family_name):
    """Find a representative thumbnail for a static container family."""
    search_terms = _FAMILY_THUMB_PATTERNS.get(family_name, [family_name])

    if not THUMBS_DIR.exists():
        return None

    # Prefer non-dynamic thumbs; fall back to dynamic if none found
    all_thumbs = sorted(f.name for f in THUMBS_DIR.iterdir()
                        if f.suffix == ".webp" and "BP_SocketContainer" in f.name)
    static_thumbs = [n for n in all_thumbs if "Dynamic" not in n]

    for term in search_terms:
        for name in static_thumbs:
            if term in name:
                return name
    # Fallback: allow dynamic thumbs
    for term in search_terms:
        for name in all_thumbs:
            if term in name:
                return name
    return None


def build_static_containers():
    """Group DA_LootContainer files into families by their tag prefix."""
    families = defaultdict(lambda: {
        "containers": set(),
        "tags": set(),
    })

    for path in DATAMINE.rglob("DA_LootContainer_*.json"):
        try:
            data = load_json(path)
        except (json.JSONDecodeError, OSError) as exc:
            continue

        for obj in data:
            if obj.get("Type") != "LootContainerDataAsset":
                continue
            props = obj.get("Properties", {})
            tag = props.get("LootContainerTag", {}).get("TagName", "")
            if not tag:
                continue

            # Extract family from tag: Socket.LootContainer.Family.SubType...
            # Handle the typo in the data: "Socket.LootCOntainer"
            prefix = tag.replace("Socket.LootContainer.", "").replace("Socket.LootCOntainer.", "")
            parts = prefix.split(".")
            family = parts[0] if parts else "Unknown"
            container_name = obj.get("Name", "")

            families[family]["tags"].add(tag)
            families[family]["containers"].add(container_name)

    result = []
    for family_name in sorted(families):
        f = families[family_name]
        associated_tables = FAMILY_TABLE_HEURISTIC.get(family_name, [])
        thumb = _find_family_thumb(family_name)
        instance_count = len(f["tags"])  # unique tags = unique container slots

        entry = {
            "id": f"static.{family_name}",
            "family": family_name,
            "type": "static",
            "name": {
                "en": f"{family_name} Containers",
                "pl": f"Kontenery: {family_name}",
            },
            "instanceCount": instance_count,
            "exampleContainers": sorted(f["containers"])[:5],
            "associatedTables": associated_tables,
        }
        if thumb:
            entry["thumb"] = thumb

        result.append(entry)

    total_instances = sum(len(f["tags"]) for f in families.values())
    print(f"  static containers: {len(result)} families ({total_instances} instances)")
    return result


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def main():
    print(f"Datamine output: {DATAMINE}")
    if not DATAMINE.exists():
        print(f"ERROR: datamine output directory not found: {DATAMINE}", file=sys.stderr)
        sys.exit(1)
    if not ITEMS_JSON.exists():
        print(f"ERROR: items.json not found: {ITEMS_JSON}", file=sys.stderr)
        sys.exit(1)

    print("Building encyclopedia data...")

    print("Step 1: Items")
    items = build_items()

    print("Step 2: Dynamic containers")
    containers = build_containers()

    print("Step 3: Loot tables")
    loot_tables, table_queries = build_loot_tables()

    print("Step 4: Loot container associations")
    container_assoc = build_loot_container_map()

    print("Step 5: Static container families")
    static_containers = build_static_containers()

    print("Step 6: Item -> loot table reverse mapping")
    build_found_in(items, table_queries)

    # Enrich dynamic containers with any loot table associations found
    if container_assoc:
        for c in containers:
            tag = c.get("dynamicLootType", "")
            if tag in container_assoc:
                c["lootTableKnown"] = True
                c["lootTables"] = container_assoc[tag]
                c["notes"] = "datamine"

    encyclopedia = {
        "items": items,
        "containers": containers,
        "staticContainers": static_containers,
        "lootTables": loot_tables,
        "meta": {
            "exportedAt": datetime.now(timezone.utc).isoformat(),
            "itemCount": len(items),
            "containerCount": len(containers),
            "staticContainerFamilyCount": len(static_containers),
            "lootTableCount": len(loot_tables),
            "datamineDir": str(DATAMINE),
        },
    }

    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(encyclopedia, f, ensure_ascii=False, indent=2)

    size_kb = OUT_JSON.stat().st_size / 1024
    print(f"\nWrote {OUT_JSON} ({size_kb:.1f} KB)")
    print(f"  {len(items)} items, {len(containers)} dynamic containers, "
          f"{len(static_containers)} static families, {len(loot_tables)} loot tables")
    items_with_found_in = sum(1 for i in items if i.get("foundIn"))
    print(f"  {items_with_found_in} items have foundIn data")


if __name__ == "__main__":
    main()
