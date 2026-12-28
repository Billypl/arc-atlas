"""Wartości broni na poziomach I–IV z zestawów jakości (BP_WeaponQualitySet_*)."""
from pathlib import Path

from .bytecode import bytecode_ops
from .exports import rounded

# statystyka modyfikatora -> klucz tabeli poziomów (wartości bezwzględne albo mnożniki)
LV_KEY = {
    "FireRate": "rpm", "ClipSize": "mag", "ReloadTime": "reload", "HorizontalRecoil": "hrecoil",
    "FireDispersionGain": "dispGain", "FireDispersionMax": "dispMax", "DispersionRecoverySpeed": "dispRec",
    "CooldownTime": "cooldown", "LaunchSpeed": "velocity",
}
LEVELS = 4


def apply(base: float, op: str, x: float) -> float:
    if op == "Add":
        return base + x
    if op == "AddMult":
        return base * (1 + x)
    return base * x


def at_levels(stat: str, op: str, values: list, base: float | None) -> list:
    if base is not None:
        results = [apply(base, op, x) for x in values]
        return [round(v) for v in results] if stat == "ClipSize" else [rounded(v, 3) for v in results]
    if op == "Add":
        return [rounded(x / 100 if stat == "LaunchSpeed" else x, 3) for x in values]
    return [rounded(apply(1, op, x), 3) for x in values]


def levels(props: dict, set_path: Path | None, quality_set: dict, disp: dict | None) -> dict | None:
    """Zestawy jakości zastosowane tak, jak robi to ModifyAttributes w grze.

    Bez wartości bazowej (odrzut, rozrzut) zostaje mnożnik (AddMult: 1 + x, Multiply: x); przy Add
    bez bazy (CooldownTime w s, LaunchSpeed w cm/s) zostaje przesunięcie względem bazy z plików.
    Zestawy, których funkcja nie używa (Vulcano „Clip Size”, Bantam „Fire Rate”), pomijamy.
    """
    base = {"FireRate": props.get("BaseFireRate"), "ClipSize": props.get("BaseClipSize"), "ReloadTime": props.get("BaseReloadTime"),
            "DispersionRecoverySpeed": (disp or {}).get("rec")}
    out: dict = {}
    for stat, op, source in bytecode_ops(set_path, "ModifyAttributes"):
        key, values = LV_KEY.get(stat), quality_set.get(source) if isinstance(source, str) else None
        if not key or not isinstance(values, list) or len(values) != LEVELS:
            continue
        out[key] = at_levels(stat, op, values, base.get(stat))
        if base.get(stat) is None and op == "Add":
            out[key + "Add"] = True
    return out or None
