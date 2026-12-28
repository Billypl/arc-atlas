"""Amplifikacje (broń na poziomie V). Są tylko w tekście dwóch stron wiki, nie w Cargo."""
import re

from .api import wikitext
from .text import B3, LINKED, clean_src, quantity

AMP_NAME = re.compile(r"^!.*\|\s*([^|\n]+?)\s*$", re.M)
# Moduł amplifikacji zależy od rzadkości broni (tabela „Upgrading” na stronie „Amplified Weapons”).
TIER = {"Common": "I", "Uncommon": "II", "Rare": "III", "Epic": "IV", "Legendary": "V"}


def bold(label, value):
    """Pogrubiona linia tabelki: '''Materials:''' i to, co po niej."""
    return re.compile(B3 + label + ":" + B3 + value)


MATERIALS = bold("Materials", r"(.*)")
RESEARCH = bold("Research", r"\s*\[\[(?:[^\]|]*\|)?([^\]]+)\]\]")
REQUIRES = bold("Requires", r"\s*([^<\n]+)")
CONFLICTS = bold("Conflicts", r"\s*([^<\n]+)")


def weapon_blocks(text):
    """(pola linku, tabelki) dla każdej broni na stronie „Amplified Weapons”.

    Blok broni zaczyna się od {{ILink|…|2=Kettle V|…|4=Kettle_IV}}, a każda amplifikacja to tabelka z nagłówkiem
    „! … | Nazwa” i pogrubionymi liniami Materials, Research, Requires, Conflicts."""
    for block in re.split(r"\{\{ILink\|", text)[1:]:
        head = block.split("}}", 1)[0]
        fields = dict(a.split("=", 1) for a in head.split("|") if "=" in a)
        yield fields, [t.split("\n|}", 1)[0] for t in re.split(r"\n\{\|", block)[1:]]


def first_group(pattern, text):
    m = pattern.search(text)
    return m.group(1).strip() if m else None


def parse_amplified(text):
    """Dla każdej broni na poziomie V jej amplifikacje i ich materiały.
    Zwraca (amplifikacje, ulepszenia do V jako [broń V, broń bazowa])."""
    amps, levels = [], []
    for fields, tables in weapon_blocks(text):
        weapon, base = fields.get("2", "").strip(), fields.get("4", "").replace("_", " ").strip()
        if not weapon:
            continue
        if base:
            levels.append([weapon, base])
        for table in tables:
            name, materials = AMP_NAME.search(table), MATERIALS.search(table)
            if not (name and materials):
                continue
            links = {"research": first_group(RESEARCH, table), "requires": first_group(REQUIRES, table)}
            amps += [{"weapon": weapon, "amp": name.group(1), "item": item.strip(), "qty": quantity(qty), **links}
                     for qty, item in LINKED.findall(materials.group(1))]
    return amps, levels


def parse_amp_effects(text):
    """Ta sama strona: co amplifikacja robi na danej broni. Opis (pierwsza linia komórki), zmiany statystyk
    (punkty „* …”) i Conflicts: amplifikacje albo sloty modów („Magazine Mod”), których nie da się mieć razem z nią.
    Jeden wpis na parę broń + amplifikacja (te same efekty mogą się różnić między broniami)."""
    out = []
    for fields, tables in weapon_blocks(text):
        weapon = fields.get("2", "").strip()
        if not weapon:
            continue
        for table in tables:
            name = AMP_NAME.search(table)
            if not name or "Materials:" not in table:
                continue
            out.append({"weapon": weapon, "amp": name.group(1), **effects_in(table)})
    return out


def effects_in(table):
    cells = table.split("\n|-", 2)
    lines = [ln.strip() for ln in cells[1].splitlines()] if len(cells) > 1 else []
    described = [ln for ln in lines if ln.startswith("|") and ln.strip("| ")]
    effects = [clean_src(ln.lstrip("* ").strip()) for ln in lines if ln.startswith("*")]
    conflicts = first_group(CONFLICTS, table) or ""
    return {"desc": clean_src(described[0].lstrip("| ").strip()) if described else "",
            "fx": [x for x in effects if x],
            "conflicts": [c.strip() for c in conflicts.split(",") if c.strip()]}


def parse_amp_research(text):
    """Strona „Amplified Research”: koszt każdego projektu badawczego (krok 2) i amplifikacja, którą odblokowuje."""
    out = []
    for part in re.split(r"^=== " + B3, text, flags=re.M)[1:]:
        name = part.split(B3, 1)[0].strip()
        unlocks = re.search(r"^\|\s*(?!valign)([^|\n][^\n]*)$", part, re.M)
        task = research_task(part)
        out += [{"project": name, "unlocks": unlocks.group(1).strip() if unlocks else None,
                 "item": item.strip(), "qty": quantity(qty), **({"task": task} if task else {})}
                for qty, item in research_cost(part)]
    return out


def step(part, number, end):
    """Treść zakładki „Step N =” projektu; brak: pusty tekst."""
    return part.split(f"Step {number} =", 1)[1].split(end, 1)[0] if f"Step {number} =" in part else ""


def research_task(part):
    """Krok 1: zadanie do wykonania (lista punktów, czasem z dopiskiem w nawiasie, np. „(In one round)”)."""
    lines = [clean_src(re.sub(r"^\*+\s*", "", ln.strip())) for ln in step(part, 1, "|-|").splitlines() if ln.strip()]
    return [ln for ln in lines if ln]


def research_cost(part):
    """Krok 2: [(ile, przedmiot), …], z punktami badań na końcu."""
    text = step(part, 2, "</tabber>")
    points = re.search(r"\*\s*([\d,]+)\s+Research Points", text)
    return LINKED.findall(text) + ([(points.group(1), "Research Points")] if points else [])


def fetch_amplified(previous):
    """Amplifikacje, ich efekty, badania i ulepszenia do V. Gdy parser nic nie znajdzie (ktoś przebudował stronę),
    bierze poprzednie dane i ostrzega, zamiast je zgubić."""
    page = wikitext("Amplified Weapons")
    amps, levels = parse_amplified(page)
    research = parse_amp_research(wikitext("Amplified Research"))
    effects = parse_amp_effects(page)
    if not effects:
        effects = previous.get("ampfx", [])
        print(f"UWAGA: nie znalazłem efektów amplifikacji, zostawiam poprzednie ({len(effects)}).")
    if not amps:
        amps = previous.get("amps", [])
        levels = [[r["out"], r["in"][0][0]] for r in previous.get("recipes", []) if r.get("amplified")]
        print(f"UWAGA: nie znalazłem amplifikacji na stronie Amplified Weapons, zostawiam poprzednie ({len(amps)}).")
    if not research:
        research = previous.get("research", [])
        print(f"UWAGA: nie znalazłem badań na stronie Amplified Research, zostawiam poprzednie ({len(research)}).")
    return {"amps": amps, "levels": levels, "research": research, "effects": effects}


def upgrade_recipes(levels, known, rarity_of):
    """Ulepszenie do V jako zwykły przepis: broń z poprzedniego poziomu + moduł amplifikacji. Graf i kalkulator
    liczą je jak inne ulepszenia. `known`: bronie, które już mają przepis."""
    out = []
    for weapon, base in levels:
        tier = TIER.get(rarity_of(base) or "")
        if weapon in known or not tier:
            continue
        out.append({"out": weapon, "qty": 1, "in": [[base, 1], [f"Amplification Module Mk. {tier}", 1]],
                    "stations": ["Gunsmith 4"], "blueprint": None, "skill": None, "amplified": True})
    return out
