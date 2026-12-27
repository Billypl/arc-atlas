#!/usr/bin/env python3
"""Składa gamedata.json z eksportu CUE4Parse (pipeline/datamine/out).

Najpierw: cd pipeline/datamine && dotnet run -- json '<wzorzec>' (patrz README.md).
Wynik: <repo>/data/gamedata.json, który fetch_data.py dokłada do data.json.
"""
import json
import math
import re
import sys
from pathlib import Path

import kismet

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


def bytecode_ops(path: Path | None, fn: str) -> list | None:
    """Operacje na modyfikatorach broni z bytecode'u funkcji blueprintu.

    Wynik: [(statystyka, "Add"|"AddMult"|"Multiply", wartość albo nazwa zestawu jakości), ...] oraz
    ("Override", nazwa, argument). Przypisania pustego WeaponStatModifier(0, 1, 1) pomijamy: to nieustawione
    pola węzła SetFieldsInStruct, funkcja dostaje pustą deltę („BakedModifiersDelta” to jej zapisany wynik,
    tyle że nieaktualny przy części amplifikacji).
    """
    if not path or not path.exists():
        return None
    for e in load(path):
        if e.get("Name") != fn or not e.get("ScriptBytecode"):
            continue
        cast, get, out = {}, {}, []
        for line in kismet.lines(e["ScriptBytecode"]):
            if m := re.match(r"(\S+) = ConvertArrayType\((.+)\)$", line):
                cast[m.group(1)] = m.group(2)
            elif m := re.match(r"(\S+) = GetModifierFromFloatArray\((\S+), .*\)$", line):
                get[m.group(1)] = cast.get(m.group(2), m.group(2))
            elif m := re.match(r"\S+ = Modifier(\w+)\(Stats\.(\w+), (.+)\)$", line):
                v = get.get(m.group(3), m.group(3))
                try:
                    v = float(v)
                except ValueError:
                    pass
                out.append((m.group(2), m.group(1), v))
            elif m := re.match(r"(Override\w+)\(Stats, (.+)\)$", line):
                out.append(("Override", m.group(1), m.group(2)))
        return out
    return []


# statystyka modyfikatora -> klucz tabeli poziomów (wartości bezwzględne albo mnożniki)
LV_KEY = {
    "FireRate": "rpm", "ClipSize": "mag", "ReloadTime": "reload", "HorizontalRecoil": "hrecoil",
    "FireDispersionGain": "dispGain", "FireDispersionMax": "dispMax", "DispersionRecoverySpeed": "dispRec",
    "CooldownTime": "cooldown", "LaunchSpeed": "velocity",
}


def apply(base, op: str, x: float):
    if op == "Add":
        return base + x
    if op == "AddMult":
        return base * (1 + x)
    return base * x


def levels(p: dict, q_path: Path | None, q: dict, disp: dict | None) -> dict | None:
    """Wartości na poziomach I–IV: zestawy jakości stosowane tak, jak robi to ModifyAttributes w grze.

    Bez wartości bazowej (odrzut, rozrzut) zostaje mnożnik (AddMult: 1 + x, Multiply: x); przy Add
    bez bazy (CooldownTime w s, LaunchSpeed w cm/s) zostaje przesunięcie względem bazy z plików.
    Zestawy, których funkcja nie używa (Vulcano „Clip Size”, Bantam „Fire Rate”), pomijamy.
    """
    ops = bytecode_ops(q_path, "ModifyAttributes") or []
    base = {"FireRate": p.get("BaseFireRate"), "ClipSize": p.get("BaseClipSize"), "ReloadTime": p.get("BaseReloadTime"),
            "DispersionRecoverySpeed": (disp or {}).get("rec")}
    out: dict = {}
    for stat, op, src in ops:
        key, vals = LV_KEY.get(stat), q.get(src) if isinstance(src, str) else None
        if not key or not isinstance(vals, list) or len(vals) != 4:
            continue
        b = base.get(stat)
        if b is not None:
            res = [apply(b, op, x) for x in vals]
            out[key] = [round(v) for v in res] if stat == "ClipSize" else [r(v, 3) for v in res]
        elif op == "Add":
            out[key] = [r(x / 100 if stat == "LaunchSpeed" else x, 3) for x in vals]
            out[key + "Add"] = True
        else:
            out[key] = [r(apply(1, op, x), 3) for x in vals]
    return out or None


# statystyka modyfikatora -> nazwa efektu jak w opisach gry (ST_ItemStats_Modifiers); „inv”: znak odwrócony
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
# FalloffDistance: mnożnik odległości w krzywej, mniejszy = spadek obrażeń dalej (Extended Barrel −5% = „5% Increased”)
FX_INV = {"FalloffDistance"}
FX_FLAT = {"ClipSize", "PhysicalDamage", "LoopingReloadAmount", "BurstSize"}
FX_SEC = {"TaggingTime", "CooldownTime", "ReloadTime"}


def norm_stat(s: str) -> str:
    s = s.lower()
    s = re.sub(r"\s*\(.*?\)", "", s)
    s = s.replace("projectile velocity", "bullet velocity").replace("shells loaded", "bullets loaded")
    s = s.replace("max projectiles in burst", "projectiles in burst").replace("projectile damage", "base damage")
    return s.strip()


def parse_line(line: str):
    """(statystyka, wartość ze znakiem, jednostka „%”|„”|„s”) z linii opisu."""
    m = re.match(r"^\+?([\d.]+)%\s+(Increased|Reduced)\s+(.+)$", line)
    if m:
        return norm_stat(m.group(3)), float(m.group(1)) * (1 if m.group(2) == "Increased" else -1), "%"
    m = re.match(r"^([+-])\s?([\d.]+)(s|/s)?\s+(.+)$", line)
    if m:
        return norm_stat(m.group(4)), float(m.group(2)) * (1 if m.group(1) == "+" else -1), m.group(3) or ""
    return None


