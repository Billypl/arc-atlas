#!/usr/bin/env python3
"""Pobiera od nowa strony wiki, na których działają testy parserów (tests/fixtures/*.wiki).

Po pobraniu uruchom testy: zmienione liczby albo wpisy pokażą, co wiki zmieniła; popraw parser
albo oczekiwania w test_parsers.py.
"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent / "wiki"))
from arcwiki import api  # noqa: E402

PAGES = ["Amplified Weapons", "Amplified Research"]
ITEMS = ["ARC Alloy", "ARC Circuitry", "ARC Conductive Coupler", "Adrenaline Shot", "Advanced Camera"]

for p in PAGES:
    (HERE / "fixtures" / f"{p.replace(' ', '_')}.wiki").write_text(api.wikitext(p), encoding="utf-8")
for n, t in api.pages_wikitext(ITEMS).items():
    (HERE / "fixtures" / f"item_{n.replace(' ', '_')}.wiki").write_text(t, encoding="utf-8")
# Odpowiedzi API dla ikon (imageinfo z miniaturą, pageimages), w kształcie {"query": …} jak z wiki.
ii = api.api_query({"prop": "imageinfo", "iiprop": "url|sha1|timestamp", "iiurlwidth": 48,
                  "titles": "File:ARC_Alloy.png|File:Chemicals.png|File:Anvil_V.png"})
pi = api.api_query({"prop": "pageimages", "piprop": "name", "pilimit": 50, "redirects": 1,
                  "titles": "Anvil_V|Anvil|Kettle|Nonexistent_page_xyz"})
for name, q in (("icons_imageinfo.json", ii), ("icons_pageimages.json", pi)):
    (HERE / "fixtures" / name).write_text(json.dumps({"query": q}, indent=4, ensure_ascii=False) + "\n", encoding="utf-8")
print("Zapisano", len(PAGES) + len(ITEMS) + 2, "plików w", HERE / "fixtures")
