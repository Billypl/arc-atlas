# Atlas: dane i strona

> Szczegóły części craftingowej. Ogólny opis repo jest w [README](../README.md). Polecenia `npm` uruchamiaj w `site/`, a `python3` w katalogu głównym.

Przeglądarka zależności craftingu i recyklingu w ARC Raiders, zbudowana na danych z https://arcraiders.wiki/ (Cargo API).

- `pipeline/wiki/fetch_data.py` pobiera dane z wiki i zapisuje je do `data/data.json`: tabele Cargo oraz amplifikacje broni, które wiki ma tylko w tekście stron Amplified Weapons i Amplified Research (gdy ich parsowanie nic nie znajdzie, zostają poprzednie dane). Źródła łupu (sekcja „Sources”) i punkty badań bierze ze stron przedmiotów, pobieranych hurtem po 50 na zapytanie (ok. 12 zapytań); nagrody z questów i projektów są w Cargo. Uruchom go ponownie po aktualizacji wiki: `python3 pipeline/wiki/fetch_data.py`
- Ikony przedmiotów: `fetch_data.py` bierze plik obrazka każdego przedmiotu z wiki (pole `image` tabeli Cargo `items`;
  bronie, których tam nie ma: plik nazwany jak przedmiot, np. `Anvil I.png`, a dla poziomu V obrazek strony broni)
  i zapisuje go w `data.json` (`items[n].img`, a `items[n].icon` = nazwa miniatury, tylko gdy są oba rozmiary).
  Miniatury skaluje sama wiki (API imageinfo z `iiurlwidth`, pliki `.webp`) i trafiają do `assets/icons/64/` (znaczki
  w wierszach, 30 px na ekranie) i `assets/icons/192/` (znaczek w nagłówku, 94 px; 70 px na telefonie).
  `assets/icons/manifest.json` pamięta sha1 każdego pliku: niezmienione nie są pobierane ponownie, a gdy wiki nie odpowiada
  albo pobranie się nie uda, zostają poprzednie ikony. Przedmiot bez ikony ma uproszczony znaczek. Ustawienie
  „Item display” (Icons / Simplified) w nagłówku i w menu ⋯ zapisuje się w `arc-display`.
- Strona to Vite + TypeScript bez frameworka: `site/index.html` (wejście Vite), `site/loot/*.html` (mapa łupu i encyklopedia; wspólny nagłówek: `site/src/app/parts/`) i `site/src/`, budowana statycznie do `dist/`.
  Czyta `data/data.json` i `assets/icons/` (tam zapisuje je `fetch_data.py`): serwer deweloperski
  podaje je pod `/data.json` i `/icons/…`, a `npm run build` kopiuje je do `dist/`.
  - `src/game/`: czysta logika bez DOM: typy i indeksy danych, kalkulator, recykling, „moja baza”, link `#calc=`, broń
  - `src/shared/`: to, z czego korzysta kilka funkcji: znaczki, ikony, podgląd 3D, ustawienia w localStorage (`settings/`),
    teksty wspólne (`i18n/`, `en.ts` domyślny i `pl.ts`; przełącznik EN / PL zapisuje się w `arc-lang`) i style (`styles/`)
  - `src/features/`: po folderze na funkcję, z jej widokiem, stylami, tekstami i testami
  - `src/app/`: start, adresy, nagłówek i spis stron (`pages.ts`)
  - zasady podziału: [CLAUDE.md](../CLAUDE.md)

Uruchomienie lokalne (wymaga Node 20.19+ albo 22.12+; przeglądarka nie wczyta `data.json` z `file://`):

```sh
npm install
npm run dev        # serwer deweloperski, adres wypisze Vite
npm run build      # typecheck + statyczna strona w dist/ (base "./", działa spod dowolnej ścieżki)
npm run preview    # podgląd dist/
npm run typecheck  # tsc --noEmit
```

Mapa łupu (`site/src/features/loot-map/`) jest pod `/loot/`, a „Na mapie” na stronie przedmiotu bierze liczby z
`assets/loot/data/spots.json`. Zwykły `npm run build` nie zawiera ani mapy, ani linków do niej: włącza ją `npm run build:loot`.

Widok ARC (`#arcs`, `#arc-bastion`): HP i słabe punkty części są w `data/enemies.json`, a modele 3D w `assets/models/` (poza repo,
`pipeline/datamine/EXTRACTING.md` §7). Bez nich strona pokazuje same dane. `build_site.py` ich nie kopiuje: na Pi idą osobno (`copy-game-files.sh`).
Miejsca (`#place-frigate`) są w tym samym widoku: mapy, HP celów i fale obrońców w `data/places.json` (EXTRACTING.md §8), łup w `data.json`,
a kroki w `src/features/places/texts` (`place.*`). Ich modele 3D też są w `assets/models/` (§9), opis w `data/place-models.json`.

## Testy

```sh
npm test                                                # kalkulator i teksty interfejsu (Vitest) i zasady importów
python3 -m unittest discover pipeline/tests             # parsery tekstu z wiki na zapisanych stronach (pipeline/tests/fixtures/)
ARC_LIVE=1 python3 -m unittest discover pipeline/tests  # do tego parsery na aktualnych stronach wiki
```

Test „live” pokazuje, że wiki zmieniła format stron Amplified Weapons / Amplified Research albo sekcji „Sources”.
Po poprawie parsera: `python3 pipeline/tests/refresh_fixtures.py` i uzupełnij oczekiwania w `pipeline/tests/test_parsers.py`.

## arc.billy.pl

Strona jest hostowana na Pi jako aplikacja homelaba `services/games/arc-atlas` (szczegóły w jej README).
Po zmianie strony albo `fetch_data.py`: `python3 site/build_site.py` uruchamia `npm run build:loot`, kopiuje `dist/`
(bez `data.json` i `icons/`, które na Pi pisze kontener, i bez plików z gry, które kopiuje tam `copy-game-files.sh` homelaba) do `web/` w repo homelaba, dokłada do `index.html` og:url (opis, og:* i ikonę ma już sam `index.html`)
oraz kopiuje `fetch_data.py` z modułami (`arcwiki/`) do `app/`. Inny katalog docelowy: `python3 site/build_site.py <katalog>`; bez ponownego
budowania: `--no-build`. Potem commit tam i `git pull` na Pi. Dane na Pi odświeżają się same raz w tygodniu.

Ikony na Pi (konfiguracja homelaba, `services/games/arc-atlas`): kontener uruchamia `fetch_data.py /data/data.json.tmp`,
więc ikony trafiają do `/data/icons/` (czyli `data/icons/` w repo homelaba, obok `data.json`; zapis plik po pliku,
bez podmiany katalogu). Potrzebne:
- `caddy/site.caddy`: przed ogólnym `handle` dodać `handle /icons/* { root * /srv/arc-data; file_server }`
  (`/icons/48/x.webp` → `/srv/arc-data/icons/48/x.webp`; nazwy plików są stałe, więc wystarcza obecne `no-cache` + ETag);
- `.gitignore` homelaba: `data/icons/` (jak `data.json`);
- pierwsze pobranie ikon: `rm data/data.json && docker restart arc-atlas` (refresh.sh odświeża tylko starszy niż 7 dni plik);
  ok. 1100 miniatur, kilka minut przy 3 pobraniach naraz, ok. 5,7 MB; kolejne odświeżenia pobierają tylko zmienione.
