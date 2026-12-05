#!/usr/bin/env python3
"""Składa gamedata.json z eksportu CUE4Parse (tools/datamine/out).

Najpierw: cd tools/datamine && dotnet run -- json '<wzorzec>' (patrz README.md).
Wynik: <repo>/gamedata.json, który fetch_data.py dokłada do data.json.
"""
import json
import math
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE / "out"
CONTENT = OUT / "PioneerGame" / "Content"
ITEMS = CONTENT / "Pioneer" / "Items"


def load(path: Path) -> list:
    return json.loads(path.read_text(encoding="utf-8"))


def game_path(obj_path: str) -> Path | None:
    """/Game/Pioneer/X/Y.1 -> out/PioneerGame/Content/Pioneer/X/Y.json"""
    if not obj_path.startswith("/Game/"):
        return None
    p = re.sub(r"\.\d+$", "", obj_path[len("/Game/"):])
    return CONTENT / (p + ".json")


def defaults(path: Path) -> dict:
    """Właściwości domyślnego obiektu blueprintu razem z odziedziczonymi (rodzic nadpisywany przez dziecko)."""
    chain, cur = [], path
    while cur and cur.exists():
        exp = load(cur)
        d = next((e for e in exp if e.get("Name", "").startswith("Default__")), None)
        if not d:
            break
        chain.append(d.get("Properties") or {})
        cur = game_path((d.get("Template") or {}).get("ObjectPath", ""))
    out: dict = {}
    for props in reversed(chain):
        out.update(props)
    return out


def find_text(obj, key: str):
    if isinstance(obj, dict):
        v = obj.get(key)
        if isinstance(v, dict) and "SourceString" in v:
            return v["SourceString"]
        for x in obj.values():
            r = find_text(x, key)
            if r:
                return r
    elif isinstance(obj, list):
        for x in obj:
            r = find_text(x, key)
            if r:
                return r
    return None


def display_name(folder: Path, wid: str) -> str | None:
    for f in [folder / f"DA_UIMetaData_{wid}.json", *folder.glob("DA_UIMetaData_*.json")]:
        if f.exists():
            n = find_text(load(f), "ItemName")
            if n:
                return n
    return None


def curve(path: Path | None) -> list | None:
    if not path or not path.exists():
        return None
    for e in load(path):
        keys = ((e.get("Properties") or {}).get("FloatCurve") or {}).get("Keys")
        if keys:
            # czas w cm (jednostki UE) -> metry
            return [[round(k["Time"] / 100, 2), round(k["Value"], 3)] for k in keys]
    return None


def r(x, n=4):
    return None if x is None else round(x, n)


def weapon(folder: Path) -> tuple[str, dict] | None:
    wid = folder.name
    bp = folder / f"BP_Item_{wid}.json"
    if not bp.exists():
        return None
    p = defaults(bp)
    if "BaseBurnRate" not in p and "BasePhysicalDamage" not in p:
        return None
    name = display_name(folder, wid)
    if not name:
        return None
    qs = folder / f"BP_WeaponQualitySet_{wid}.json"
    q = defaults(qs) if qs.exists() else {}
    burn_set = q.get("Durability Burn Rate Modifier Set") or [0.0]
    reload_set = q.get("Reload Time Modifier Set")
    burn = p.get("BaseBurnRate")
    item = {}
    da = folder / f"DA_Item_{wid}.json"
    if da.exists():
        item = next((e.get("Properties") or {} for e in load(da) if e.get("Properties")), {})
    out = {
        "id": wid,
        "damage": p.get("BasePhysicalDamage"),
        "rpm": p.get("BaseFireRate"),
        "mag": p.get("BaseClipSize"),
        "reload": p.get("BaseReloadTime"),
        # przeładowanie nabój po naboju: BaseReloadTime to wtedy nie cały czas przeładowania
        "loop": bool(p.get("bLoopingReloads")),
        "reloadLv": [r(p["BaseReloadTime"] + x, 3) for x in reload_set] if reload_set and p.get("BaseReloadTime") is not None else None,
        "headshot": p.get("CriticalDamageMultiplier"),
        "burst": p.get("BurstSize"),
        "pellets": (p.get("MultiShot") or {}).get("ProjectilesPerShot") if isinstance(p.get("MultiShot"), dict) else p.get("ProjectilesPerShot"),
        "arcArmor": p.get("AiArmorDamageMultiplier"),
        "burn": [r(burn * (1 + x), 6) for x in burn_set] if burn else None,
        # liczba strzałów do zepsucia: pełny pasek (1.0) / zużycie na strzał; wiki zaokrągla w górę
        "shots": [math.ceil(1 / (burn * (1 + x)) - 1e-9) for x in burn_set] if burn else None,
        "falloff": curve(game_path((p.get("DamageFalloff") or {}).get("ObjectPath", ""))),
        "equip": item.get("EquipTime"),
        "unequip": item.get("UnequipTime"),
        "weight": item.get("Weight"),
    }
    return name, {k: v for k, v in out.items() if v is not None}


def mods() -> dict:
    res = {}
    for bp in sorted((ITEMS / "WeaponMod").glob("*/BP_Item_*.json")):
        p = defaults(bp)
        md = p.get("ModData") or {}
        name = display_name(bp.parent, bp.parent.name)
        if not name or not md:
            continue
        delta = {k: v for k, v in (md.get("BakedModifiersDelta") or {}).items() if isinstance(v, dict) and k != "FiringModeOverride"}
        res[name] = {"id": bp.parent.name, "mods": delta, "visual": md.get("VisualStatModifiers") or {}}
    return res


def main() -> int:
    if not ITEMS.exists():
        print("brak eksportu: uruchom najpierw `dotnet run -- json ...` (README.md)", file=sys.stderr)
        return 1
    weapons = {}
    for group in ("Firearms", "Launchers"):
        for folder in sorted((ITEMS / group).iterdir()):
            w = weapon(folder) if folder.is_dir() else None
            if w:
                weapons[w[0]] = w[1]
    usmap = next((HERE / "keys").glob("*.usmap"), None)
    ver = (HERE / "keys" / "VERSION").read_text().strip() if (HERE / "keys" / "VERSION").exists() else (usmap.stem if usmap else "?")
    data = {"version": ver, "weapons": weapons, "mods": mods()}
    dst = HERE.parent.parent / "gamedata.json"
    dst.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{dst}: {len(weapons)} weapons, {len(data['mods'])} mods ({ver})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
