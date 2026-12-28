#!/usr/bin/env python3
"""Pobiera dane craftingu i recyklingu z ARC Raiders Wiki (Cargo API) do data.json.

Użycie:  python3 fetch_data.py [ścieżka_wyjściowa]   (domyślnie: data.json obok skryptu)
Uruchom ponownie po aktualizacji wiki, żeby odświeżyć dane.
"""
import html
import json
import os
import re
import shutil
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

# W repo pliki z gry i data.json są w data/, a ikony w assets/icons/. Na Pi skrypt leży w jednym katalogu z plikami z gry,
# a ikony zapisuje obok data.json podanego w argumencie.
HERE = Path(__file__).resolve().parent
IN_REPO = not (HERE / "gamedata.json").exists()
DATA = HERE.parent.parent / "data" if IN_REPO else HERE
ICONS = HERE.parent.parent / "assets/icons" if IN_REPO and len(sys.argv) < 2 else None

API = "https://arcraiders.wiki/w/api.php"
UA = "arc-crafting-graph/1.0 (personal crafting helper)"
PAGE = 500


def cargo(table, fields, where=None):
    """Zwraca wszystkie wiersze tabeli Cargo (z paginacją)."""
    rows, offset = [], 0
    while True:
        params = {
            "action": "cargoquery", "format": "json", "tables": table,
            "fields": fields, "limit": PAGE, "offset": offset,
        }
        if where:
            params["where"] = where
        url = API + "?" + urllib.parse.urlencode(params)
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=60) as r:
            data = json.load(r)
        if "error" in data:
            raise RuntimeError(f"{table}: {data['error']}")
        batch = [{k: html.unescape(v) if isinstance(v, str) else v
                  for k, v in row["title"].items()} for row in data["cargoquery"]]
        rows += batch
        if len(batch) < PAGE:
            return rows
        offset += PAGE
        time.sleep(0.5)


def category_members(cat):
    """Tytuły stron (przestrzeń główna) w kategorii wiki."""
    out, cont = [], {}
    while True:
        params = {"action": "query", "format": "json", "list": "categorymembers",
                  "cmtitle": cat, "cmnamespace": 0, "cmlimit": 500, **cont}
        req = urllib.request.Request(API + "?" + urllib.parse.urlencode(params), headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=60) as r:
            data = json.load(r)
        out += [m["title"] for m in data.get("query", {}).get("categorymembers", [])]
        if "continue" not in data:
            return out
        cont = data["continue"]


def wikitext(page):
    """Surowy wikitext strony."""
    params = {"action": "parse", "format": "json", "page": page, "prop": "wikitext"}
    req = urllib.request.Request(API + "?" + urllib.parse.urlencode(params), headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)["parse"]["wikitext"]["*"]


def pages_wikitext(titles):
    """Wikitext wielu stron naraz, po 50 na zapytanie (limit API), zamiast jednego zapytania na stronę.
    Przekierowania są rozwijane, a wynik jest pod tytułem, o który pytaliśmy."""
    out, titles = {}, list(titles)
    for i in range(0, len(titles), 50):
        chunk = titles[i:i + 50]
        params = {"action": "query", "format": "json", "formatversion": 2, "prop": "revisions",
                  "rvprop": "content", "rvslots": "main", "redirects": 1, "titles": "|".join(chunk)}
        req = urllib.request.Request(API, data=urllib.parse.urlencode(params).encode(), headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=60) as r:
            q = json.load(r)["query"]
        back = {t: t for t in chunk}
        for k in ("normalized", "redirects"):
            for m in q.get(k, []):
                back[m["to"]] = back.get(m["from"], m["from"])
        for pg in q.get("pages", []):
            if pg.get("revisions"):
                out[back.get(pg["title"], pg["title"])] = pg["revisions"][0]["slots"]["main"]["content"]
        time.sleep(0.5)
    return out


# Pozycje sekcji „Sources”, które strona dokłada sama z innych danych: crafting i recykling mamy z Cargo,
# nagrody z questów i projektów też (questItems/projectItems z context=reward).
# Sam link do Research Station przy blueprintach to przepis badawczy, który też jest w Cargo.
SRC_SKIP = re.compile(r"^(crafting|recycling|salvaging|recycling or salvaging.*|quests?:?|projects?:?"
                      r"|\[\[Workshop[^\]]*\]\])$", re.I)


def clean_src(t):
    """Jedna pozycja listy źródeł jako zwykły tekst; linki zostają jako [[Cel]] / [[Cel|etykieta]]."""
    t = re.sub(r"\{\{Price\|([\d,]+)(?:\|([^|}=]+)(?=[|}]))?[^}]*\}\}",
               lambda m: f"{m.group(1)} {(m.group(2) or 'Coins').strip()}", t)
    t = re.sub(r"\{\{[^{}]*\}\}", "", t)
    t = re.sub(r"<br\s*/?>", ", ", t)
    t = re.sub(r"<[^>]+>", "", t).replace(B3, "").replace("''", "")
    t = re.sub(r"\[\[(?:File|Plik):[^\]]*\]\]", "", t)
    t = re.sub(r"\s+", " ", t).strip(" :,")
    return html.unescape(t)


def parse_sources(text):
    """Sekcja == Sources == jako drzewo [[tekst, [dzieci]], …] (zagnieżdżenie z liczby gwiazdek)."""
    m = re.search(r"^==\s*Sources?\s*==\s*$(.*?)(?=^==[^=])", text + "\n==", re.S | re.M)
    if not m:
        return []
    root = []
    stack = [(0, root)]
    for line in m.group(1).splitlines():
        lm = re.match(r"^(\*+)\s*(.*)$", line.strip())
        if not lm:
            continue
        depth, t = len(lm.group(1)), clean_src(lm.group(2))
        while stack[-1][0] >= depth:
            stack.pop()
        if not t or (depth == 1 and SRC_SKIP.match(t)):
            stack.append((depth, []))  # dzieci pominiętej pozycji też pomijamy
            continue
        node = [t, []]
        stack[-1][1].append(node)
        stack.append((depth, node[1]))
    return root


LINKED = re.compile(r"([\d,]+)\s*\[\[([^\]|#]+)(?:[^\]]*)\]\]")
TIER = {"Common": "I", "Uncommon": "II", "Rare": "III", "Epic": "IV", "Legendary": "V"}
B3 = "'" * 3  # pogrubienie w wikitekście


