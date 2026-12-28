"""Amplifikacje broni V: opis z gry a to, co robi kod."""
from pathlib import Path

from .bytecode import bytecode_ops
from .effects import fx_line, parse_line
from .exports import first_properties, ref_path

SAME = 0.6  # różnica, którą tłumaczy zaokrąglenie w opisie


def described(props: dict) -> list[str]:
    """Linie opisu z gry (ItemEffectData) z wstawionymi wartościami."""
    lines = []
    for effect in props.get("ItemEffectData") or []:
        text, value = (effect.get("TextFormat") or {}).get("SourceString"), effect.get("ModifierValue")
        if text:
            lines.append(text.replace("{0}", f"{value:g}" if isinstance(value, (int, float)) else str(value)))
    return lines


def coded(path: Path, base: dict) -> list[str]:
    """To samo z kodu (ModifyWeaponAttributes)."""
    ops = bytecode_ops(path, "ModifyWeaponAttributes")
    is_burst = any(stat == "BurstSize" for stat, _, _ in ops)
    lines = []
    for stat, op, x in ops:
        line = fx_line(stat, op, x, base) if stat != "Override" and isinstance(x, float) else None
        if not line:
            continue
        # RPM przy amplifikacjach serii to tempo strzałów w serii, nie średnia szybkostrzelność
        lines.append(line.replace("Fire Rate", "Fire Rate in Burst") if is_burst and stat == "FireRate" else line)
    return lines


def compare(shown: list[str], code: list[str]) -> tuple[list, list]:
    """(linie, które kod liczy inaczej, jako [opis, kod]; efekty z kodu, których opis nie ma)"""
    by_stat: dict = {}
    for line in shown:
        if parsed := parse_line(line):
            by_stat.setdefault(parsed[0], (line, parsed))
    changed, hidden = [], []
    for line in code:
        parsed = parse_line(line)
        if not parsed:
            continue
        stat, value, unit = parsed
        if stat not in by_stat:
            hidden.append(line)
            continue
        text, (_, shown_value, shown_unit) = by_stat[stat]
        if shown_unit == unit and abs(shown_value - value) > SAME:
            changed.append([text, line])
    return changed, hidden


def amps(folder: Path, base: dict) -> dict:
    """{nazwa: {shown, code, changed, hidden}}

    „changed”: linie opisu, które kod liczy inaczej (linia opisu, linia z kodu); „hidden”: efekty z kodu, których
    opis nie ma. Linie opisu bez odpowiednika w kodzie (pancerz ARC, śrut, podpalenie) działają przez inne
    pliki (Permutations/BP_Item_*, pociski) i zostają bez zmian.
    """
    out = {}
    for path in sorted((folder / "Ascended" / "Upgrades").glob("DA_Upgrade_*.json")):
        props = first_properties(path)
        name, blueprint = (props.get("DisplayName") or {}).get("SourceString"), ref_path(props.get("WeaponMod"))
        if not name or not blueprint:
            continue
        shown, code = described(props), coded(blueprint, base)
        changed, hidden = compare(shown, code)
        out[name] = {k: v for k, v in {"shown": shown, "code": code, "changed": changed, "hidden": hidden}.items() if v}
    return out
