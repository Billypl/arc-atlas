#!/usr/bin/env python3
"""Pobiera dane craftingu i recyklingu z ARC Raiders Wiki (Cargo API) do data.json.

Użycie:  python3 fetch_data.py [ścieżka_wyjściowa]   (domyślnie: data/data.json w repo)
Uruchom ponownie po aktualizacji wiki, żeby odświeżyć dane. Kolejne kroki są w katalogu arcwiki/.
"""
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))  # kontener na Pi uruchamia skrypt z `python3 -I`, a wtedy Python nie zagląda obok skryptu

from arcwiki.amplified import fetch_amplified, upgrade_recipes  # noqa: E402
from arcwiki.crafting import (  # noqa: E402
    fetch_items, fetch_projects, fetch_quests, fetch_recipes, fetch_recycling, fetch_rewards, fetch_upgrades, missing_weapons)
from arcwiki.gamedata import merge_gamedata, merge_gamedata_amps, merge_gamedata_mods  # noqa: E402
from arcwiki.icons import add_icons  # noqa: E402
from arcwiki.images import item_images  # noqa: E402
from arcwiki.loot import fetch_arcs, fetch_places  # noqa: E402
from arcwiki.sources import add_sources  # noqa: E402
from arcwiki.text import weapon_base  # noqa: E402
from arcwiki.weapons import fetch_mods, fetch_rarities, fetch_weapons  # noqa: E402

# W repo pliki z gry i data.json są w data/, a ikony w assets/icons/. Na Pi skrypt leży w jednym katalogu z plikami z gry,
# a ikony zapisuje obok data.json podanego w argumencie.
IN_REPO = not (HERE / "gamedata.json").exists()
DATA = HERE.parent.parent / "data" if IN_REPO else HERE


def read_previous(path):
    """Poprzednie data.json; bez pliku albo z zepsutym: {}."""
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def read_gamedata():
    """Dane z plików gry (pipeline/datamine/extract.py); bez nich zostaje sama wiki."""
    path = DATA / "gamedata.json"
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}


def step(name, fetch, *args):
    """Wypisuje, co teraz robimy, i robi to."""
    print(f"{name}…")
    return fetch(*args)


def fetch_all(previous, icons_dir):
    """Całe data.json. `previous`: poprzednie, z którego bierzemy części, których wiki akurat nie podała."""
    old_items = previous.get("items", {})
    game = read_gamedata()
    items, images = step("items", fetch_items)
    recipes = step("crafting", fetch_recipes)
    recycling = step("recycling", fetch_recycling)
    upgrades = step("workshop upgrades", fetch_upgrades)
    projects = step("projects", fetch_projects, "require")
    quests = step("quests", fetch_quests)
    rewards = step("rewards", fetch_rewards)

    rarities = step("weapons", fetch_rarities)
    weapons = step("weapon stats", fetch_weapons, rarities)
    if weapons:
        merge_gamedata(weapons, game)
    mods = step("weapon mods", fetch_mods)
    merge_gamedata_mods(mods, game)
    step("item pages", add_sources, items, old_items)

    amplified = step("amplifications", fetch_amplified, previous)
    merge_gamedata_amps(amplified["effects"], game)
    known = {r["out"] for r in recipes}
    recipes += upgrade_recipes(amplified["levels"], known, lambda weapon: rarities.get(weapon_base(weapon)))
    items.update(missing_weapons(items, recipes, recycling, rarities))
    step("icons", add_icons, items, lambda: item_images(sorted(items), images), icons_dir, old_items)
    return {
        "source": "https://arcraiders.wiki/",
        "fetched": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
        "items": items, "recipes": recipes, "recycle": recycling,
        "upgrades": upgrades, "projects": projects, "quests": quests,
        "amps": amplified["amps"], "research": amplified["research"], "rewards": rewards,
        "mods": mods, "ampfx": amplified["effects"], "weapons": weapons or previous.get("weapons", {}),
        "arcs": fetch_arcs(items, previous.get("arcs", []), DATA),
        "places": fetch_places(items, previous.get("places", []), DATA),
    }


def as_text(value):
    return json.dumps(value, ensure_ascii=False)


def dump(data: dict) -> str:
    """Treść data.json. Jeden rekord na linię: plik da się czytać i porównywać w diffie."""
    parts = []
    for key, value in data.items():
        if isinstance(value, list):
            rows = ",\n".join("  " + as_text(x) for x in value)
            parts.append(f'"{key}": [\n{rows}\n]')
        elif isinstance(value, dict):
            rows = ",\n".join(f"  {as_text(name)}: {as_text(x)}" for name, x in sorted(value.items()))
            parts.append(f'"{key}": {{\n{rows}\n}}')
        else:
            parts.append(f'"{key}": {as_text(value)}')
    return "{\n" + ",\n".join(parts) + "\n}\n"


SUMMARY = {
    "items": "przedmiotów", "recipes": "przepisów", "recycle": "rozbiórek", "upgrades": "ulepszeń", "projects": "projektów",
    "quests": "questów", "amps": "materiałów amplifikacji", "ampfx": "efektów amplifikacji", "mods": "modów",
    "weapons": "broni ze statystykami", "research": "kosztów badań", "rewards": "nagród",
}


def summary(data):
    counts = [f"{len(data[key])} {label}" for key, label in SUMMARY.items()]
    with_field = {field: sum(1 for item in data["items"].values() if item.get(field)) for field in ("src", "icon")}
    return ", ".join([*counts, f"{with_field['src']} przedmiotów ze źródłami", f"{with_field['icon']} z ikoną"])


def main():
    out_path = Path(sys.argv[1]) if len(sys.argv) > 1 else DATA / "data.json"
    in_assets = IN_REPO and len(sys.argv) < 2
    icons_dir = HERE.parent.parent / "assets/icons" if in_assets else out_path.parent / "icons"
    # Kontener na Pi pisze do data.json.tmp i podmienia plik dopiero po udanym pobraniu,
    # więc poprzednie dane leżą pod nazwą bez „.tmp”.
    previous = read_previous(out_path.with_suffix("") if out_path.suffix == ".tmp" else out_path)
    data = fetch_all(previous, icons_dir)
    out_path.write_text(dump(data), encoding="utf-8")
    print(f"Zapisano {out_path}: {summary(data)}")


if __name__ == "__main__":
    main()
