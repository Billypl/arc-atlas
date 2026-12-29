#!/usr/bin/env python3
"""Buduje stronę (Vite, `npm run build:loot` -> dist/) i kopiuje ją do aplikacji homelaba (arc.billy.pl).

Użycie:  python3 site/build_site.py [katalog_aplikacji] [--no-build]
         (domyślnie: ~/dev/private-homelab/services/games/arc-atlas)

dist/ trafia do web/ (web/assets/ jest najpierw czyszczony, bo pliki tam mają w nazwie skrót treści
i stare by się zbierały). Do index.html dokładamy og:url wersji publicznej (opis, og:*, ikonę ma już sam index.html).
data.json i icons/ z dist/ nie są kopiowane: na Pi pisze je kontener (data/data.json i data/icons/, caddy podaje
je pod /data.json i /icons/).
models/ (geometria ARC z plików gry) też nie, bo nie może trafić do gita: na Pi kopiuje się je osobno do data/models/
(README usługi). Bez nich strona pokazuje same dane, bez modelu 3D.
Mapa łupu (loot/) idzie do web/ tak samo: tylko jej strony, a jej pliki z gry (GAME_FILES) kopiuje się na Pi osobno.
fetch_data.py z modułami (MODULES) i plikami z gry, które czyta (FETCH), trafia do app/, skąd kontener odświeża data.json.
--no-build: użyj istniejącego dist/ bez uruchamiania `npm run build:loot`.
"""
import html
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parent
DIST = HERE / "dist"
URL = "https://arc.billy.pl/"
DEFAULT = Path.home() / "dev/private-homelab/services/games/arc-atlas"

# Opis, og:*, theme-color i ikonę ma już sam index.html. Tu dochodzi tylko to, co zależy od adresu wersji
# publicznej. Gdy znacznik już jest (np. ponowne uruchomienie na tym samym pliku), nie dokładamy go drugi raz.
META = {
    'property="og:url"': '<meta property="og:url" content="URL">',
}
# Skrypt z jego modułami i dane z plików gry, których szuka obok siebie: bez nich odświeżenie na Pi zgubiłoby statystyki,
# maszyny i miejsca.
MODULES = "pipeline/wiki/arcwiki"
FETCH = ("pipeline/wiki/fetch_data.py", "data/gamedata.json", "data/enemies.json", "data/places.json")
# Nazwy w dist/ i dist/loot/, które nie trafiają do gita homelaba.
GAME_FILES = ("data.json", "icons", "models", "data", "maps", "thumbs")
GENERATED = "<!-- Wygenerowane przez build_site.py z projektu arc-atlas: nie edytuj tutaj. -->\n"


def page_with_meta(page: str) -> str:
    """index.html z dist/ z metadanymi wersji publicznej (tylko te, których jeszcze nie ma)."""
    anchor = '<meta name="viewport"'
    start = page.find(anchor)
    if start < 0 or not page.lstrip().lower().startswith("<!doctype html>"):
        raise SystemExit("dist/index.html nie wygląda na wynik `npm run build` (brak doctype albo meta viewport)")
    cut = page.index(">", start) + 1
    head_end = page.lower().find("</head>")
    head_html = page[:head_end] if head_end >= 0 else page
    meta = "".join("\n" + tag.replace("URL", html.escape(URL)) for key, tag in META.items() if key not in head_html)
    head, rest = page[:cut], page[cut:]
    if GENERATED.strip() not in head:
        doctype_end = head.index(">") + 1
        head = head[:doctype_end] + "\n" + GENERATED.rstrip("\n") + head[doctype_end:]
    return head + meta + rest


def copy_pages(dist: Path, web: Path) -> None:
    """Strony z dist/ bez danych i plików z gry."""
    # Tylko to, co sami tu wkładamy: stare assets/ (nazwy ze skrótem treści) by się zbierały.
    shutil.rmtree(web / "assets", ignore_errors=True)
    shutil.copytree(dist, web, ignore=shutil.ignore_patterns(*GAME_FILES), dirs_exist_ok=True)


def main():
    args = [a for a in sys.argv[1:] if a != "--no-build"]
    app = Path(args[0]) if args else DEFAULT
    if "--no-build" not in sys.argv:
        subprocess.run(["npm", "run", "build:loot"], cwd=HERE, check=True)
    if not (DIST / "index.html").is_file():
        raise SystemExit("Brak dist/index.html: uruchom `npm run build:loot`")
    web = app / "web"
    copy_pages(DIST, web)
    index = web / "index.html"
    index.write_text(page_with_meta(index.read_text(encoding="utf-8")), encoding="utf-8")
    (app / "app").mkdir(parents=True, exist_ok=True)
    for f in FETCH:
        shutil.copy2(REPO / f, app / "app" / Path(f).name)
    modules = app / "app" / Path(MODULES).name
    shutil.rmtree(modules, ignore_errors=True)
    shutil.copytree(REPO / MODULES, modules, ignore=shutil.ignore_patterns("__pycache__"))
    files = sorted(str(p.relative_to(app)) for p in web.rglob("*") if p.is_file())
    print(f"Zapisano {web} ({', '.join(files)}) i {app / 'app'} ({', '.join((*FETCH, MODULES))})")


if __name__ == "__main__":
    main()
