"""Łup przeciwników ARC i miejsc: ich listy są z plików gry (enemies.json, places.json), a łup ze stron wiki."""
import json
import re

from .api import pages_wikitext

# Nazwa miejsca na wiki, gdy jest inna niż w grze: strony i zapisy w sekcjach „Sources” (razem z literówką „Emporer”).
PLACE_ALIASES = {
    "emperor": ["Fallen Emporer"],
    "harvester": ["ARC Harvester"],
    "harvester-payload": ["Emperor Payload"],
    "assessor": ["Assessor"],
    "courier": ["Courier"],
    "probe": ["Probe", "Crashed ARC Probe"],
    "deforester-husk": ["Deforester Husk"],
}


def sections(text, title):
    """Treść wszystkich sekcji == title == strony (title: wyrażenie regularne)."""
    return re.findall(rf"^==\s*{title}\s*==\s*$(.*?)(?=^==[^=])", text + "\n==\x20", re.S | re.M)


def parse_arc_loot(text: str) -> list:
    """Sekcja == Loot == ze strony przeciwnika: przedmioty ze wszystkich {{ItemGrid}}, bez powtórzeń
    (wiki ma dwa zapisy: „| ARC Alloy” i „| name1 = ARC Alloy | image1 = …”)."""
    found = []
    for grid in re.findall(r"\{\{\s*ItemGrid(.*?)\}\}", "".join(sections(text, "Loot")[:1]), re.S):
        grid = re.sub(r"<!--.*?-->|\[\[.*?\]\]", "", grid, flags=re.S)
        for field in grid.split("|")[1:]:
            key, equals, value = field.partition("=")
            if not equals:
                found.append(field.strip())
            elif re.fullmatch(r"\s*name\d*\s*", key):
                found.append(value.strip())
    return [name for name in dict.fromkeys(found) if name]


def fetch_arcs(items: dict, previous: list, data_dir) -> list:
    """Przeciwnicy ARC (nazwy z enemies.json) i łup z ich stron na wiki; bez pliku albo wiki zostają poprzednie dane."""
    try:
        enemies = json.loads((data_dir / "enemies.json").read_text(encoding="utf-8"))["enemies"]
        pages = pages_wikitext([e["name"]["en"] for e in enemies])
    except Exception as e:  # noqa: BLE001 – dodatek, nie może zatrzymać pobierania
        print(f"UWAGA: przeciwnicy ARC: {e}; zostawiam poprzednie dane.")
        return previous
    out = []
    for enemy in enemies:
        loot = parse_arc_loot(pages.get(enemy["name"]["en"], ""))
        unknown = [name for name in loot if name not in items]
        if unknown:
            print(f"UWAGA: {enemy['id']}: nieznane przedmioty w łupie: {unknown}")
        out.append({"id": enemy["id"], "name": enemy["name"], "loot": [name for name in loot if name in items]})
    return out


def names_in_prose(text, items):
    """Przedmioty wymienione w zdaniach (poza szablonami i tabelami). Tylko pełne nazwy z kilku słów, najdłuższe
    najpierw („Frigate Diagnostic Nodes”), żeby krótsza nazwa nie trafiła w środek dłuższej."""
    prose = re.sub(r"\{\{.*?\}\}", " ", re.sub(r"\{\|.*?^\|\}", " ", text, flags=re.S | re.M), flags=re.S)
    found = []
    for name in sorted((n for n in items if " " in n), key=len, reverse=True):
        if re.search(rf"(?<!\w){re.escape(name)}s?(?!\w)", prose):
            found.append(name)
            prose = prose.replace(name, " ")
    return found


def parse_place_loot(text: str, items: dict) -> list:
    """Łup ze strony miejsca: sekcja Loot / Loot pool, a bez niej tabela „|+ Loot pool” gdziekolwiek na stronie.
    Trzy zapisy naraz: {{ItemGrid}} (też z zagnieżdżonym {{ItemCard | disp = …}}), {{ILink|…}} w tabeli i zwykłe zdania."""
    text = re.sub(r"<!--.*?-->", "", text, flags=re.S)
    tables = re.findall(r"\{\|[^\n]*\n\|\+\s*Loot pool.*?^\|\}", text, re.S | re.M | re.I)
    body = "\n".join(sections(text, r"(?i:Loot(?:\s+pool)?)")) or "\n".join(tables)
    found = re.findall(r"\{\{\s*ILink\s*\|\s*([^|}]+)", body)
    found += re.findall(r"\|\s*(?:disp|name\d+)\s*=\s*([^|}\n]+)", body)
    found += re.findall(r"^\|\s*([^|={}\n]+?)\s*$", body, re.M)
    found += names_in_prose(body, items)
    return [name for name in dict.fromkeys(x.strip() for x in found) if name in items]


def mentions(nodes: list, names: set) -> bool:
    """Czy drzewo źródeł wymienia miejsce: [[Link]] albo cały wpis tekstem."""
    return any(text.strip() in names or mentions(children, names)
               or {link.strip() for link in re.findall(r"\[\[([^\]|#]+)", text)} & names
               for text, children in nodes)


def place_sources(items: dict, names: set) -> list:
    """Przedmioty, których sekcja „Sources” (gałąź Scavenging) wymienia miejsce."""
    return [name for name, item in items.items()
            if any(source == "Scavenging" and mentions(children, names) for source, children in item.get("src") or [])]


def fetch_places(items: dict, previous: list, data_dir) -> list:
    """Miejsca (places.json) i ich łup: strona miejsca na wiki + źródła przedmiotów; bez pliku albo wiki zostają poprzednie dane."""
    try:
        places = json.loads((data_dir / "places.json").read_text(encoding="utf-8"))["places"]
        names = {p["id"]: [p["name"]["en"], *PLACE_ALIASES.get(p["id"], [])] for p in places}
        pages = pages_wikitext([name for known in names.values() for name in known])
    except Exception as e:  # noqa: BLE001 – dodatek, nie może zatrzymać pobierania
        print(f"UWAGA: miejsca: {e}; zostawiam poprzednie dane.")
        return previous
    out = []
    for place in places:
        known = names[place["id"]]
        loot = {name for title in known for name in parse_place_loot(pages.get(title, ""), items)}
        loot.update(place_sources(items, set(known)))
        if not loot:
            print(f"UWAGA: {place['id']}: brak łupu na wiki")
        wiki = next((name for name in known if name in pages), None)
        out.append({"id": place["id"], "name": place["name"], "alias": known[1:], "loot": sorted(loot),
                    **({"wiki": wiki} if wiki else {})})
    return out
