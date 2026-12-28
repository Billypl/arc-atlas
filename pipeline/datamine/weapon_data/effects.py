"""Linie opisu efektów w stylu gry („25% Reduced Vertical Recoil”): czytanie i układanie z operacji w kodzie."""
import re

# statystyka modyfikatora -> nazwa efektu jak w opisach gry (ST_ItemStats_Modifiers)
FX_NAME = {
    "PhysicalDamage": "Base Damage", "FireRate": "Fire Rate", "ClipSize": "Magazine Size",
    "HorizontalRecoil": "Horizontal Recoil", "VerticalRecoil": "Vertical Recoil",
    "FireDispersionMax": "Max Shot Dispersion", "FireDispersionGain": "Per-Shot Dispersion",
    "BaseDispersion": "Base Dispersion", "ZoomDispersionScale": "ADS Dispersion", "ZoomSpeed": "ADS Speed",
    "ZoomRecoilGainMultiplier": "ADS Recoil", "DispersionRecoverySpeed": "Dispersion Recovery Time",
    "RecoilRecoveryTime": "Recoil Recovery Duration", "LaunchSpeed": "Bullet Velocity",
    "CriticalDamageMultiplier": "Headshot Damage Multiplier", "EquipTime": "Equip Time", "UnequipTime": "Unequip Time",
    "LoopingReloadAmount": "Bullets Loaded at a time", "TaggingTime": "Tracking Duration", "BurstSize": "Projectiles in Burst",
    "CooldownTime": "Burst Cooldown", "ReloadTime": "Reload Time", "FalloffDistance": "Distance Until Damage Falloff",
    "AIWeakSpotDamageMultiplier": "Damage vs ARC Weak Points", "PlayerArmorDamageBonus": "Damage vs Raider Shields",
    "VelocityDispersionMax": "Movement Dispersion",
}
# Odwrócony znak. FalloffDistance: mnożnik odległości w krzywej, mniejszy = spadek obrażeń dalej (Extended Barrel −5% = „5% Increased”)
FX_INV = {"FalloffDistance"}
FX_FLAT = {"ClipSize", "PhysicalDamage", "LoopingReloadAmount", "BurstSize"}
FX_SEC = {"TaggingTime", "CooldownTime", "ReloadTime"}
# Różne zapisy tej samej statystyki w opisach.
SAME_STAT = {
    "projectile velocity": "bullet velocity", "shells loaded": "bullets loaded",
    "max projectiles in burst": "projectiles in burst", "projectile damage": "base damage",
}


def norm_stat(name: str) -> str:
    name = re.sub(r"\s*\(.*?\)", "", name.lower())
    for written, usual in SAME_STAT.items():
        name = name.replace(written, usual)
    return name.strip()


def parse_line(line: str) -> tuple[str, float, str] | None:
    """(statystyka, wartość ze znakiem, jednostka „%”|„”|„s”) z linii opisu."""
    m = re.match(r"^\+?([\d.]+)%\s+(Increased|Reduced)\s+(.+)$", line)
    if m:
        return norm_stat(m.group(3)), float(m.group(1)) * (1 if m.group(2) == "Increased" else -1), "%"
    m = re.match(r"^([+-])\s?([\d.]+)(s|/s)?\s+(.+)$", line)
    if m:
        return norm_stat(m.group(4)), float(m.group(2)) * (1 if m.group(1) == "+" else -1), m.group(3) or ""
    return None


def percent_line(percent: float, name: str) -> str:
    return f"{abs(percent):g}% {'Increased' if percent > 0 else 'Reduced'} {name}"


def fx_line(stat: str, op: str, x: float, base: dict) -> str | None:
    """Operacja z kodu jako linia opisu w stylu gry (procent, gdy da się go policzyć)."""
    name = FX_NAME.get(stat)
    if not name:
        return None
    if op != "Add":
        share = x - 1 if op == "Multiply" else x
        return percent_line((-share if stat in FX_INV else share) * 100, "Projectile Damage" if stat == "PhysicalDamage" else name)
    # Add: jednostki płaskie, sekundy albo procent względem bazy broni
    if stat in FX_SEC:
        return f"{x:+g}s {name}"
    if stat not in FX_FLAT and base.get(stat):
        return percent_line(round(x / base[stat] * 100, 1), name)
    return f"{x:+g} {name}"
