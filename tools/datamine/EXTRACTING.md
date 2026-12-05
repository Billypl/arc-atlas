# Jak wyciągać dane z plików ARC Raiders (krok po kroku)

Samodzielna instrukcja: nie wymaga wcześniejszej rozmowy. Czytamy paczki gry z dysku przez CUE4Parse.
**Gra nie musi działać**, nic nie wstrzykujemy do procesu, więc EAC/Denuvo nie mają tu nic do roboty.

Tego, co jest w skryptach AngelScript (`PioneerGame/Script/PrecompiledScript.Cache`), **nie da się** odczytać:
plik jest zaszyfrowany osobnym kluczem, siedzącym w .exe. Nie ruszamy tego (to byłoby obchodzenie
zabezpieczeń gry). Dlatego brakuje m.in. bonusu wytrzymałości poziomu V oraz zużycia paska dla Bantama
i Stiletto — na stronie oznaczone jako „missing”.

## 0. Co jest potrzebne

- **.NET 10 SDK** — u mnie `~/.dotnet/dotnet` (wersja 10.0.404). CUE4Parse 1.2.2.202612 wymaga `net10.0`.
- **Python 3** (sama biblioteka standardowa).
- **Paczki gry**: `D:\SteamLibrary\steamapps\common\Arc Raiders\PioneerGame\Content\Paks`
  → w WSL `/mnt/d/SteamLibrary/steamapps/common/Arc Raiders/PioneerGame/Content/Paks`.
  Inną ścieżkę podaje zmienna `ARC_PAKS`.
- **Klucz i mapowania** z https://github.com/ARC-Data-Raiders/DataRaiders/tree/main/Unpacking:
  - `aes.txt` → `tools/datamine/keys/aes.txt` (klucz do paczek; **musi mieć prefiks `0x`**, inaczej nie odszyfruje),
  - `ArcRaiders_*.usmap` → `tools/datamine/keys/ArcRaiders.usmap`,
  - wersję wpisz do `keys/VERSION` (np. `2.6.0 · CL1458797`) — ląduje w polu `version` danych.
  Po każdej łatce bierz nowe pliki (DataRaiders je aktualizuje) i podmień.
- Pierwsze uruchomienie `dotnet run` dociąga do `keys/` biblioteki Oodle i zlib (dekompresja paczek).

`keys/`, `out/` i pliki pośrednie są w `.gitignore` — do repo trafiają tylko gotowe `gamedata.json`
(statystyki broni) i `data.json`. Lokalizacje pobiera się osobno (patrz niżej).

## 1. Narzędzie `Program.cs` (CUE4Parse)

Jeden mały program z czterema trybami. Kluczowe ustawienia (już w kodzie):

- `TheiaFileProvider` — **nie** zwykły `DefaultFileProvider`. Embark szyfruje strony paczek dodatkowymi
  plikami `.ucas.meta`/`.pak.meta`; zwykły provider daje śmieci w danych globalnych.
- `provider.ReadScriptData = true` — każe czytać **bytecode funkcji blueprintów**. Bez tego funkcje
  (np. `ModifyWeaponAttributes` amplifikacji) są puste. To jest źródło prawdy, patrz niżej.

Tryby (`cd tools/datamine`, potem `~/.dotnet/dotnet run -- <tryb> <regex> [outDir]`):

| Tryb | Co robi |
|---|---|
| `list <regex>` | wypisuje ścieżki plików w paczkach pasujące do wzorca (do rozeznania) |
| `json <regex> [out]` | ładuje pakiety `.uasset` i zapisuje ich eksporty jako JSON do `out/` |
| `raw <regex> [out]` | zapisuje pliki nie-pakietowe (ini, json, csv) bajt w bajt |
| `locres <regex> [out]` | tłumaczenia z `.locres` → JSON `{namespace: {key: tekst}}` |

Regex działa na pełnej ścieżce w paczce, bez rozróżniania wielkości liter.

## 2. Statystyki broni (pełny potok)

```bash
cd tools/datamine
# a) eksport plików broni, modów i amplifikacji do out/ (JSON)
~/.dotnet/dotnet run -- json 'Items/(Firearms|Launchers|WeaponMod|Melee)/(?!.*/(T_|SK_|SM_|MI_|M_|CntrlRig|WABP|ABP|A_|AS_|AM_|BS_|NS_|Skins/))[^.]*\.uasset$'
# b) złóż gamedata.json z tego eksportu
python3 extract.py           # zapisze ../../gamedata.json
# c) dołóż dane z gry do data.json (reszta pól pochodzi z wiki)
python3 ../../fetch_data.py
```

