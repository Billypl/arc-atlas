"""Miniatury obrazków przedmiotów na dysku.

Obrazki (images.py) zmniejsza sama wiki (imageinfo z iiurlwidth, miniatury .webp) do dwóch rozmiarów: mały do kafelków
w wierszach (obrazek 30 px na ekranie), duży do kafelka w nagłówku (obrazek 94 px). Oba to około 2× rozmiar na ekranie.
Leżą w icons/<rozmiar>/<nazwa> obok data.json, a icons/manifest.json pamięta sha1 pliku z wiki: niezmienionych nie
pobieramy drugi raz.
"""
import json
import os
import re
import shutil
import time
import unicodedata
import urllib.parse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from .api import open_url
from .images import imageinfo

ICON_SIZES = (64, 192)
ICON_HOST = "arcraiders.wiki"
ICON_MAX_BYTES = 2_000_000
ICON_WORKERS = 3  # grzecznie: najwyżej 3 pobrania naraz, z przerwą po każdym
ICON_DELAY = 0.25
EXTENSIONS = (".webp", ".png", ".jpg", ".jpeg", ".gif")


def icon_slug(file):
    """Nazwa pliku ikony bez rozszerzenia: „ARC Alloy.png” -> „arc-alloy” (te same zasady co slug strony)."""
    stem = file.rsplit(".", 1)[0] if "." in file else file
    s = unicodedata.normalize("NFKD", stem.lower())
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-") or "icon"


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


def extension(url):
    suffix = Path(urllib.parse.urlparse(url).path).suffix.lower()
    return suffix if suffix in EXTENSIONS else ".png"


def download(url, dest):
    """Pobiera miniaturę z wiki do dest (najpierw do .part, potem podmiana: nigdy pół pliku)."""
    u = urllib.parse.urlparse(url)
    if u.scheme != "https" or u.hostname != ICON_HOST:
        raise ValueError(f"obcy adres miniatury: {url}")
    try:
        with open_url(url) as r:
            body = r.read(ICON_MAX_BYTES + 1)
        if len(body) > ICON_MAX_BYTES:
            raise ValueError(f"za duży plik: {url}")
        part = dest.with_name(dest.name + ".part")
        part.write_bytes(body)
        os.replace(part, dest)
    finally:
        time.sleep(ICON_DELAY)


def read_manifest(path):
    """{plik: {"name", "icon", "sha1", "ts"}} z poprzedniego uruchomienia; bez manifestu: puste."""
    try:
        return json.loads(path.read_text(encoding="utf-8")).get("files", {})
    except (OSError, ValueError, AttributeError):
        return {}


def write_manifest(path, files):
    tmp = path.with_name("manifest.json.part")
    text = json.dumps({"sizes": list(ICON_SIZES), "files": files}, ensure_ascii=False, indent=1, sort_keys=True)
    tmp.write_text(text + "\n", encoding="utf-8")
    os.replace(tmp, path)


def wanted_icons(files, info, old):
    """Wpisy manifestu dla plików, które mają na wiki wszystkie rozmiary. Jedno rozszerzenie na plik (z dużej
    miniatury): mała i duża muszą się nazywać tak samo."""
    small, large = info[ICON_SIZES[0]], info[ICON_SIZES[-1]]
    sha1 = {f: small[f]["sha1"] for f in files if f in small}
    names = icon_names([f for f in files if all(f in known for known in info.values())], sha1, old)
    return {f: {"name": name, "icon": name + extension(large[f]["thumb"]), "sha1": sha1[f], "ts": small[f]["ts"]}
            for f, name in names.items()}


def on_disk(icons_dir, icon):
    """Czy ikona ma wszystkie rozmiary."""
    return all((icons_dir / str(size) / icon).is_file() for size in ICON_SIZES)


def missing_thumbs(wanted, info, old, icons_dir):
    """(plik, rozmiar, adres, miejsce na dysku) miniatur, których nie ma albo zmieniły się na wiki."""
    jobs = []
    for f, entry in wanted.items():
        before = old.get(f) or {}
        is_same = all(before.get(key) == entry[key] for key in ("sha1", "icon"))
        for size in ICON_SIZES:
            dest = icons_dir / str(size) / entry["icon"]
            if not (is_same and dest.is_file()):
                jobs.append((f, size, info[size][f]["thumb"], dest))
    return jobs


