"""Tabele Cargo: przedmioty, przepisy, recykling, ulepszenia stacji, projekty, questy i nagrody."""
import json
import re

from .api import cargo
from .images import file_name
from .text import num, weapon_base

ROMAN = {"I": "1", "II": "2", "III": "3", "IV": "4", "V": "5"}


def norm_station(s):
    """„Gunsmith III” -> „Gunsmith 3”, „Workbench” -> „Workbench 1”."""
    s = s.strip()
    if not s:
        return None
    m = re.match(r"^(.*?)\s+([IV]+)$", s)
    if m and m.group(2) in ROMAN:
        s = f"{m.group(1)} {ROMAN[m.group(2)]}"
    return "Workbench 1" if s == "Workbench" else s


def parse_ingredients(s):
    out = []
    for part in (s or "").split(","):
        part = part.strip()
        if not part:
            continue
        name, _, qty = part.rpartition(":")
        if not name:
            name, qty = qty, "1"
        # Ulepszenia broni mają wpisy typu "Anvil I:1:1" – odcinamy resztki ":N" z nazwy.
        name = re.sub(r"(:\d+)+$", "", name.strip())
        out.append([name, num(qty, default=1)])
    return out


def parse_item(row):
    item = {
        "rarity": row.get("rarity") or None,
        "type": row.get("type") or None,
        "value": num(row.get("sellprice")),
        "weight": num(row.get("weight"), float),
        "stack": num(row.get("stacksize")),
    }
    places = [x.strip() for x in re.split(r",|<br\s*/?>", row.get("location") or "") if x.strip()]
    return {**item, "loc": places} if places else item


def fetch_items():
    """({przedmiot: dane}, {przedmiot: plik obrazka na wiki})"""
    rows = cargo("items", "name,image,rarity,type,sellprice,weight,stacksize,raritysort,location")
    named = [row for row in rows if row.get("name")]
    images = {row["name"]: file for row in named if (file := file_name(row.get("image")))}
    return {row["name"]: parse_item(row) for row in named}, images


def is_draft(name):
    """Wpisy z podstron (np. „Użytkownik/Tabela”) to brudnopisy, nie prawdziwe przedmioty."""
    return "/" in (name or "")


def parse_recipes(rows):
    """Przepisy; ten sam przepis z kilku stacji staje się jednym, z listą stacji."""
    merged = {}
    for row in rows:
        result, ingredients = row.get("resultItem"), parse_ingredients(row.get("ingredients"))
        if not result or not ingredients:
            continue
        qty = num(row.get("resultQty"), default=1) or 1
        recipe = merged.setdefault((result, qty, json.dumps(sorted(ingredients))), {
            "out": result, "qty": qty, "in": ingredients, "stations": [],
            "blueprint": row.get("requireBlueprint") or None, "skill": row.get("requireSkill") or None})
        for station in map(norm_station, (row.get("requireStation") or "").split(",")):
            if station and station not in recipe["stations"]:
                recipe["stations"].append(station)
    return [r for r in merged.values() if not is_draft(r["out"]) and not any(is_draft(name) for name, _ in r["in"])]


def fetch_recipes():
    return parse_recipes(cargo("crafting", "resultItem,resultQty,ingredients,requireBlueprint,requireStation,requireSkill"))


def fetch_recycling():
    """Rozbiórki: {type: recycling albo salvaging, in: przedmiot, out: [[co, ile], …]}."""
    parts = {}
    for row in cargo("recycling", "recipeType,inputItem,outputItem,outputQty"):
        if not (row.get("inputItem") and row.get("outputItem")):
            continue
        key = (row.get("recipeType") or "recycling", row["inputItem"])
        parts.setdefault(key, []).append([row["outputItem"], num(row.get("outputQty"), default=1)])
    return [{"type": kind, "in": name, "out": out} for (kind, name), out in sorted(parts.items()) if not is_draft(name)]


def needed(row):
    return {"item": row.get("itemName"), "qty": num(row.get("qty"), default=1)}


def rows_with_item(table, fields, where=None):
    return [row for row in cargo(table, fields, where) if row.get("itemName")]


def fetch_upgrades():
    return [{"station": row.get("station"), "level": num(row.get("stationLevel")), **needed(row)}
            for row in rows_with_item("workshopUpgrades", "station,stationLevel,itemName,qty")]


def fetch_projects(context):
    """Przedmioty projektów; context: „require” (potrzebne) albo „reward” (nagrody)."""
    return [{"project": row.get("projectName"), "stage": num(row.get("stage")), **needed(row)}
            for row in rows_with_item("projectItems", "projectName,stage,context,itemName,qty", f"context='{context}'")]


def quest_rows(where):
    return rows_with_item("questItems", "_pageName=quest,context,itemName,qty", where)


def fetch_quests():
    return [{"quest": row.get("quest"), **needed(row)} for row in quest_rows("context='require'")]


def fetch_rewards():
    """Nagrody z questów (grant: dostajemy ją na czas questa) i z projektów."""
    quests = [{"quest": row.get("quest"), **needed(row), **({"grant": True} if row.get("context") == "grant" else {})}
              for row in quest_rows("context='reward' OR context='grant'")]
    return quests + fetch_projects("reward")


def missing_weapons(items, recipes, recycling, rarities):
    """Bronie z przepisów i rozbiórek, których nie ma w tabeli items: {nazwa: dane z samą rzadkością}."""
    used = {r["out"] for r in recipes} | {name for r in recipes for name, _ in r["in"]}
    used |= {r["in"] for r in recycling} | {name for r in recycling for name, _ in r["out"]}
    return {name: {"rarity": rarities[weapon_base(name)], "type": "Weapon", "value": None, "weight": None, "stack": None}
            for name in sorted(used - set(items)) if weapon_base(name) in rarities}