def parse_amplified(text):
    """Strona „Amplified Weapons”: dla każdej broni na poziomie V jej amplifikacje i ich materiały.

    Tych danych nie ma w Cargo, tylko w tekście strony: blok broni zaczyna się od {{ILink|…|2=Kettle V|…|4=Kettle_IV}},
    a każda amplifikacja to tabelka z nagłówkiem „! … | Nazwa” i pogrubionymi liniami Materials, Research, Requires.
    Zwraca (amplifikacje, ulepszenia do V jako [broń V, broń bazowa])."""
    amps, levels = [], []
    for b in re.split(r"\{\{ILink\|", text)[1:]:
        head = b.split("}}", 1)[0]
        args = dict(a.split("=", 1) for a in head.split("|") if "=" in a)
        weapon, base = args.get("2", "").strip(), args.get("4", "").replace("_", " ").strip()
        if not weapon:
            continue
        if base:
            levels.append([weapon, base])
        for t in re.split(r"\n\{\|", b)[1:]:
            t = t.split("\n|}", 1)[0]
            m = re.search(r"^!.*\|\s*([^|\n]+?)\s*$", t, re.M)
            mat = re.search(B3 + r"Materials:" + B3 + r"(.*)", t)
            if not (m and mat):
                continue
            res = re.search(B3 + r"Research:" + B3 + r"\s*\[\[(?:[^\]|]*\|)?([^\]]+)\]\]", t)
            req = re.search(B3 + r"Requires:" + B3 + r"\s*([^<\n]+)", t)
            for qty, item in LINKED.findall(mat.group(1)):
                amps.append({"weapon": weapon, "amp": m.group(1), "item": item.strip(), "qty": num(qty.replace(",", ""), default=1),
                             "research": res.group(1).strip() if res else None,
                             "requires": req.group(1).strip() if req else None})
    return amps, levels


def parse_amp_effects(text):
    """Ta sama strona „Amplified Weapons”: co amplifikacja robi na danej broni. Opis (pierwsza linia komórki),
    zmiany statystyk (punkty „* …”) i Conflicts: amplifikacje albo sloty modów („Magazine Mod”), których nie da
    się mieć razem z nią. Jeden wpis na parę broń + amplifikacja (te same efekty mogą się różnić między broniami)."""
    out = []
    for b in re.split(r"\{\{ILink\|", text)[1:]:
        head = b.split("}}", 1)[0]
        args = dict(a.split("=", 1) for a in head.split("|") if "=" in a)
        weapon = args.get("2", "").strip()
        if not weapon:
            continue
        for t in re.split(r"\n\{\|", b)[1:]:
            t = t.split("\n|}", 1)[0]
            m = re.search(r"^!.*\|\s*([^|\n]+?)\s*$", t, re.M)
            if not m or "Materials:" not in t:
                continue
            cell = t.split("\n|-", 2)[1] if t.count("\n|-") >= 1 else ""
            lines = [ln.strip() for ln in cell.splitlines()]
            desc = next((clean_src(ln.lstrip("| ").strip()) for ln in lines if ln.startswith("|") and ln.strip("| ")), "")
            fx = [clean_src(ln.lstrip("* ").strip()) for ln in lines if ln.startswith("*")]
            con = re.search(B3 + r"Conflicts:" + B3 + r"\s*([^<\n]+)", t)
            out.append({"weapon": weapon, "amp": m.group(1), "desc": desc, "fx": [x for x in fx if x],
                        "conflicts": [c.strip() for c in con.group(1).split(",") if c.strip()] if con else []})
    return out


def template_body(text, name):
    """Treść szablonu {{name …}} (z zagnieżdżonymi {{…}}), bez nawiasów; brak: None."""
    i = text.find("{{" + name)
    if i < 0:
        return None
    depth, j = 0, i
    while j < len(text):
        if text.startswith("{{", j):
            depth += 1
            j += 2
        elif text.startswith("}}", j):
            depth -= 1
            j += 2
            if depth == 0:
                return text[i + 2:j - 2]
        else:
            j += 1
    return None


def template_args(body):
    """Pola „| klucz = wartość” szablonu (wartość może ciągnąć się przez kilka linii)."""
    out = {}
    for m in re.finditer(r"^\|\s*([\w-]+)\s*=(.*?)(?=^\||\Z)", body, re.S | re.M):
        out[m.group(1)] = m.group(2).strip()
    return out


WEAPON_STATS = ("damage", "firerate", "magsize", "reloadtime", "range", "headshotmultiplier",
                "stability", "agility", "stealth", "weight")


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
        m = re.search(r"\{\{ILink\|([^|}]+)", row)
        cells = next((ln for ln in row.splitlines() if ln.startswith("|") and "||" in ln and "ILink" not in ln), None)
        if not m or not cells:
            continue
        parts = [c.strip() for c in cells[1:].split("||")]
        if len(parts) >= 4 and parts[3]:
            out[weapon_name(m.group(1).strip())] = parts[3]
    return out


def weapon_name(n):
    return re.sub(r"\s+(I|II|III|IV|V)$", "", n)


def parse_weapon(text):
    """Strona broni: infobox (typ, amunicja, tryb ognia, statystyki) i bonusy z ulepszeń (Weapon upgrades, poziomy 2–4).
    Statystyki są tekstem, jak na wiki, po jednym na poziom, gdy wiki podaje je osobno (przeliczenia robi strona)."""
    box = template_body(text, "Infobox weapon")
    if box is None:
        return None
    a = template_args(box)
    stats = {k: p for k in WEAPON_STATS if (p := stat_pieces(a.get(k)))}
    dur = [stat_pieces(a.get(f"durability{i}")) for i in range(1, 5)]
    if any(dur):
        stats["durability"] = [d[0] if d else None for d in dur]
        while stats["durability"] and stats["durability"][-1] is None:
            stats["durability"].pop()
    out = {k: clean_src(a[src]) for k, src in (("type", "type"), ("ammo", "ammo"), ("mode", "firingmode"),
                                                 ("arc", "ARCarmorpenetr"), ("trait", "SpecialTrait"))
           if clean_src(a.get(src) or "")}
    out["stats"] = stats
    up = template_body(text, "Weapon upgrades")
    if up:
        ua = template_args(up)
        perks = {str(lv): [clean_src(x) for x in re.split(r"<br\s*/?>", ua.get(f"level{lv}-perks", "")) if clean_src(x)]
                 for lv in (2, 3, 4)}
        perks = {k: v for k, v in perks.items() if v}
        if perks:
            out["perks"] = perks
    rep = parse_repair(text)
    if rep:
        out["repair"] = rep
    return out


