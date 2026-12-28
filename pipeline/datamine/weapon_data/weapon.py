"""Jedna broń: folder blueprintu -> wpis w gamedata.json."""
import math
from pathlib import Path

from .amps import amps
from .exports import defaults, display_name, first_properties, known, ref_path, rounded
from .handling import dispersion, falloff, recoil
from .levels import levels

# UWeaponItem AS class default (StaticJIT, nie w plikach); 0.000992 daje 1009 strzałów (wiki/blog)
CLASS_BURN = 0.000992


def quality_set_path(folder: Path, props: dict) -> Path | None:
    """Zestaw jakości broni: własny albo wskazany w blueprincie."""
    own = folder / f"BP_WeaponQualitySet_{folder.name}.json"
    path = own if own.exists() else ref_path(props.get("FixedWeaponQuailitySet"))
    return path if path and path.exists() else None


def durability(props: dict, quality_set: dict) -> dict:
    """Zużycie na strzał i liczba strzałów do zepsucia na poziomach: pełny pasek (1.0) / zużycie; wiki zaokrągla w górę."""
    steps = quality_set.get("Durability Burn Rate Modifier Set") or [0.0]
    burn = props.get("BaseBurnRate")
    if burn is None and steps != [0.0]:
        burn = CLASS_BURN
    if not burn:
        return {"burnEstimated": False}
    rates = [burn * (1 + x) for x in steps]
    return {"burn": [rounded(x, 6) for x in rates], "shots": [math.ceil(1 / x - 1e-9) for x in rates],
            "burnEstimated": "BaseBurnRate" not in props}


def pellets(props: dict) -> int | None:
    multi = props.get("MultiShot")
    return (multi if isinstance(multi, dict) else props).get("ProjectilesPerShot")


def amp_base(props: dict, item: dict, disp: dict | None) -> dict:
    """Wartości bazowe, od których liczą się procenty amplifikacji."""
    spread = disp or {}
    return {"FireRate": props.get("BaseFireRate"), "CriticalDamageMultiplier": props.get("CriticalDamageMultiplier"),
            "ZoomDispersionScale": spread.get("ads"), "FireDispersionGain": spread.get("gain"),
            "FireDispersionMax": spread.get("max"), "DispersionRecoverySpeed": spread.get("rec"),
            "EquipTime": item.get("EquipTime"), "UnequipTime": item.get("UnequipTime")}


def weapon(folder: Path) -> tuple[str, dict] | None:
    """(nazwa, dane); None, gdy folder nie jest bronią."""
    blueprint = folder / f"BP_Item_{folder.name}.json"
    if not blueprint.exists():
        return None
    props, name = defaults(blueprint), display_name(folder, folder.name)
    if not name or ("BaseBurnRate" not in props and "BasePhysicalDamage" not in props):
        return None
    set_path = quality_set_path(folder, props)
    quality_set = defaults(set_path) if set_path else {}
    item = first_properties(folder / f"DA_Item_{folder.name}.json")
    disp = dispersion(first_properties(ref_path(props.get("DispersionProfile"))))
    return name, known({
        "id": folder.name,
        "damage": props.get("BasePhysicalDamage"),
        "rpm": props.get("BaseFireRate"),
        "mag": props.get("BaseClipSize"),
        "reload": props.get("BaseReloadTime"),
        # przeładowanie nabój po naboju: BaseReloadTime to wtedy nie cały czas przeładowania
        "loop": bool(props.get("bLoopingReloads")),
        "headshot": props.get("CriticalDamageMultiplier"),
        "burst": props.get("BurstSize"),
        "pellets": pellets(props),
        "arcArmor": props.get("AiArmorDamageMultiplier"),
        "arcWeak": props.get("AIWeakSpotDamageMultiplier"),
        **durability(props, quality_set),
        "falloff": falloff(ref_path(props.get("DamageFalloff"))),
        "equip": item.get("EquipTime"),
        "unequip": item.get("UnequipTime"),
        "weight": item.get("Weight"),
        "recoil": recoil(first_properties(ref_path(props.get("RecoilProfile")))),
        "disp": disp,
        "lv": levels(props, set_path, quality_set, disp),
        "amps": amps(folder, amp_base(props, item, disp)) or None,
    })