def fx_line(stat: str, op: str, x: float, base: dict) -> str | None:
    """Operacja z kodu jako linia opisu w stylu gry (procent, gdy da się go policzyć)."""
    name = FX_NAME.get(stat)
    if not name:
        return None
    if op == "Multiply":
        op, x = "AddMult", x - 1
        name = "Projectile Damage" if stat == "PhysicalDamage" else name
    if op == "AddMult":
        if stat == "PhysicalDamage":
            name = "Projectile Damage"
        pct = -x * 100 if stat in FX_INV else x * 100
        return f"{abs(pct):g}% {'Increased' if pct > 0 else 'Reduced'} {name}"
    # Add: jednostki płaskie, sekundy albo procent względem bazy broni
    if stat in FX_FLAT:
        return f"{x:+g} {name}"
    if stat in FX_SEC:
        return f"{x:+g}s {name}"
    b = base.get(stat)
    if b:
        pct = round(x / b * 100, 1)
        return f"{abs(pct):g}% {'Increased' if pct > 0 else 'Reduced'} {name}"
    return f"{x:+g} {name}"


def amps(folder: Path, base: dict) -> dict:
    """Amplifikacje broni V: opis z gry (ItemEffectData) a to, co robi ModifyWeaponAttributes.

    „changed”: linie opisu, które kod liczy inaczej (linia opisu, linia z kodu); „hidden”: efekty z kodu, których
    opis nie ma. Linie opisu bez odpowiednika w kodzie (pancerz ARC, śrut, podpalenie) działają przez inne
    pliki (Permutations/BP_Item_*, pociski) i zostają bez zmian.
    """
    res = {}
    for da in sorted((folder / "Ascended" / "Upgrades").glob("DA_Upgrade_*.json")):
        props = next((e.get("Properties") for e in load(da) if e.get("Properties")), {}) or {}
        name = (props.get("DisplayName") or {}).get("SourceString")
        bp = game_path((props.get("WeaponMod") or {}).get("ObjectPath", ""))
        if not name or not bp:
            continue
        shown = []
        for e in props.get("ItemEffectData") or []:
            f = (e.get("TextFormat") or {}).get("SourceString")
            v = e.get("ModifierValue")
            if f:
                shown.append(f.replace("{0}", f"{v:g}" if isinstance(v, (int, float)) else str(v)))
        ops = bytecode_ops(bp, "ModifyWeaponAttributes") or []
        burst = any(st == "BurstSize" for st, _, _ in ops)
        code = []
        for st, op, x in ops:
            if st == "Override" or not isinstance(x, float) or not (line := fx_line(st, op, x, base)):
                continue
            # RPM przy amplifikacjach serii to tempo strzałów w serii, nie średnia szybkostrzelność
            code.append(line.replace("Fire Rate", "Fire Rate in Burst") if burst and st == "FireRate" else line)
        sh = {}
        for line in shown:
            pl = parse_line(line)
            if pl:
                sh.setdefault(pl[0], (line, pl))
        changed, hidden = [], []
        for line in code:
            pl = parse_line(line)
            if not pl:
                continue
            hit = sh.get(pl[0])
            if not hit:
                hidden.append(line)
            elif hit[1][2] == pl[2] and abs(hit[1][1] - pl[1]) > 0.6:
                changed.append([hit[0], line])
        res[name] = {k: v for k, v in {"shown": shown, "code": code, "changed": changed, "hidden": hidden}.items() if v}
    return res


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
    # UWeaponItem AS class default (StaticJIT, nie w plikach); 0.000992 daje 1009 strzałów (wiki/blog)
    if burn is None and burn_set != [0.0]:
        burn = 0.000992
    item = {}
    da = folder / f"DA_Item_{wid}.json"
    if da.exists():
        item = next((e.get("Properties") or {} for e in load(da) if e.get("Properties")), {})
    disp = dispersion(load_ref(p.get("DispersionProfile")))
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
        "arcWeak": p.get("AIWeakSpotDamageMultiplier"),
        "burn": [r(burn * (1 + x), 6) for x in burn_set] if burn else None,
        # liczba strzałów do zepsucia: pełny pasek (1.0) / zużycie na strzał; wiki zaokrągla w górę
        "shots": [math.ceil(1 / (burn * (1 + x)) - 1e-9) for x in burn_set] if burn else None,
        "burnEstimated": burn is not None and "BaseBurnRate" not in p,
        "falloff": curve(game_path((p.get("DamageFalloff") or {}).get("ObjectPath", ""))),
        "equip": item.get("EquipTime"),
        "unequip": item.get("UnequipTime"),
        "weight": item.get("Weight"),
        "recoil": recoil(load_ref(p.get("RecoilProfile"))),
        "disp": disp,
    }
    out["lv"] = levels(p, qs if qs.exists() else None, q, disp)
    abase = {"FireRate": p.get("BaseFireRate"), "CriticalDamageMultiplier": p.get("CriticalDamageMultiplier"),
             "ZoomDispersionScale": (disp or {}).get("ads"), "FireDispersionGain": (disp or {}).get("gain"),
             "FireDispersionMax": (disp or {}).get("max"), "DispersionRecoverySpeed": (disp or {}).get("rec"),
             "EquipTime": item.get("EquipTime"), "UnequipTime": item.get("UnequipTime")}
    out["amps"] = amps(folder, abase) or None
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
    dst = HERE.parent.parent / "data/gamedata.json"
    dst.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{dst}: {len(weapons)} weapons, {len(data['mods'])} mods ({ver})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