def parse_repair(text):
    """Sekcja „Repairing” strony broni: koszt naprawy i ile przywraca, dla każdego poziomu.

    {"I": {"in": [["Metal Parts", 3], ["Rubber Parts", 2]], "dur": "+50"}, …}. Wiersz tabeli to trzy komórki
    po „|-”: nazwa z poziomem, koszt („3× [[Metal Parts]]<br>2× [[Rubber Parts]]”), przywracana wytrzymałość.
    """
    m = re.search(r"==\s*Repairing\s*==(.*?)(?:\n==[^=]|\Z)", text, re.S)
    if not m:
        return {}
    out = {}
    for row in re.split(r"\n\|-", m.group(1))[1:]:
        cells = [c.strip() for ln in row.strip().splitlines() if ln.startswith("|") and not ln.startswith("|}")
                 for c in ln[1:].split("||")]
        if len(cells) < 3:
            continue
        lv = re.search(r"\s(I|II|III|IV|V)\s*$", clean_src(cells[0]))
        cost = [[clean_src(n).strip(), int(q)] for q, n in re.findall(r"(\d+)\s*[×x]\s*\[\[([^\]|]+)", cells[1])]
        if cost:
            out[lv.group(1) if lv else "I"] = {"in": cost, "dur": clean_src(cells[2])}
    return out


def parse_mods(rows):
    """Tabela Cargo weaponMods: slot moda, jego efekty (pole „function” rozdzielane @) i bronie, do których pasuje."""
    out = []
    for r in rows:
        name = (r.get("name") or "").strip()
        if not name:
            continue
        fx = [clean_src(x.strip()) for x in (r.get("function") or "").split("@")]
        out.append({"name": name, "slot": (r.get("slot") or "").strip() or None, "fx": [x for x in fx if x],
                    "weapons": [w.strip() for w in (r.get("compatible weapons") or r.get("compatible_weapons") or "").split(",") if w.strip()]})
    return sorted(out, key=lambda m: m["name"])


def parse_amp_research(text):
    """Strona „Amplified Research”: koszt każdego projektu badawczego (krok 2) i amplifikacja, którą odblokowuje."""
    out = []
    for part in re.split(r"^=== " + B3, text, flags=re.M)[1:]:
        name = part.split(B3, 1)[0].strip()
        un = re.search(r"^\|\s*(?!valign)([^|\n][^\n]*)$", part, re.M)
        step2 = part.split("Step 2 =", 1)[1].split("</tabber>", 1)[0] if "Step 2 =" in part else ""
        items = LINKED.findall(step2)
        # Krok 1: zadanie do wykonania (lista punktów, czasem z dopiskiem w nawiasie, np. „(In one round)”).
        step1 = part.split("Step 1 =", 1)[1].split("|-|", 1)[0] if "Step 1 =" in part else ""
        task = [clean_src(re.sub(r"^\*+\s*", "", ln.strip())) for ln in step1.splitlines() if ln.strip()]
        task = [t for t in task if t]
        rp = re.search(r"\*\s*([\d,]+)\s+Research Points", step2)
        if rp:
            items.append((rp.group(1), "Research Points"))
        for qty, item in items:
            out.append({"project": name, "unlocks": un.group(1).strip() if un else None,
                        "item": item.strip(), "qty": num(qty.replace(",", ""), default=1),
                        **({"task": task} if task else {})})
    return out


def num(v, cast=int, default=None):
    try:
        return cast(v)
    except (TypeError, ValueError):
        return default


ROMAN = {"I": "1", "II": "2", "III": "3", "IV": "4", "V": "5"}


def norm_station(s):
    s = s.strip()
    if not s:
        return None
    m = re.match(r"^(.*?)\s+([IV]+)$", s)
    if m and m.group(2) in ROMAN:
        s = f"{m.group(1)} {ROMAN[m.group(2)]}"
    if s == "Workbench":
        s = "Workbench 1"
    return s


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


# ---------- ikony przedmiotów ----------
# Obrazki przedmiotów z wiki (pole image tabeli Cargo items), zmniejszone przez samą wiki (imageinfo z iiurlwidth,
# miniatury .webp) do dwóch rozmiarów: mały do kafelków w wierszach (obrazek 30 px na ekranie), duży do kafelka
# w nagłówku (obrazek 94 px). Oba to około 2× rozmiar na ekranie. Leżą w icons/<rozmiar>/<nazwa> obok data.json, a icons/manifest.json
# pamięta sha1 pliku z wiki: niezmienionych nie pobieramy drugi raz.
ICON_SIZES = (64, 192)
ICON_HOST = "arcraiders.wiki"
ICON_MAX_BYTES = 2_000_000
ICON_WORKERS = 3  # grzecznie: najwyżej 3 pobrania naraz, z przerwą po każdym
ICON_DELAY = 0.25


def api_query(params):
    """action=query (POST, bo listy tytułów bywają długie), formatversion 2; skleja strony z kontynuacji."""
    pages, cont = [], {}
    while True:
        p = {"action": "query", "format": "json", "formatversion": 2, **params, **cont}
        req = urllib.request.Request(API, data=urllib.parse.urlencode(p).encode(), headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=60) as r:
            data = json.load(r)
        if "error" in data:
            raise RuntimeError(f"query: {data['error']}")
        q = data.get("query", {})
        pages += q.get("pages", [])
        if "continue" not in data:
            q["pages"] = pages
            return q
        cont = data["continue"]
        time.sleep(0.5)


def file_name(s):
    """„File:ARC_Alloy.png”, „ARC_Alloy.png” -> „ARC Alloy.png”: nazwa pliku na wiki bez przestrzeni nazw,
    zapisana jak tytuł MediaWiki (spacje, pierwsza litera wielka)."""
    s = re.sub(r"^(?:File|Image|Plik)\s*:", "", (s or "").strip(), flags=re.I).replace("_", " ").strip()
    return s[:1].upper() + s[1:] if s else None


def icon_slug(file):
    """Nazwa pliku ikony bez rozszerzenia: „ARC Alloy.png” -> „arc-alloy” (te same zasady co slug strony)."""
    stem = file.rsplit(".", 1)[0] if "." in file else file
    s = unicodedata.normalize("NFKD", stem.lower())
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-") or "icon"


