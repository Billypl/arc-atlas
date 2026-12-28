"""What an item is: from its drop tags, or from its id when the export has no file for it."""
import re
from dataclasses import dataclass


def after(parts: list[str], word: str) -> list[str]:
    """The parts that follow `word`."""
    return parts[parts.index(word) + 1:] if word in parts else []


def parse_drop_tags(tags: list[str]) -> dict:
    """{category, subcategory, type, rarity, maps} from the DropTags list.

    Tags look like:
      Item.Drop.Type.Salvage.Material.Rare
      Item.Drop.Category.Area.Electrical
      Item.Drop.Category.Map.FrozenTrail
      Item.Drop.Type.Equipment.Weapon.Firearm.LightAmmo
      Item.Drop.Rarity.02Uncommon
      Item.Drop.Tier.Mid
    """
    result = {"category": None, "subcategory": None, "type": None, "rarity": None, "maps": []}
    for tag in tags:
        parts = tag.split(".")
        in_category = "Category" in parts
        area, only_map, kind, rarity = (after(parts, word) for word in ("Area", "Map", "Type", "Rarity"))
        if in_category and area:
            result["subcategory"] = area[0]
        if in_category and only_map:
            result["maps"].append(only_map[0])
        if kind:
            result["category"] = kind[0]
        if len(kind) > 1:
            result["type"] = kind[1]
        if rarity:
            result["rarity"] = re.sub(r"^\d+", "", rarity[0])  # 02Uncommon
    return result


def parse_item_category(raw: str | None) -> str | None:
    """EItemCategory::Misc -> Misc"""
    return raw.split("::")[-1] if raw else raw


@dataclass(frozen=True)
class Rule:
    """An item whose id has one of the words gets the fields; `then` refines it."""
    words: tuple[str, ...]
    fields: dict
    then: tuple["Rule", ...] = ()


ELECTRICAL = (
    "Battery", "Electrical", "Wires", "Circuit", "Processor", "Radio", "Magnet", "Power", "Sensor", "Speaker", "Frequency",
    "Signal", "Spectr", "Telemetry", "Rotary", "Voltage", "RemoteControl", "Charger", "Flashlight", "Scanner",
    "FriedMotherboard", "AlarmClock", "GuidanceSystem")
MECHANICAL = (
    "GunParts", "Gun", "Motor", "Spring", "Bolts", "Gear", "RustedTools", "Metal", "Bracket", "Rubber", "Coolant", "Pump",
    "Thruster", "Accelerator", "Magnetron", "FlowController", "CoolingCoil", "CoolingFan", "ShotgunParts", "Weapon", "Mod",
    "MechanicalComponents", "BrokenARC", "DamagedHeatSink", "Thermostat", "Handcuffs", "RiotShield", "Baton", "TacticalWest",
    "Taser")
MEDICAL = (
    "Chemicals", "Syringe", "AntiSeptic", "MedicalKit", "Reagent", "Centrifuge", "Microscope", "SampleCleaner", "Fertilizer",
    "PollutedAirFilter")
INDUSTRIAL = (
    "Oil", "Canister", "SheetMetal", "Planks", "Rope", "DuctTape", "Fabric", "Cloth", "Plastic", "RubberPad", "Seeds", "Roots",
    "Explosive", "Fuel", "WaterFilter", "WaterPump", "IonSputter", "Paint", "Stencil")
COMMERCIAL = (
    "Trinket", "BoatModel", "Watch", "Jewelry", "Statuette", "MusicBox", "MusicAlbum", "Pottery", "Vase", "Lamp", "Rosary",
    "CameraLens", "Film", "NumberPlate", "Toaster", "Projector", "Humidifier", "Headphones", "PortableTV", "Poster",
    "PottedPlant", "PaintedBox", "DartBoard", "GeigerCounter", "RailwayLantern", "FineWristwatch", "CatBed", "BicyclePump",
    "DivingGoggles", "RockSalt", "CandleHolder", "MajolicaTazza", "BronzeMask", "SilverTeaspoon", "RedCoral", "Accordion",
    "FryingPan", "TrainModel", "Pillow", "SteeringWheel", "ExodusBook", "ExodusPrototype", "ArchiveDeskLamp",
    "BureauDeskLamp", "DeskLamp", "OldBook", "Parachute", "FootballShoes", "DeadFlower", "HouseholdCleaner", "TorchGinger",
    "TornBlanket", "TatteredClothes", "CrumpledPlastic", "PlasticTrash")

