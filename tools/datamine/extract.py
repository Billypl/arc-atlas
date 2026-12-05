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


def load_ref(ref) -> dict:
    """Właściwości zasobu danych wskazanego przez ObjectPath (DA_RecoilProfile_*, DA_DispersionState_*)."""
    path = game_path((ref or {}).get("ObjectPath", ""))
    if not path or not path.exists():
        return {}
    return next((e.get("Properties") for e in load(path) if e.get("Properties")), {}) or {}


def keys(c) -> list:
    return ((c or {}).get("EditorCurveData") or {}).get("Keys") or []


def recoil(prof: dict) -> dict | None:
    """Krzywe odrzutu: czas = numer strzału, wartość = skumulowany kąt (°). Pionowo rośnie, poziomo się waha."""
    p = prof.get("Profile") or {}
    pitch, yaw = keys(p.get("RecoilCurvePitch")), keys(p.get("RecoilCurveYaw"))
    if not pitch:
        return None
    last = pitch[-1]
    out = {
        "v": round(last["Value"], 2),
        "n": max(1, round(last["Time"])),
        "h": round(max((abs(k["Value"]) for k in yaw), default=0), 2),
        "ads": r(p.get("AdsGainMultiplier"), 2),
    }
    return {k: v for k, v in out.items() if v is not None}


def dispersion(prof: dict) -> dict | None:
    """Rozrzut w stopniach: z biodra w różnych postawach, przyrost na strzał, maksimum, powrót (°/s)."""
    s = prof.get("Settings") or {}
    if not s:
        return None
    st = lambda k: r((s.get(k) or {}).get("Dispersion"), 2)
    gain = [k["Value"] for k in keys(s.get("FireDispersionGainPattern"))]
    out = {
        "stand": st("Standing"), "crouch": st("Crouching"), "move": st("StandMoving"), "sprint": st("Sprinting"),
        # celowanie: rozrzut × skala (ustawienie postawy nadpisuje ogólne)
        "ads": r((s.get("Standing") or {}).get("ZoomDispersionScale", s.get("ZoomDispersionScale")), 2),
        "gain": r(max(gain), 2) if gain else None,
        "max": r(s.get("MaxDispersion"), 2),
        "rec": r(s.get("RecoverySpeed"), 2),
    }
    return {k: v for k, v in out.items() if v is not None}


# zestawy modyfikatorów jakości (poziomy I–IV); wartości bazowe w BP_Item to zwykle poziom II
SETS = {
    "Fire Rate Modifier Set": "rpm",
    "Clip Size Modifier Set": "mag",
    "Reload Time Modifier Set": "reload",
    "Reload Speed Modifier Set": "reloadSpd",
    "Horizontal Recoil Modifier Set": "hrecoil",
    "Fire Dispersion Gain Modifier Set": "dispGain",
    "Fire Dispersion Max Modifier Set": "dispMax",
    "Dispersion Recovery Modifier Set": "dispRec",
    "Cooldown Modifier Set": "cooldown",
    "Cooldown Time Modifier Set": "cooldown",
}


def levels(p: dict, q: dict) -> dict | None:
    """Wartości na poziomach I–IV z zestawów jakości.

    Szybkostrzelność: liczby ≥ 1 to RPM do dodania (Renegade 60 ± 15 = 45/60/75/90 jak na wiki),
    ułamki to procent (Il Toro 45 × 0,85…1,3 = 38/45/52/58). Magazynek i przeładowanie: dodawane.
    Pozostałe to mnożniki: zestaw ze środkiem 1,0 podaje mnożnik wprost (Renegade odzysk rozrzutu
    1,2/1/0,8/0,6 = wiki −16,6% na II), inny to przesunięcie od 1 (Bobcat odrzut poziomy +0,3…−0,15).
    """
    sets = {SETS[k]: v for k, v in q.items() if k in SETS and isinstance(v, list) and len(v) == 4}
    out: dict = {}
    rpm, mag, rl = p.get("BaseFireRate"), p.get("BaseClipSize"), p.get("BaseReloadTime")
    if "rpm" in sets and rpm:
        x = sets.pop("rpm")
        out["rpm"] = [r(rpm + v, 2) for v in x] if any(abs(v) >= 1 for v in x) else [r(rpm * (1 + v), 2) for v in x]
    if "mag" in sets and mag:
        out["mag"] = [round(mag + v) for v in sets.pop("mag")]
    spd = sets.pop("reloadSpd", None)
    if rl is not None and ("reload" in sets or spd):
        out["reload"] = [r(rl + v, 3) for v in sets.pop("reload", None) or spd]
    sets.pop("reload", None)
    for k, x in sets.items():
        out[k] = [r(v if abs(x[1] - 1) < 1e-6 else 1 + v, 3) for v in x]
    return out or None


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
    if not qs.exists():
        qs = game_path((p.get("FixedWeaponQuailitySet") or {}).get("ObjectPath", "")) or qs
    q = defaults(qs) if qs.exists() else {}
    burn_set = q.get("Durability Burn Rate Modifier Set") or [0.0]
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
        "lv": levels(p, q),
        "recoil": recoil(load_ref(p.get("RecoilProfile"))),
        "disp": dispersion(load_ref(p.get("DispersionProfile"))),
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
