"""Nazwy z lokalizacji gry (out/i18n) po angielsku i polsku."""
import json
import re

from .files import I18N

MAP_NAMES = {  # klucze nazw map w lokalizacji
    "TheDam_02": ("ST_MapSelection", "ID_MAPSELECTION_DAM_SHORT"),
    "Spaceport_01": ("ST_MapSelection", "ID_MAPSELECTION_SPACEPORT_SHORT"),
    "BuriedCity_01": ("ST_MapSelection", "ID_MAPSELECTION_BURIEDCITY_SHORT"),
    "TheBlueGate_01": ("ST_MapSelection", "ID_MAPSELECTION_THEBLUEGATE_SHORT"),
    "FrozenTrail_01": ("ST_Location_FrozenTrail", "ID_LOCATION_FROZENTRAIL"),
    "RivenTides_01": ("ST_Location_RivenTides", "ID_LOCATION_RIVENTIDES"),
    "MountainCompound": ("ST_Location_MountainCompound", "ID_LOCATION_MOUNTAINCOMPOUND"),
}
# Socket.LootContainer.<kategoria>.… → tag łupu wyświetlany w grze (ST_ItemDisplayTags)
CATEGORY_KEYS = {"Tech": "TECHNOLOGICAL", "Technological": "TECHNOLOGICAL"}


def load_i18n() -> dict:
    out = {}
    for f in I18N.glob("*.json"):
        if f.name != "index.json":
            out.update(json.loads(f.read_text(encoding="utf-8")))
    return out


def tr(text_ref: dict | None, i18n: dict) -> dict:
    if not text_ref:
        return {}
    ns = (text_ref.get("TableId") or "").rsplit(".", 1)[-1]
    entry = i18n.get(ns, {}).get(text_ref.get("Key"))
    if entry:
        return {"en": entry.get("en"), "pl": entry.get("pl")}
    return {"en": text_ref.get("SourceString")}


def map_name(mid: str, i18n: dict) -> dict:
    ns, key = MAP_NAMES.get(mid, ("", ""))
    return tr({"TableId": "." + ns, "Key": key, "SourceString": mid}, i18n)


def category_name(tag: str, i18n: dict) -> dict:
    seg = tag.split(".")[2]
    key = "ID_ITEMDISPLAYTAG_" + CATEGORY_KEYS.get(seg, seg.upper())
    return tr({"TableId": ".ST_ItemDisplayTags", "Key": key, "SourceString": seg}, i18n)


def humanize(cls: str) -> str:
    s = re.sub(r"^BP_(SocketContainer_|SalvageContainer_)?", "", cls).removesuffix("_C")
    return s.replace("_", " ")


def group_name(gid: str, title: dict | None, tag: str | None, i18n: dict) -> dict:
    """Nazwa grupy: tytuł z pingu, a dla sprzętów bez własnej nazwy obiekt z tagu socketu."""
    name = tr(title, i18n) if title else {}
    if not name.get("en"):
        name = {"en": humanize(gid)}
    harvestable = name.get("en") == "Harvestable"
    if not tag or (title and not harvestable):
        return name
    obj = " ".join(tag.split(".")[3:])  # Socket.LootContainer.<kat>.<obiekt…>
    if harvestable and name.get("pl"):
        return {"en": obj, "pl": f"{name['pl']}: {obj}"}
    return {"en": obj}