def weapon_base(name):
    """„Anvil IV” -> „Anvil”: strona broni bez poziomu."""
    return re.sub(r"\s+(I|II|III|IV|V)$", "", name)


def parse_imageinfo(q):
    """Wynik prop=imageinfo -> {plik: {"sha1", "ts", "thumb"}}; pliki, których nie ma na wiki, pominięte."""
    out = {}
    for pg in q.get("pages", []):
        info = pg.get("imageinfo")
        if pg.get("missing") or not info:
            continue
        i = info[0]
        thumb = i.get("thumburl") or i.get("url")
        if thumb:
            out[file_name(pg["title"])] = {"sha1": i.get("sha1"), "ts": i.get("timestamp"), "thumb": thumb}
    return out


def parse_pageimages(q, asked):
    """Wynik prop=pageimages -> {tytuł, o który pytaliśmy: plik głównego obrazka strony}; rozwija przekierowania."""
    back = {t: t for t in asked}
    for k in ("normalized", "redirects"):
        for m in q.get(k, []):
            back[m["to"]] = back.get(m["from"], m["from"])
    return {back.get(pg["title"], pg["title"]): file_name(pg["pageimage"])
            for pg in q.get("pages", []) if pg.get("pageimage")}


def pick_image(name, cargo_img, own_files, page_img):
    """Plik ikony przedmiotu: pole image z Cargo items; bez niego (bronie nie mają wierszy w items) plik nazwany
    jak przedmiot („Anvil I.png”), potem główny obrazek jego strony, a na koniec strony broni bez poziomu
    (dla „Anvil V”: obrazek strony „Anvil”)."""
    if cargo_img.get(name):
        return cargo_img[name]
    own = file_name(f"{name}.png")
    if own in own_files:
        return own
    return page_img.get(name) or page_img.get(weapon_base(name))


def imageinfo(files, width=None):
    """imageinfo wielu plików, po 50 na zapytanie; width: miniatura o tej szerokości (skaluje sama wiki)."""
    out, files = {}, list(files)
    for i in range(0, len(files), 50):
        params = {"prop": "imageinfo", "iiprop": "url|sha1|timestamp",
                  "titles": "|".join("File:" + f for f in files[i:i + 50])}
        if width:
            params["iiurlwidth"] = width
        out.update(parse_imageinfo(api_query(params)))
        time.sleep(0.5)
    return out


def page_images(titles):
    """Główny obrazek (pageimages) wielu stron, po 50 na zapytanie."""
    out, titles = {}, list(dict.fromkeys(titles))
    for i in range(0, len(titles), 50):
        chunk = titles[i:i + 50]
        out.update(parse_pageimages(api_query({"prop": "pageimages", "piprop": "name", "pilimit": 50,
                                               "redirects": 1, "titles": "|".join(chunk)}), chunk))
        time.sleep(0.5)
    return out


def item_images(names, cargo_img):
    """{przedmiot: plik ikony na wiki} dla wszystkich przedmiotów, które ją mają (zob. pick_image)."""
    rest = [n for n in names if not cargo_img.get(n)]
    own = set(imageinfo(file_name(f"{n}.png") for n in rest)) if rest else set()
    still = [n for n in rest if file_name(f"{n}.png") not in own]
    pimg = page_images(still + [weapon_base(n) for n in still]) if still else {}
    out = {}
    for n in names:
        f = pick_image(n, cargo_img, own, pimg)
        if f:
            out[n] = f
    return out


def icon_names(files, sha1, old):
    """{plik: nazwa ikony bez rozszerzenia}: stała między uruchomieniami (z manifestu), a gdy dwa pliki dają
    ten sam slug, drugi dostaje dopisek z sha1."""
    out, used = {}, set()
    for f in sorted(files):
        name = (old.get(f) or {}).get("name")
        if not name or name in used:
            name = icon_slug(f)
            if name in used:
                name = f"{name}-{(sha1.get(f) or '')[:8] or len(used)}"
        used.add(name)
        out[f] = name
    return out


def download(url, dest):
    """Pobiera miniaturę z wiki do dest (najpierw do .part, potem podmiana: nigdy pół pliku)."""
    u = urllib.parse.urlparse(url)
    if u.scheme != "https" or u.hostname != ICON_HOST:
        raise ValueError(f"obcy adres miniatury: {url}")
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            body = r.read(ICON_MAX_BYTES + 1)
        if len(body) > ICON_MAX_BYTES:
            raise ValueError(f"za duży plik: {url}")
        part = dest.with_name(dest.name + ".part")
        part.write_bytes(body)
        os.replace(part, dest)
    finally:
        time.sleep(ICON_DELAY)


