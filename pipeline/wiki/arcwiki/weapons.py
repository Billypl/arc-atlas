"""Bronie: rzadkość z kategorii wiki, statystyki i naprawa ze stron broni, mody z tabeli Cargo."""
import html
import re

from .api import cargo, category_members, pages_wikitext, wikitext
from .text import clean_src, template_args, template_body, weapon_base

RARITIES = ("Common", "Uncommon", "Rare", "Epic", "Legendary", "Amplified")
WEAPON_STATS = ("damage", "firerate", "magsize", "reloadtime", "range", "headshotmultiplier",
                "stability", "agility", "stealth", "weight")
# Pole w data.json: pole infoboksu.
WEAPON_FACTS = {"type": "type", "ammo": "ammo", "mode": "firingmode", "arc": "ARCarmorpenetr", "trait": "SpecialTrait"}


def stat_pieces(v):
    """Wartość z infoboksu jako lista na poziomy: „5 {{!}} 6 {{!}} 7”, „3s, 2.75s”, „a<br>b” -> [..]; puste i „?” -> None."""
    v = re.sub(r"<ref[^>]*/>|<ref[^>]*>.*?</ref>|<!--.*?-->", "", v or "", flags=re.S).strip()
    parts = [p.strip() for p in re.split(r"\s*(?:\{\{!\}\}|<br\s*/?>|,\s+)\s*", v)] if v else []
    parts = [None if p in ("", "?") else html.unescape(p) for p in parts]
    return parts if any(parts) else []


def parse_weapons_table(text):
    """Szybkostrzelność z tabel na stronie „Weapons” (poziom I): {"Ferro": "20 RPM", …}.

    Infoboksy części broni podają liczbę z paska w grze (Ferro 6.6, Aphelion 9) zamiast RPM; tabela ma RPM.
    Wiersz: „| {{ILink|Kettle||160|Kettle IV}}”, potem „| ammo || tryb || obrażenia || szybkostrzelność || …”.
    """
    out = {}
    for row in re.split(r"\n\|-", text):
        link = re.search(r"\{\{ILink\|([^|}]+)", row)
        cells = next((ln for ln in row.splitlines() if ln.startswith("|") and "||" in ln and "ILink" not in ln), None)
        if not link or not cells:
            continue
        parts = [c.strip() for c in cells[1:].split("||")]
        if len(parts) >= 4 and parts[3]:
            out[weapon_base(link.group(1).strip())] = parts[3]
    return out


def durability(fields):
    """Wytrzymałość na poziomach (durability1…4), bez pustych na końcu."""
    levels = [stat_pieces(fields.get(f"durability{i}")) for i in range(1, 5)]
    known = [pieces[0] if pieces else None for pieces in levels]
    while known and known[-1] is None:
        known.pop()
    return known


def parse_perks(text):
    """Bonusy z ulepszeń (Weapon upgrades), poziomy 2–4: {"2": ["…"], …}."""
    body = template_body(text, "Weapon upgrades")
    if not body:
        return {}
    fields = template_args(body)
    perks = {str(level): [clean_src(x) for x in re.split(r"<br\s*/?>", fields.get(f"level{level}-perks", "")) if clean_src(x)]
             for level in (2, 3, 4)}
    return {level: texts for level, texts in perks.items() if texts}


def parse_repair(text):
    """Sekcja „Repairing” strony broni: koszt naprawy i ile przywraca, dla każdego poziomu.

    {"I": {"in": [["Metal Parts", 3], ["Rubber Parts", 2]], "dur": "+50"}, …}. Wiersz tabeli to trzy komórki
    po „|-”: nazwa z poziomem, koszt („3× [[Metal Parts]]<br>2× [[Rubber Parts]]”), przywracana wytrzymałość.
    """
    section = re.search(r"==\s*Repairing\s*==(.*?)(?:\n==[^=]|\Z)", text, re.S)
    if not section:
        return {}
    out = {}
    for row in re.split(r"\n\|-", section.group(1))[1:]:
        cells = [c.strip() for ln in row.strip().splitlines() if ln.startswith("|") and not ln.startswith("|}")
                 for c in ln[1:].split("||")]
        if len(cells) < 3:
            continue
        level = re.search(r"\s(I|II|III|IV|V)\s*$", clean_src(cells[0]))
        cost = [[clean_src(name).strip(), int(qty)] for qty, name in re.findall(r"(\d+)\s*[×x]\s*\[\[([^\]|]+)", cells[1])]
        if cost:
            out[level.group(1) if level else "I"] = {"in": cost, "dur": clean_src(cells[2])}
    return out


def parse_weapon(text):
    """Strona broni: infobox (typ, amunicja, tryb ognia, statystyki), bonusy z ulepszeń i naprawa.
    Statystyki są tekstem, jak na wiki, po jednym na poziom, gdy wiki podaje je osobno (przeliczenia robi strona)."""
    box = template_body(text, "Infobox weapon")
    if box is None:
        return None
    fields = template_args(box)
    facts = {name: clean_src(fields.get(source) or "") for name, source in WEAPON_FACTS.items()}
    stats = {name: pieces for name in WEAPON_STATS if (pieces := stat_pieces(fields.get(name)))}
    if levels := durability(fields):
        stats["durability"] = levels
    out = {name: fact for name, fact in facts.items() if fact}
    out["stats"] = stats
    if perks := parse_perks(text):
        out["perks"] = perks
    if repair := parse_repair(text):
        out["repair"] = repair
    return out


def fetch_rarities():
    """{broń: rzadkość}: bronie nie mają wpisów w tabeli items, rozpoznajemy je po kategorii wiki."""
    rarities = {weapon: None for weapon in category_members("Category:Weapons")}
    for rarity in RARITIES:
        rarities.update({weapon: rarity for weapon in category_members(f"Category:{rarity} Weapons")})
    return rarities


def fetch_weapons(names):
    """Statystyki broni z infoboksów jej stron (Kettle, Aphelion…); gdy wiki nie odpowie: None."""
    try:
        pages = pages_wikitext(sorted(names))
        weapons = {name: weapon for name in sorted(pages) if (weapon := parse_weapon(pages[name]))}
        for name, rpm in parse_weapons_table(wikitext("Weapons")).items():
            if name in weapons:
                weapons[name]["rpm"] = rpm
    except Exception as e:  # noqa: BLE001 – statystyki to dodatek, nie mogą zatrzymać pobierania
        print(f"UWAGA: strony broni: {e}; zostawiam poprzednie statystyki.")
        return None
    return weapons


def parse_mods(rows):
    """Tabela Cargo weaponMods: slot moda, jego efekty (pole „function” rozdzielane @) i bronie, do których pasuje
    (nazwy broni bez poziomu, np. „Kettle”)."""
    out = []
    for row in rows:
        name = (row.get("name") or "").strip()
        if not name:
            continue
        effects = [clean_src(x.strip()) for x in (row.get("function") or "").split("@")]
        weapons = row.get("compatible weapons") or row.get("compatible_weapons") or ""
        out.append({"name": name, "slot": (row.get("slot") or "").strip() or None, "fx": [x for x in effects if x],
                    "weapons": [w.strip() for w in weapons.split(",") if w.strip()]})
    return sorted(out, key=lambda mod: mod["name"])


def fetch_mods():
    return parse_mods(cargo("weaponMods", "name,slot,function,compatible_weapons"))
