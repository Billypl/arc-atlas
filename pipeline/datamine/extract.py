#!/usr/bin/env python3
"""Składa gamedata.json z eksportu CUE4Parse (pipeline/datamine/out).

Najpierw: cd pipeline/datamine && dotnet run --project ../exporter -- json '<wzorzec>' (patrz README.md).
Wynik: <repo>/data/gamedata.json, który fetch_data.py dokłada do data.json. Czytanie broni jest w weapon_data/.
"""
import json
import sys
from pathlib import Path

from weapon_data.exports import ITEMS, defaults, display_name
from weapon_data.weapon import weapon

HERE = Path(__file__).resolve().parent
GAMEDATA = HERE.parent.parent / "data/gamedata.json"


def weapons() -> dict:
    folders = [folder for group in ("Firearms", "Launchers") for folder in sorted((ITEMS / group).iterdir()) if folder.is_dir()]
    return dict(found for folder in folders if (found := weapon(folder)))


def mods() -> dict:
    out = {}
    for blueprint in sorted((ITEMS / "WeaponMod").glob("*/BP_Item_*.json")):
        data = defaults(blueprint).get("ModData") or {}
        mod_id = blueprint.parent.name
        name = display_name(blueprint.parent, mod_id)
        if not name or not data:
            continue
        delta = {k: v for k, v in (data.get("BakedModifiersDelta") or {}).items() if isinstance(v, dict) and k != "FiringModeOverride"}
        out[name] = {"id": mod_id, "mods": delta, "visual": data.get("VisualStatModifiers") or {}}
    return out


def game_version() -> str:
    """keys/VERSION, a bez niego nazwa pliku z typami gry."""
    written = HERE / "keys" / "VERSION"
    if written.exists():
        return written.read_text().strip()
    usmap = next((HERE / "keys").glob("*.usmap"), None)
    return usmap.stem if usmap else "?"


def main() -> int:
    if not ITEMS.exists():
        print("brak eksportu: uruchom najpierw `dotnet run --project ../exporter -- json ...` (README.md)", file=sys.stderr)
        return 1
    data = {"version": game_version(), "weapons": weapons(), "mods": mods()}
    GAMEDATA.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{GAMEDATA}: {len(data['weapons'])} weapons, {len(data['mods'])} mods ({data['version']})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