KEY_MAPS = (
    Rule(("FrozenTrail", "Pendola"), {"maps": ["FrozenTrail"]}),
    Rule(("BuriedCity",), {"maps": ["BuriedCity"]}),
    Rule(("Spaceport",), {"maps": ["Spaceport"]}),
    Rule(("Dam",), {"maps": ["TheDam"]}),
    Rule(("RivenTides",), {"maps": ["RivenTides"]}),
)
MATERIALS = (
    Rule(("_ARC_", "_Baron_", "_Arc"), {"subcategory": "ARC"}),
    Rule(("_Junk_",), {"subcategory": "Commercial"}),
    Rule(("GunParts",), {"subcategory": "Mechanical"}),
)
FROZEN_TRAIL = (
    Rule(("Mechanical",), {"subcategory": "Mechanical"}),
    Rule(("Tech",), {"subcategory": "Electrical"}),
    Rule(("Mat",), {"subcategory": "Industrial"}),
    Rule(("Key", "Observatory", "Station", "Village", "RailYard"), {"subcategory": "Commercial", "type": "Key"}),
)
SALVAGE = (
    Rule(ELECTRICAL, {"subcategory": "Electrical"}),
    Rule(MECHANICAL, {"subcategory": "Mechanical"}),
    Rule(MEDICAL, {"subcategory": "Medical"}),
    Rule(INDUSTRIAL, {"subcategory": "Industrial"}),
    Rule(COMMERCIAL, {"subcategory": "Commercial"}),
    Rule(("Key", "AccessCard"), {"subcategory": "Commercial", "type": "Key"}, KEY_MAPS),
)
# the first rule that fits decides
ID_RULES = (
    Rule(("_Salvage_Trinket_",), {"category": "Salvage", "type": "Trinket"}),
    Rule(("_Salvage_Mat_",), {"category": "Salvage", "type": "CraftingMaterial"}, MATERIALS),
    Rule(("_FrozenTrail",), {"category": "Salvage", "maps": ["FrozenTrail"]}, FROZEN_TRAIL),
    Rule(("_Salvage_Event_",), {"category": "Salvage", "type": "Event"}),
    Rule(("_Consumable_",), {"category": "Consumable", "subcategory": "Nature"}),
    Rule(("_HealingHoT_", "_HealthPack_", "_HealthSpray"), {"category": "Equipment", "subcategory": "Medical", "type": "Consumable"}),
    Rule(("_Defibrillator",), {"category": "Equipment", "subcategory": "Medical"}),
    Rule(("_AdrenalinShot",), {"category": "Equipment", "subcategory": "Medical", "type": "Consumable"}),
    Rule(("_Armorpack", "_IntegratedShield"), {"category": "Equipment", "type": "Shield"}),
    Rule(("_SprayCan_", "_Throwable_"), {"category": "Equipment", "type": "Throwable"}),
    Rule(("_Salvage_",), {"category": "Salvage", "type": "Material"}, SALVAGE),
)


def infer_from_id(item_id: str) -> dict:
    """{category, subcategory, type, maps} guessed from the words in the item id"""
    result = {"category": None, "subcategory": None, "type": None, "maps": []}
    rules = ID_RULES
    while rules:
        rule = next((r for r in rules if any(word in item_id for word in r.words)), None)
        if not rule:
            break
        result.update(rule.fields)
        rules = rule.then
    return result