Co gdzie siedzi w plikach broni (`Items/Firearms/<Id>/`):

- `BP_Item_*` — wartości bazowe: `BasePhysicalDamage`, `BaseFireRate`, `BaseClipSize`, `BaseReloadTime`,
  `BaseBurnRate` (zużycie paska/strzał), `CriticalDamageMultiplier`, `BurstSize`, `DamageFalloff` (krzywa),
  odwołania do `RecoilProfile` / `DispersionProfile`. **Uwaga:** wartości bazowe odpowiadają zwykle poziomowi II.
- `BP_WeaponQualitySet_*` — tablice modyfikatorów na poziomy I–IV (`... Modifier Set`).
- `Curve_DamageFalloff_*` — krzywa obrażeń względem odległości (czas w cm → metry).
- `DA_UIMetaData_*` — `ItemName` (nazwa wyświetlana) + odwołanie do lokalizacji (patrz sekcja 5).
- `DA_Item_*` — `EquipTime`, `UnequipTime`, `Weight`.
- `DA_RecoilProfile_*`, `DA_DispersionState_*` — krzywe odrzutu i rozrzutu (stopnie).
- `Ascended/Upgrades/` — amplifikacje poziomu V (opis + funkcja), `Ascended/Permutations/` — gotowe kombinacje.

Dziedziczenie: domyślny obiekt (`Default__…`) ma `Template` z `ObjectPath` do rodzica
(`/Game/… → out/PioneerGame/Content/….json`). `extract.py` idzie po tym łańcuchu (klasy bazowe w
`Firearms/Shared/BaseClasses`). Część broni dziedziczy po klasie AngelScript (`/Script/Angelscript`,
np. `DoubleActionFirearm`) — wtedy `BaseBurnRate` nie ma w plikach i zużycie paska jest „missing”.

### Dlaczego bytecode, a nie gotowe pola

- Zestawy poziomów (`BP_WeaponQualitySet_*` → funkcja `ModifyAttributes`) mówią, **która** tablica idzie do
  **której** statystyki i **jaką** operacją (`Add` / `AddMult` / `Multiply`). Sama tablica w danych nie wystarcza:
  gra część zestawów ignoruje (Vulcano „Clip Size”, Bantam „Fire Rate”).
- Mody i amplifikacje (`ModifyWeaponAttributes`). Obok jest gotowy wynik `BakedModifiersDelta`, ale przy
  części amplifikacji **nieaktualny** (Bettina Bigger Mag: brak +15 magazynku). Prawdę ma bytecode.
- `kismet.py` to mały dekompilator tego bytecode'u (tokeny `EX_*` → czytelne linie). `extract.py` czyta z niego
  operacje przez `bytecode_ops(...)`.
- Opis amplifikacji „jak w grze” jest osobno w `DA_Upgrade_*` → `ItemEffectData` (to samo kopiuje wiki).
  `extract.py` porównuje opis z tym, co faktycznie robi kod, i gdy się różnią, do UI idzie wartość z kodu.

## 3. Co trafia do `gamedata.json`

Dla każdej broni m.in.: `id`, `damage`, `rpm`, `mag`, `reload`, `shots[]` (wytrzymałość I–IV), `burn[]`,
`burnMissing`, `falloff`, `recoil`, `disp`, `lv` (wartości na poziomach), `amps` (opis vs kod). Mody: efekty
z kodu. `fetch_data.py` (`merge_gamedata*`) nakłada to na dane z wiki: wytrzymałość bierze z gry, a RPM/mag/
przeładowanie tylko tam, gdzie wiki nie podaje (bo w plikach to wartości bazowe).

## 4. Odświeżenie po łatce

1. Nowy `aes.txt` (jeśli się zmienił), nowy `.usmap`, wpis w `keys/VERSION`.
2. `dotnet run -- json …` → `python3 extract.py` → `python3 ../../fetch_data.py`.
3. `npx tsc --noEmit -p .` i `npx vitest run` w katalogu głównym; `python3 -m unittest tests.test_parsers tests.test_extract`.

## 5. Lokalizacje (tłumaczenia)

Tłumaczenia **nie** są w AngelScripcie — są zwykłymi plikami `.locres` w paczkach, więc da się je wyciągnąć.