def sync_icons(images, icons_dir):
    """Pobiera brakujące albo zmienione miniatury plików z images ({przedmiot: plik}) do icons/<rozmiar>/.

    Zwraca {plik: nazwa ikony z rozszerzeniem} dla plików, które mają na dysku wszystkie rozmiary. Nieudane
    pobranie jednego pliku nie zatrzymuje reszty: zostaje poprzednia wersja (jeśli była), a manifest zachowuje
    jej sha1, więc następne uruchomienie spróbuje znowu."""
    files = sorted(set(images.values()))
    man_path = icons_dir / "manifest.json"
    try:
        old = json.loads(man_path.read_text(encoding="utf-8")).get("files", {})
    except (OSError, ValueError, AttributeError):
        old = {}
    info = {w: imageinfo(files, w) for w in ICON_SIZES}
    sha1 = {f: info[ICON_SIZES[0]].get(f, {}).get("sha1") for f in files}
    names = icon_names([f for f in files if all(f in info[w] for w in ICON_SIZES)], sha1, old)
    if files and not names:
        raise RuntimeError("wiki nie zwróciła żadnej miniatury")
    for w in ICON_SIZES:
        (icons_dir / str(w)).mkdir(parents=True, exist_ok=True)

    def ext(url):
        e = Path(urllib.parse.urlparse(url).path).suffix.lower()
        return e if e in (".webp", ".png", ".jpg", ".jpeg", ".gif") else ".png"

    # Jedno rozszerzenie na plik (z dużej miniatury): mała i duża muszą się nazywać tak samo.
    icon = {f: names[f] + ext(info[ICON_SIZES[-1]][f]["thumb"]) for f in names}
    jobs = []
    for f in names:
        o = old.get(f) or {}
        for w in ICON_SIZES:
            dest = icons_dir / str(w) / icon[f]
            if o.get("sha1") == sha1[f] and o.get("icon") == icon[f] and dest.is_file():
                continue
            jobs.append((f, w, info[w][f]["thumb"], dest))
    print(f"  ikony: {len(names)} plików, do pobrania {len(jobs)} miniatur")

    failed = set()

    def run(job):
        f, w, url, dest = job
        try:
            download(url, dest)
        except Exception as e:  # noqa: BLE001 – jedna ikona nie może zatrzymać reszty
            failed.add(f)
            print(f"  UWAGA: ikona {f} ({w}px): {e}")

    with ThreadPoolExecutor(max_workers=ICON_WORKERS) as pool:
        list(pool.map(run, jobs))

    manifest, ok = {}, {}
    for f in names:
        o = old.get(f) or {}
        have = all((icons_dir / str(w) / icon[f]).is_file() for w in ICON_SIZES)
        if f in failed:
            # zostaje poprzednia wersja (o ile jest cała); stary sha1 wymusi ponowną próbę
            prev_icon = o.get("icon")
            if prev_icon and all((icons_dir / str(w) / prev_icon).is_file() for w in ICON_SIZES):
                manifest[f] = o
                ok[f] = prev_icon
            continue
        if have:
            manifest[f] = {"name": names[f], "icon": icon[f], "sha1": sha1[f], "ts": info[ICON_SIZES[0]][f]["ts"]}
            ok[f] = icon[f]
    # Stare miniatury, których nic już nie używa (plik zniknął z wiki albo zmienił rozszerzenie).
    keep = set(ok.values())
    for w in ICON_SIZES:
        for p in (icons_dir / str(w)).iterdir():
            if p.is_file() and p.name not in keep:
                p.unlink()
    # Katalogi rozmiarów, których już nie używamy (po zmianie ICON_SIZES).
    for p in icons_dir.iterdir():
        if p.is_dir() and p.name.isdigit() and int(p.name) not in ICON_SIZES:
            shutil.rmtree(p)
    tmp = man_path.with_name("manifest.json.part")
    tmp.write_text(json.dumps({"sizes": list(ICON_SIZES), "files": manifest}, ensure_ascii=False, indent=1,
                              sort_keys=True) + "\n", encoding="utf-8")
    os.replace(tmp, man_path)
    return ok


def merge_gamedata(weapons: dict, game: dict) -> None:
    """Dokłada do statystyk z wiki wartości z plików gry (gamedata.json z pipeline/datamine).

    Wytrzymałość z gry zastępuje wiki: to dokładne zużycie na strzał dla każdego poziomu z bieżącej łatki.
    Szybkostrzelność, magazynek i przeładowanie na poziomach (g["lv"]) wyliczamy z zestawów jakości,
    ale ich interpretacja jest nasza, więc z gry uzupełniamy tylko to, czego wiki nie podaje.
    Odrzut, rozrzut i wartości na poziomach trafiają do w["game"] (sekcja „Z plików gry”).
    """
    ver = game.get("version")
    for name, g in (game.get("weapons") or {}).items():
        w = weapons.get(name)
        if not w:
            continue
        st = w.setdefault("stats", {})
        lv = g.get("lv") or {}
        extra = {"ver": ver}
        if g.get("shots"):
            st["durability"] = [str(x) for x in g["shots"]]
            extra["burn"] = g.get("burn")
        # wiki bez RPM (Hullcracker „20.3”: liczba z paska w grze)
        if not re.search(r"rpm", w.get("rpm") or "", re.I) and g.get("rpm"):
            if lv.get("rpm") and not any(re.search(r"rpm", x or "", re.I) for x in st.get("firerate") or []):
                st["firerate"] = [f"{x:g} RPM" for x in lv["rpm"]]
                w["rpm"] = st["firerate"][0]
            else:
                w["rpm"] = f"{g['rpm']:g} RPM"
                extra["rpmFill"] = True
        rl = lv.get("reload") or ([g["reload"]] if g.get("reload") else None)
        if not st.get("reloadtime") and not g.get("loop") and rl:
            st["reloadtime"] = [f"{x:g}s" for x in rl]
            extra["reloadFill"] = True
        for k in ("falloff", "rpm", "burst", "lv", "recoil", "disp", "arcArmor", "arcWeak"):
            if g.get(k) is not None:
                extra[k] = g[k]
        if g.get("burnEstimated"):
            extra["burnEstimated"] = True
        w["game"] = extra


def merge_gamedata_amps(ampfx: list, game: dict) -> None:
    """Efekty amplifikacji według kodu gry (ModifyWeaponAttributes, pipeline/datamine).

    Linia opisu, którą kod liczy inaczej (Rattler Drum Mag: opis +30% maks. rozrzutu, kod +50%), dostaje wartość
    z kodu: kalkulator liczy to, co gra robi. a["game"]["changed"] trzyma pary [opis, kod] do pokazania w UI.
    Efekty, których opis nie wymienia, idą do a["game"]["hidden"] i nie trafiają do kalkulatora.
    """
    gw = game.get("weapons") or {}
    for a in ampfx:
        base = re.sub(r"\s+V$", "", a.get("weapon") or "")
        ga = ((gw.get(base) or {}).get("amps") or {}).get(a.get("amp"))
        if not ga:
            continue
        changed = [c for c in ga.get("changed") or [] if c[0] in a["fx"] or c[1] in a["fx"]]
        a["fx"] = [next((c[1] for c in changed if c[0] == x), x) for x in a["fx"]]
        extra = {k: v for k, v in (("changed", changed), ("hidden", ga.get("hidden"))) if v}
        if extra:
            a["game"] = extra
        else:
            a.pop("game", None)


def merge_gamedata_mods(mods: list, game: dict) -> None:
    """Poprawia opisy modów, które pliki gry rozstrzygają.

    Muzzle Brake III na wiki: „25% Reduced Horizontal Recoil Control”. W grze to ten sam mnożnik
    odrzutu co na niższych poziomach (×0,75), więc to zwykłe zmniejszenie odrzutu.
    """
    gm = game.get("mods") or {}
    for m in mods:
        delta = (gm.get(m.get("name")) or {}).get("mods") or {}
        fx = []
        for e in m.get("fx") or []:
            k = re.match(r"(\d+(?:\.\d+)?)% Reduced (Horizontal|Vertical) Recoil Control$", e)
            mul = (delta.get(f"{k.group(2)}Recoil") or {}).get("AddMultiply") if k else None
            fx.append(e[: -len(" Control")] if mul is not None and abs((1 - mul) * 100 - float(k.group(1))) < 0.5 else e)
        m["fx"] = fx