def download_all(jobs):
    """Pobiera miniatury i zwraca pliki, z którymi się nie udało."""
    failed = set()

    def run(job):
        f, size, url, dest = job
        try:
            download(url, dest)
        except Exception as e:  # noqa: BLE001 – jedna ikona nie może zatrzymać reszty
            failed.add(f)
            print(f"  UWAGA: ikona {f} ({size}px): {e}")

    with ThreadPoolExecutor(max_workers=ICON_WORKERS) as pool:
        list(pool.map(run, jobs))
    return failed


def ready_icons(wanted, failed, old, icons_dir):
    """Wpisy ikon, które są na dysku. Po nieudanym pobraniu zostaje poprzednia wersja (o ile jest cała), a jej stary
    sha1 wymusi ponowną próbę następnym razem."""
    ready = {}
    for f, entry in wanted.items():
        current = (old.get(f) or {}) if f in failed else entry
        if current.get("icon") and on_disk(icons_dir, current["icon"]):
            ready[f] = current
    return ready


def remove_unused(icons_dir, icons):
    """Kasuje miniatury, których nic już nie używa (plik zniknął z wiki albo zmienił rozszerzenie), i katalogi
    rozmiarów, których już nie używamy (po zmianie ICON_SIZES)."""
    for size in ICON_SIZES:
        for path in (icons_dir / str(size)).iterdir():
            if path.is_file() and path.name not in icons:
                path.unlink()
    for path in icons_dir.iterdir():
        if path.is_dir() and path.name.isdigit() and int(path.name) not in ICON_SIZES:
            shutil.rmtree(path)


def sync_icons(images, icons_dir):
    """Pobiera brakujące albo zmienione miniatury plików z images ({przedmiot: plik}) do icons/<rozmiar>/.

    Zwraca {plik: nazwa ikony z rozszerzeniem} dla plików, które mają na dysku wszystkie rozmiary. Nieudane
    pobranie jednego pliku nie zatrzymuje reszty."""
    files = sorted(set(images.values()))
    manifest_path = icons_dir / "manifest.json"
    old = read_manifest(manifest_path)
    info = {size: imageinfo(files, size) for size in ICON_SIZES}
    wanted = wanted_icons(files, info, old)
    if files and not wanted:
        raise RuntimeError("wiki nie zwróciła żadnej miniatury")
    for size in ICON_SIZES:
        (icons_dir / str(size)).mkdir(parents=True, exist_ok=True)
    jobs = missing_thumbs(wanted, info, old, icons_dir)
    print(f"  ikony: {len(wanted)} plików, do pobrania {len(jobs)} miniatur")
    ready = ready_icons(wanted, download_all(jobs), old, icons_dir)
    icons = {f: entry["icon"] for f, entry in ready.items()}
    remove_unused(icons_dir, set(icons.values()))
    write_manifest(manifest_path, ready)
    return icons


def add_icons(items, images, icons_dir, previous):
    """Dokłada przedmiotom plik z wiki (img) i nazwę miniatury (icon, tylko gdy są oba rozmiary); strona bez icon
    pokazuje uproszczony znaczek. Gdy wiki nie odpowiada, zostają poprzednie (o ile ich pliki są na dysku).
    images: funkcja, która pyta wiki o {przedmiot: plik}."""
    try:
        files = images()
        icons = sync_icons(files, icons_dir)
    except Exception as e:  # noqa: BLE001 – ikony to dodatek, nie mogą zatrzymać pobierania
        print(f"UWAGA: ikony: {e}; zostawiam poprzednie.")
        for name, item in items.items():
            old = previous.get(name, {})
            if old.get("img"):
                item["img"] = old["img"]
            if old.get("icon") and on_disk(icons_dir, old["icon"]):
                item["icon"] = old["icon"]
        return
    for name, file in files.items():
        items[name]["img"] = file
        if file in icons:
            items[name]["icon"] = icons[file]
