"""Co kod blueprintu robi ze statystykami broni (bytecode czyta kismet.py)."""
import re
from pathlib import Path

import kismet

from .exports import load


def number_or_name(value: str) -> float | str:
    try:
        return float(value)
    except ValueError:
        return value


def operations(lines: list[str]) -> list[tuple]:
    cast, sets, out = {}, {}, []
    for line in lines:
        if m := re.match(r"(\S+) = ConvertArrayType\((.+)\)$", line):
            cast[m.group(1)] = m.group(2)
        elif m := re.match(r"(\S+) = GetModifierFromFloatArray\((\S+), .*\)$", line):
            sets[m.group(1)] = cast.get(m.group(2), m.group(2))
        elif m := re.match(r"\S+ = Modifier(\w+)\(Stats\.(\w+), (.+)\)$", line):
            out.append((m.group(2), m.group(1), number_or_name(sets.get(m.group(3), m.group(3)))))
        elif m := re.match(r"(Override\w+)\(Stats, (.+)\)$", line):
            out.append(("Override", m.group(1), m.group(2)))
    return out


def bytecode_ops(path: Path | None, function: str) -> list[tuple]:
    """Operacje na modyfikatorach broni z bytecode'u funkcji blueprintu.

    Wynik: [(statystyka, "Add"|"AddMult"|"Multiply", wartość albo nazwa zestawu jakości), ...] oraz
    ("Override", nazwa, argument). Przypisania pustego WeaponStatModifier(0, 1, 1) pomijamy: to nieustawione
    pola węzła SetFieldsInStruct, funkcja dostaje pustą deltę („BakedModifiersDelta” to jej zapisany wynik,
    tyle że nieaktualny przy części amplifikacji).
    """
    if not path or not path.exists():
        return []
    code = next((e["ScriptBytecode"] for e in load(path) if e.get("Name") == function and e.get("ScriptBytecode")), None)
    return operations(kismet.lines(code)) if code else []
