"""Który plik z wiki jest obrazkiem przedmiotu i skąd wziąć jego miniaturę."""
import re

from .api import api_query, asked_titles, in_chunks
from .text import weapon_base


def file_name(s):
    """„File:ARC_Alloy.png”, „ARC_Alloy.png” -> „ARC Alloy.png”: nazwa pliku na wiki bez przestrzeni nazw,
    zapisana jak tytuł MediaWiki (spacje, pierwsza litera wielka)."""
    s = re.sub(r"^(?:File|Image|Plik)\s*:", "", (s or "").strip(), flags=re.I).replace("_", " ").strip()
    return s[:1].upper() + s[1:] if s else None


def parse_imageinfo(q):
    """Wynik prop=imageinfo -> {plik: {"sha1", "ts", "thumb"}}; pliki, których nie ma na wiki, pominięte."""
    out = {}
    for page in q.get("pages", []):
        info = page.get("imageinfo")
        if page.get("missing") or not info:
            continue
        thumb = info[0].get("thumburl") or info[0].get("url")
        if thumb:
            out[file_name(page["title"])] = {"sha1": info[0].get("sha1"), "ts": info[0].get("timestamp"), "thumb": thumb}
    return out


def parse_pageimages(q, asked):
    """Wynik prop=pageimages -> {tytuł, o który pytaliśmy: plik głównego obrazka strony}; rozwija przekierowania."""
    back = asked_titles(q, asked)
    return {back.get(page["title"], page["title"]): file_name(page["pageimage"])
            for page in q.get("pages", []) if page.get("pageimage")}


def imageinfo(files, width=None):
    """imageinfo wielu plików; width: miniatura o tej szerokości (skaluje sama wiki)."""
    out = {}
    for chunk in in_chunks(files):
        params = {"prop": "imageinfo", "iiprop": "url|sha1|timestamp", "titles": "|".join("File:" + f for f in chunk)}
        if width:
            params["iiurlwidth"] = width
        out.update(parse_imageinfo(api_query(params)))
    return out


def page_images(titles):
    """Główny obrazek (pageimages) wielu stron."""
    out = {}
    for chunk in in_chunks(dict.fromkeys(titles)):
        params = {"prop": "pageimages", "piprop": "name", "pilimit": 50, "redirects": 1, "titles": "|".join(chunk)}
        out.update(parse_pageimages(api_query(params), chunk))
    return out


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


def item_images(names, cargo_img):
    """{przedmiot: plik ikony na wiki} dla wszystkich przedmiotów, które ją mają (zob. pick_image)."""
    rest = [n for n in names if not cargo_img.get(n)]
    own = set(imageinfo(file_name(f"{n}.png") for n in rest))
    still = [n for n in rest if file_name(f"{n}.png") not in own]
    page_img = page_images(still + [weapon_base(n) for n in still])
    picked = {n: pick_image(n, cargo_img, own, page_img) for n in names}
    return {n: file for n, file in picked.items() if file}