def parse_arc_loot(text: str) -> list:
    """Sekcja == Loot == ze strony przeciwnika: przedmioty ze wszystkich {{ItemGrid}}, bez powtórzeń
    (wiki ma dwa zapisy: „| ARC Alloy” i „| name1 = ARC Alloy | image1 = …”)."""
    m = re.search(r"^==\s*Loot\s*==\s*$(.*?)(?=^==[^=])", text + "\n==\x20", re.S | re.M)
    out = []
    for g in re.findall(r"\{\{\s*ItemGrid(.*?)\}\}", m.group(1) if m else "", re.S):
        g = re.sub(r"<!--.*?-->|\[\[.*?\]\]", "", g, flags=re.S)
        for a in g.split("|")[1:]:
            k, eq, v = a.partition("=")
            n = v.strip() if eq and re.fullmatch(r"\s*name\d*\s*", k) else "" if eq else a.strip()
            if n and n not in out:
                out.append(n)
    return out


def fetch_arcs(items: dict, prev: list) -> list:
    """Przeciwnicy ARC (nazwy z enemies.json) i łup z ich stron na wiki; bez pliku albo wiki zostają poprzednie dane."""
    try:
        enemies = json.loads((DATA / "enemies.json").read_text(encoding="utf-8"))["enemies"]
        pages = pages_wikitext([e["name"]["en"] for e in enemies])
    except Exception as e:  # noqa: BLE001 – dodatek, nie może zatrzymać pobierania
        print(f"UWAGA: przeciwnicy ARC: {e}; zostawiam poprzednie dane.")
        return prev
    out = []
    for e in enemies:
        loot = parse_arc_loot(pages.get(e["name"]["en"], ""))
        miss = [n for n in loot if n not in items]
        if miss:
            print(f"UWAGA: {e['id']}: nieznane przedmioty w łupie: {miss}")
        out.append({"id": e["id"], "name": e["name"], "loot": [n for n in loot if n in items]})
    return out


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


def parse_place_loot(text: str, items: dict) -> list:
    """Łup ze strony miejsca: sekcja Loot / Loot pool, a bez niej tabela „|+ Loot pool” gdziekolwiek na stronie.
    Trzy zapisy naraz: {{ItemGrid}} (też z zagnieżdżonym {{ItemCard | disp = …}}), {{ILink|…}} w tabeli i zwykłe zdania."""
    text = re.sub(r"<!--.*?-->", "", text, flags=re.S)
    secs = re.findall(r"^==\s*Loot(?:\s+pool)?\s*==\s*$(.*?)(?=^==[^=])", text + "\n==\x20", re.S | re.M | re.I)
    body = "\n".join(secs) or "\n".join(re.findall(r"\{\|[^\n]*\n\|\+\s*Loot pool.*?^\|\}", text, re.S | re.M | re.I))
    out = re.findall(r"\{\{\s*ILink\s*\|\s*([^|}]+)", body)
    out += re.findall(r"\|\s*(?:disp|name\d+)\s*=\s*([^|}\n]+)", body)
    out += re.findall(r"^\|\s*([^|={}\n]+?)\s*$", body, re.M)
    # Zdania: tylko pełne nazwy z kilku słów, najdłuższe najpierw („Frigate Diagnostic Nodes”).
    prose = re.sub(r"\{\{.*?\}\}", " ", re.sub(r"\{\|.*?^\|\}", " ", body, flags=re.S | re.M), flags=re.S)
    for n in sorted((n for n in items if " " in n), key=len, reverse=True):
        if re.search(rf"(?<!\w){re.escape(n)}s?(?!\w)", prose):
            out.append(n)
            prose = prose.replace(n, " ")
    return [n for n in dict.fromkeys(x.strip() for x in out) if n in items]


def place_sources(items: dict, names: set) -> list:
    """Przedmioty, których sekcja „Sources” (gałąź Scavenging) wymienia miejsce: [[Link]] albo cały wpis tekstem."""
    def hit(nodes: list) -> bool:
        return any({t.strip() for t in re.findall(r"\[\[([^\]|#]+)", text)} & names or text.strip() in names or hit(kids)
                   for text, kids in nodes)
    return [n for n, it in items.items() if any(t == "Scavenging" and hit(kids) for t, kids in it.get("src") or [])]


def fetch_places(items: dict, prev: list) -> list:
    """Miejsca (places.json) i ich łup: strona miejsca na wiki + źródła przedmiotów; bez pliku albo wiki zostają poprzednie dane."""
    try:
        places = json.loads((DATA / "places.json").read_text(encoding="utf-8"))["places"]
        names = {p["id"]: [p["name"]["en"], *PLACE_ALIASES.get(p["id"], [])] for p in places}
        pages = pages_wikitext([n for ns in names.values() for n in ns])
    except Exception as e:  # noqa: BLE001 – dodatek, nie może zatrzymać pobierania
        print(f"UWAGA: miejsca: {e}; zostawiam poprzednie dane.")
        return prev
    out = []
    for p in places:
        ns = names[p["id"]]
        loot = [n for t in ns for n in parse_place_loot(pages.get(t, ""), items)] + place_sources(items, set(ns))
        if not loot:
            print(f"UWAGA: {p['id']}: brak łupu na wiki")
        wiki = next((n for n in ns if n in pages), None)
        out.append({"id": p["id"], "name": p["name"], "alias": ns[1:], "loot": sorted(set(loot)), **({"wiki": wiki} if wiki else {})})
    return out


def dump(data: dict) -> str:
    """Treść data.json."""
    # Jeden rekord na linię: plik da się czytać i porównywać w diffie.
    lines = ["{"]
    keys = list(data)
    for i, k in enumerate(keys):
        v = data[k]
        comma = "," if i < len(keys) - 1 else ""
        if isinstance(v, list):
            body = ",\n".join("  " + json.dumps(x, ensure_ascii=False) for x in v)
            lines.append(f'"{k}": [\n{body}\n]{comma}')
        elif isinstance(v, dict):
            body = ",\n".join(f"  {json.dumps(n, ensure_ascii=False)}: {json.dumps(x, ensure_ascii=False)}"
                              for n, x in sorted(v.items()))
            lines.append(f'"{k}": {{\n{body}\n}}{comma}')
        else:
            lines.append(f'"{k}": {json.dumps(v, ensure_ascii=False)}{comma}')
    lines.append("}")
    return "\n".join(lines) + "\n"