Gdzie leżą (język w nazwie katalogu):

```
PioneerGame/Content/Localization/Game/<lang>/Game.locres      # ~14,5 tys. kluczy: nazwy, opisy, UI
PioneerGame/Content/Localization/Shared/<lang>/Shared.locres  # ~0,5 tys.: wspólne (opcje, błędy)
PioneerGame/Content/Localization/XeSS/<lang>/XeSS.locres       # drobiazg, do pominięcia
```

Języki: `de es fr it ja ko-KR pl pt-BR ru tr uk zh-Hans zh-Hant` oraz `en` (źródłowy).

### Pobranie

```bash
cd tools/datamine
# wszystkie języki, Game + Shared
~/.dotnet/dotnet run -- locres 'PioneerGame/Content/Localization/(Game|Shared)/[^/]+/(Game|Shared)\.locres$'
# wynik: out/PioneerGame/Content/Localization/Game/<lang>/Game.json itd.
```

Każdy JSON ma strukturę `{ "<namespace>": { "<key>": "<tekst>" } }`, np.:

```json
"ST_ItemNames_Firearms": { "ST_ITEMNAME_FIREARM_BATTLERIFLE_BREACHACTION_01": "Ferro" }
```

### Podział na kategorie

```bash
python3 locres_split.py   # → out/i18n/<kategoria>.json + out/i18n/index.json
```

Łączy wszystkie języki (Game + Shared) i dzieli namespace'y wg reguł w `RULES` na: `items`, `quests`
(questy, projekty, Trials, wydarzenia), `crafting` (stacje, warsztat, Outpost, schowek), `skills`, `maps`
(lokacje, warunki map, ekstrakcje, wrogowie, tryby), `characters` (NPC, handlarze), `lore` (Codex), `cosmetics`,
`store` (karnet, sklep), `dialogue` (kwestie głosowe, napisy), `tutorial`, `options`, `system`, a resztę do `ui`.
Format: `{namespace: {key: {en, de, …, pl, …}}}`; `index.json` ma listę języków i liczby kluczy.

**Nazw ani celów questów nie ma w `.locres`** — w `ST_Quests` jest tylko UI ekranu questów, a w `ST_CodexRecords`
tytuły filmików questowych. Treść questów najpewniej przychodzi z serwera.

### Jak połączyć tekst z przedmiotem

Każde pole tekstowe w zasobach (np. `ItemName` w `DA_UIMetaData_*`) wskazuje na wpis w `.locres`:

```json
"ItemName": {
  "TableId": "/Game/Pioneer/UI/Localization/ST_ItemNames_Firearms.ST_ItemNames_Firearms",
  "Key": "ST_ITEMNAME_FIREARM_BATTLERIFLE_BREACHACTION_01",
  "SourceString": "Ferro"     // tekst po angielsku, zapisany na sztywno
}
```

- **namespace** = część `TableId` po kropce → `ST_ItemNames_Firearms`.
- **key** = `Key`.
- Tłumaczenie = `<lang>/Game.json[namespace][key]`. Gdy brak wpisu w danym języku, gra używa `SourceString`
  (angielskiego), więc warto mieć go jako wartość domyślną.

Przydatne przestrzenie nazw: `ST_ItemNames_Firearms`, `ST_ItemNames_*` (inne kategorie), `ST_ITEMNAMES`,
`ST_ItemDescriptions_*`, `ST_ItemStats_Modifiers` (szablony efektów modów/amplifikacji, np. `+{0} Base Damage`).

### Propozycja potoku dla strony

1. `dotnet run -- locres …` pobiera wszystkie języki do `out/.../<lang>/*.json`.
2. Skrypt w Pythonie (wzorem `extract.py`) czyta potrzebne namespace'y ze wszystkich języków i składa
   `i18n-game.json` w postaci `{ key: { en, pl, de, … } }` albo `{ lang: { key: tekst } }`.
3. `fetch_data.py` (albo osobny krok) dokłada tłumaczenia do `data.json`, a UI pokazuje nazwy w języku strony.

Nazwy wewnętrzne broni (`id` w `gamedata.json`, np. `BattleRifle_BreachAction_01`) łączą się z kluczem
lokalizacji przez `DA_UIMetaData_*` tej broni — przy eksporcie statystyk warto od razu zapisać `TableId`+`Key`,
żeby nie szukać ich drugi raz.
