"""Strony przedmiotów: skąd przedmiot się bierze (sekcja „Sources”) i ile daje punktów badań."""
import re

from .api import pages_wikitext
from .text import clean_src, num

# Pozycje sekcji „Sources”, które strona dokłada sama z innych danych: crafting i recykling mamy z Cargo,
# nagrody z questów i projektów też (questItems/projectItems z context=reward).
# Sam link do Research Station przy blueprintach to przepis badawczy, który też jest w Cargo.
SRC_SKIP = re.compile(r"^(crafting|recycling|salvaging|recycling or salvaging.*|quests?:?|projects?:?"
                      r"|\[\[Workshop[^\]]*\]\])$", re.I)
RESEARCH_POINTS = re.compile(r"\{\{Price\|([\d,]+)\|Research Points|grants\s+([\d,]+)\s+\[*Research Points")


def parse_sources(text):
    """Sekcja == Sources == jako drzewo [[tekst, [dzieci]], …] (zagnieżdżenie z liczby gwiazdek)."""
    section = re.search(r"^==\s*Sources?\s*==\s*$(.*?)(?=^==[^=])", text + "\n==", re.S | re.M)
    if not section:
        return []
    root = []
    stack = [(0, root)]
    for line in section.group(1).splitlines():
        point = re.match(r"^(\*+)\s*(.*)$", line.strip())
        if not point:
            continue
        depth, source = len(point.group(1)), clean_src(point.group(2))
        while stack[-1][0] >= depth:
            stack.pop()
        if not source or (depth == 1 and SRC_SKIP.match(source)):
            stack.append((depth, []))  # dzieci pominiętej pozycji też pomijamy
            continue
        node = [source, []]
        stack[-1][1].append(node)
        stack.append((depth, node[1]))
    return root


def research_points(text):
    """{{Price|1000|Research Points}} albo zwykły tekst „grants 150 Research Points”; brak: None."""
    m = RESEARCH_POINTS.search(text)
    return num((m.group(1) or m.group(2)).replace(",", "")) if m else None


def add_sources(items, previous):
    """Dokłada przedmiotom źródła (src) i, badawczym, punkty badań (rp). Wszystkie strony idą hurtem, ~12 zapytań.
    Gdy pobranie się nie uda, zostają poprzednie dane."""
    try:
        pages = pages_wikitext(items)
    except Exception as e:  # noqa: BLE001 – źródła to dodatek, nie mogą zatrzymać pobierania
        print(f"UWAGA: strony przedmiotów: {e}; zostawiam poprzednie źródła i punkty badań.")
        for name, item in items.items():
            old = previous.get(name, {})
            item.update({k: old[k] for k in ("src", "rp") if k in old})
        return
    for name, item in items.items():
        text = pages.get(name, "")
        if sources := parse_sources(text):
            item["src"] = sources
        points = research_points(text) if item["type"] == "Research Item" else None
        if points is not None:
            item["rp"] = points