def main():
    out_path = Path(sys.argv[1]) if len(sys.argv) > 1 else DATA / "data.json"

    print("items…")
    items, cargo_img = {}, {}
    for r in cargo("items", "name,image,rarity,type,sellprice,weight,stacksize,raritysort,location"):
        if not r.get("name"):
            continue
        if file_name(r.get("image")):
            cargo_img[r["name"]] = file_name(r.get("image"))
        items[r["name"]] = {
            "rarity": r.get("rarity") or None,
            "type": r.get("type") or None,
            "value": num(r.get("sellprice")),
            "weight": num(r.get("weight"), float),
            "stack": num(r.get("stacksize")),
        }
        loc = [x.strip() for x in re.split(r",|<br\s*/?>", r.get("location") or "") if x.strip()]
        if loc:
            items[r["name"]]["loc"] = loc

    print("crafting…")
    merged = {}
    for r in cargo("crafting", "resultItem,resultQty,ingredients,requireBlueprint,requireStation,requireSkill"):
        res = r.get("resultItem")
        if not res:
            continue
        ins = parse_ingredients(r.get("ingredients"))
        if not ins:
            continue
        qty = num(r.get("resultQty"), default=1) or 1
        stations = [s for s in (norm_station(x) for x in (r.get("requireStation") or "").split(",")) if s]
        key = (res, qty, json.dumps(sorted(ins)))
        rec = merged.setdefault(key, {"out": res, "qty": qty, "in": ins, "stations": [],
                                      "blueprint": r.get("requireBlueprint") or None,
                                      "skill": r.get("requireSkill") or None})
        for s in stations:
            if s not in rec["stations"]:
                rec["stations"].append(s)
    recipes = list(merged.values())

    print("recycling…")
    recycle = {}
    for r in cargo("recycling", "recipeType,inputItem,outputItem,outputQty"):
        if not (r.get("inputItem") and r.get("outputItem")):
            continue
        k = (r.get("recipeType") or "recycling", r["inputItem"])
        recycle.setdefault(k, []).append([r["outputItem"], num(r.get("outputQty"), default=1)])
    recycle = [{"type": t, "in": i, "out": o} for (t, i), o in sorted(recycle.items())]

    print("workshop upgrades…")
    upgrades = [{"station": r.get("station"), "level": num(r.get("stationLevel")),
                 "item": r.get("itemName"), "qty": num(r.get("qty"), default=1)}
                for r in cargo("workshopUpgrades", "station,stationLevel,itemName,qty") if r.get("itemName")]

    print("projects…")
    projects = [{"project": r.get("projectName"), "stage": num(r.get("stage")),
                 "item": r.get("itemName"), "qty": num(r.get("qty"), default=1)}
                for r in cargo("projectItems", "projectName,stage,context,itemName,qty", where="context='require'")
                if r.get("itemName")]

    print("quests…")
    quests = [{"quest": r.get("quest"), "item": r.get("itemName"), "qty": num(r.get("qty"), default=1)}
              for r in cargo("questItems", "_pageName=quest,context,itemName,qty", where="context='require'")
              if r.get("itemName")]

    print("rewards…")
    rewards = [{"quest": r.get("quest"), "item": r.get("itemName"), "qty": num(r.get("qty"), default=1),
                **({"grant": True} if r.get("context") == "grant" else {})}
               for r in cargo("questItems", "_pageName=quest,context,itemName,qty",
                              where="context='reward' OR context='grant'") if r.get("itemName")]
    rewards += [{"project": r.get("projectName"), "stage": num(r.get("stage")), "item": r.get("itemName"),
                 "qty": num(r.get("qty"), default=1)}
                for r in cargo("projectItems", "projectName,stage,context,itemName,qty", where="context='reward'")
                if r.get("itemName")]

    # Wpisy z podstron (np. "Użytkownik/Tabela") to brudnopisy, nie prawdziwe przedmioty.
    junk = lambda n: "/" in (n or "")
    recipes = [r for r in recipes if not junk(r["out"]) and not any(junk(n) for n, _ in r["in"])]
    recycle = [r for r in recycle if not junk(r["in"])]

    # Bronie nie mają wpisów w tabeli items: rozpoznajemy je po kategorii wiki (z rzadkością).
    print("weapons…")
    weapon_rarity = {w: None for w in category_members("Category:Weapons")}
    for rar in ("Common", "Uncommon", "Rare", "Epic", "Legendary", "Amplified"):
        for w in category_members(f"Category:{rar} Weapons"):
            weapon_rarity[w] = rar

    # Statystyki broni z infoboksów jej stron (Kettle, Aphelion…); gdy wiki nie odpowie, zostają poprzednie.
    print("weapon stats…")
    try:
        wpages = pages_wikitext(sorted(weapon_rarity))
        weapons = {n: w for n in sorted(wpages) if (w := parse_weapon(wpages[n]))}
        for n, rpm in parse_weapons_table(wikitext("Weapons")).items():
            if n in weapons:
                weapons[n]["rpm"] = rpm
    except Exception as e:  # noqa: BLE001 – statystyki to dodatek, nie mogą zatrzymać pobierania
        print(f"UWAGA: strony broni: {e}; zostawiam poprzednie statystyki.")
        weapons = {}
    # Dane z plików gry (pipeline/datamine/extract.py); bez nich zostaje sama wiki.
    gpath = DATA / "gamedata.json"
    game = json.loads(gpath.read_text(encoding="utf-8")) if gpath.exists() else {}
    if weapons and game:
        merge_gamedata(weapons, game)

    # Mody broni: slot, efekty i bronie, do których pasują (nazwy broni bez poziomu, np. „Kettle”).
    print("weapon mods…")
    mods = parse_mods(cargo("weaponMods", "name,slot,function,compatible_weapons"))
    if game:
        merge_gamedata_mods(mods, game)

    # Strony przedmiotów: skąd wypadają (sekcja „Sources”) i, dla przedmiotów badawczych, ile dają punktów badań
    # ({{Price|1000|Research Points}} albo zwykły tekst „grants 150 Research Points”). Wszystkie strony idą
    # hurtem, ~12 zapytań. Gdy pobranie się nie uda, zostają poprzednie dane z data.json.
    print("item pages…")
    prev = {}
    try:
        # Kontener na Pi pisze do data.json.tmp i podmienia plik dopiero po udanym pobraniu,
        # więc poprzednie dane leżą pod nazwą bez „.tmp”.
        prev_path = out_path.with_suffix("") if out_path.suffix == ".tmp" else out_path
        prev = json.loads(prev_path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        pass
    if not weapons:
        weapons = prev.get("weapons", {})
    try:
        pages = pages_wikitext(items)
    except Exception as e:  # noqa: BLE001 – źródła to dodatek, nie mogą zatrzymać pobierania
        print(f"UWAGA: strony przedmiotów: {e}; zostawiam poprzednie źródła i punkty badań.")
        pages = None
    for n, it in items.items():
        if pages is None:
            old = prev.get("items", {}).get(n, {})
            it.update({k: old[k] for k in ("src", "rp") if k in old})
            continue
        text = pages.get(n, "")
        src = parse_sources(text)
        if src:
            it["src"] = src
        if it["type"] == "Research Item":
            m = re.search(r"\{\{Price\|([\d,]+)\|Research Points|grants\s+([\d,]+)\s+\[*Research Points", text)
            if m:
                it["rp"] = num((m.group(1) or m.group(2)).replace(",", ""))

    # Amplifikacje (broń na poziomie V) są tylko w tekście dwóch stron wiki, nie w Cargo. Gdy parser nic nie
    # znajdzie (ktoś przebudował stronę), bierzemy poprzednie dane z data.json i ostrzegamy, zamiast je zgubić.
    print("amplifications…")
    aw = wikitext("Amplified Weapons")
    amps, levels = parse_amplified(aw)
    research = parse_amp_research(wikitext("Amplified Research"))
    ampfx = parse_amp_effects(aw)
    if not ampfx:
        ampfx = prev.get("ampfx", [])
        print(f"UWAGA: nie znalazłem efektów amplifikacji, zostawiam poprzednie ({len(ampfx)}).")
    if game:
        merge_gamedata_amps(ampfx, game)
    if not amps:
        amps = prev.get("amps", [])
        levels = [[r["out"], r["in"][0][0]] for r in prev.get("recipes", []) if r.get("amplified")]
        print(f"UWAGA: nie znalazłem amplifikacji na stronie Amplified Weapons, zostawiam poprzednie ({len(amps)}).")
    if not research:
        research = prev.get("research", [])
        print(f"UWAGA: nie znalazłem badań na stronie Amplified Research, zostawiam poprzednie ({len(research)}).")
    # Ulepszenie do V: broń z poprzedniego poziomu + moduł amplifikacji zależny od rzadkości broni (tabela
    # „Upgrading” na tej samej stronie). Dokładamy je jako zwykłe przepisy: graf i kalkulator liczą je jak inne ulepszenia.
    have = {r["out"] for r in recipes}
    for weapon, base in levels:
        tier = TIER.get(weapon_rarity.get(re.sub(r"\s+(I|II|III|IV|V)$", "", base)) or "")
        if weapon in have or not tier:
            continue
        recipes.append({"out": weapon, "qty": 1, "in": [[base, 1], [f"Amplification Module Mk. {tier}", 1]],
                        "stations": ["Gunsmith 4"], "blueprint": None, "skill": None, "amplified": True})
    used = ({r["out"] for r in recipes} | {n for r in recipes for n, _ in r["in"]} |
            {r["in"] for r in recycle} | {o for r in recycle for o, _ in r["out"]})
    for n in used - set(items):
        base = re.sub(r"\s+(I|II|III|IV|V)$", "", n)
        if base in weapon_rarity:
            items[n] = {"rarity": weapon_rarity[base], "type": "Weapon", "value": None, "weight": None, "stack": None}

    # Ikony: plik z wiki (img) i nazwa miniatury w icons/<rozmiar>/ (icon, tylko gdy są oba rozmiary).
    # Gdy wiki nie odpowiada, zostają poprzednie (o ile ich pliki są na dysku); strona bez icon pokazuje
    # uproszczony znaczek.
    print("icons…")
    icons_dir = ICONS or out_path.parent / "icons"
    try:
        images = item_images(sorted(items), cargo_img)
        icons = sync_icons(images, icons_dir)
        for n, f in images.items():
            items[n]["img"] = f
            if f in icons:
                items[n]["icon"] = icons[f]
    except Exception as e:  # noqa: BLE001 – ikony to dodatek, nie mogą zatrzymać pobierania
        print(f"UWAGA: ikony: {e}; zostawiam poprzednie.")
        for n, it in items.items():
            old = prev.get("items", {}).get(n, {})
            if old.get("img"):
                it["img"] = old["img"]
            if old.get("icon") and all((icons_dir / str(w) / old["icon"]).is_file() for w in ICON_SIZES):
                it["icon"] = old["icon"]

    data = {
        "source": "https://arcraiders.wiki/",
        "fetched": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
        "items": items, "recipes": recipes, "recycle": recycle,
        "upgrades": upgrades, "projects": projects, "quests": quests,
        "amps": amps, "research": research, "rewards": rewards,
        "mods": mods, "ampfx": ampfx, "weapons": weapons,
        "arcs": fetch_arcs(items, prev.get("arcs", [])),
        "places": fetch_places(items, prev.get("places", [])),
    }

    out_path.write_text(dump(data), encoding="utf-8")

    print(f"Zapisano {out_path}: {len(items)} przedmiotów, {len(recipes)} przepisów, "
          f"{len(recycle)} rozbiórek, {len(upgrades)} ulepszeń, {len(projects)} projektów, {len(quests)} questów, "
          f"{len(amps)} materiałów amplifikacji, {len(ampfx)} efektów amplifikacji, {len(mods)} modów, {len(weapons)} broni ze statystykami, {len(research)} kosztów badań, {len(rewards)} nagród, "
          f"{sum(1 for it in items.values() if it.get('src'))} przedmiotów ze źródłami, "
          f"{sum(1 for it in items.values() if it.get('icon'))} z ikoną")


if __name__ == "__main__":
    main()
