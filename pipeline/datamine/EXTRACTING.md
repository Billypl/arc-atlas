# Jak wyciągać dane z plików ARC Raiders (krok po kroku)

Samodzielna instrukcja: nie wymaga wcześniejszej rozmowy. Czytamy paczki gry z dysku przez CUE4Parse.
**Gra nie musi działać**, nic nie wstrzykujemy do procesu, więc EAC/Denuvo nie mają tu nic do roboty.

Skrypty AngelScript (`PioneerGame/Script/PrecompiledScript.Cache`, `Binds.Cache`) są zaszyfrowane XOR-em
(SplitMix64, seed w .exe). Deszyfrowanie: `python3 decrypt_cache.py <plik> [wyjście]` (patrz §11).
Domyślne wartości klas AS (np. BaseBurnRate dla Bantama i Stiletto) są w natywnym kodzie exe (StaticJIT)
— `extract.py` uzupełnia je szacunkiem z wiki (flaga `burnEstimated`).

## 0. Co jest potrzebne

- **.NET 10 SDK** — u mnie `~/.dotnet/dotnet` (wersja 10.0.404). CUE4Parse 1.2.2.202612 wymaga `net10.0`.
- **Python 3** (sama biblioteka standardowa).
- **Paczki gry i klucze**: domyślnie zamrożona kopia buildu 26619995 (wersja 2.6.0 · CL1458797)
  w `D:\ArcRaiders-backup\build-26619995\` → w WSL `/mnt/d/ArcRaiders-backup/build-26619995/` (`Paks/` i `keys/`).
  Inne ścieżki podają zmienne `ARC_PAKS` (katalog z paczkami) i `ARC_KEYS` (katalog z `aes.txt`, `.usmap`,
  Oodle i zlib). Zainstalowana gra: `/mnt/d/SteamLibrary/steamapps/common/Arc Raiders/PioneerGame/Content/Paks`.
- **Klucz i mapowania** z https://github.com/ARC-Data-Raiders/DataRaiders/tree/main/Unpacking:
  - `aes.txt` → `keys/aes.txt` w katalogu `ARC_KEYS` (klucz do paczek; **musi mieć prefiks `0x`**, inaczej nie odszyfruje),
  - `ArcRaiders_*.usmap` → `keys/ArcRaiders.usmap`,
  - wersję wpisz do `keys/VERSION` (np. `2.6.0 · CL1458797`) — ląduje w polu `version` danych.
  Po każdej łatce bierz nowe pliki (DataRaiders je aktualizuje) i podmień.
- Pierwsze uruchomienie `dotnet run` dociąga do `keys/` biblioteki Oodle i zlib (dekompresja paczek).

`keys/`, `out/` i pliki pośrednie są w `.gitignore` — do repo trafiają tylko gotowe `gamedata.json`
(statystyki broni) i `data.json`. Lokalizacje pobiera się osobno (patrz niżej).

## 1. Eksporter (`pipeline/exporter`, C#, CUE4Parse)

Jeden program dla danych wiki i mapy łupu; wszystkie polecenia są opisane na początku `Program.cs`.
Kluczowe ustawienia (już w kodzie, `Files/`):

- `TheiaFileProvider` — **nie** zwykły `DefaultFileProvider`. Embark szyfruje strony paczek dodatkowymi
  plikami `.ucas.meta`/`.pak.meta`; zwykły provider daje śmieci w danych globalnych.
- `provider.ReadScriptData = true` — każe czytać **bytecode funkcji blueprintów**. Bez tego funkcje
  (np. `ModifyWeaponAttributes` amplifikacji) są puste. To jest źródło prawdy, patrz niżej.

Polecenia (`cd pipeline/datamine`, potem `~/.dotnet/dotnet run --project ../exporter -- <polecenie> <regex> [outDir]`):

| Polecenie | Co robi |
|---|---|
| `list <regex>` | wypisuje ścieżki plików w paczkach pasujące do wzorca (do rozeznania) |
| `json <regex> [out]` | ładuje pakiety `.uasset` i zapisuje ich eksporty jako JSON do `out/` |
| `raw <regex> [out]` | zapisuje pliki nie-pakietowe (ini, json, csv) bajt w bajt |
| `locres <regex> [out]` | tłumaczenia z `.locres` → JSON `{namespace: {key: tekst}}` |

Zamiast regexu można podać `@plik` z listą dokładnych ścieżek (po jednej w linii) — tak `map_loot.py`
dociąga tysiące siatek i klas naraz. `json` eksportuje też mapy (`.umap`).

Regex działa na pełnej ścieżce w paczce, bez rozróżniania wielkości liter.

## 2. Statystyki broni (pełny potok)

```bash
cd pipeline/datamine
# a) eksport plików broni, modów i amplifikacji do out/ (JSON)
~/.dotnet/dotnet run --project ../exporter -- json 'Items/(Firearms|Launchers|WeaponMod|Melee)/(?!.*/(T_|SK_|SM_|MI_|M_|CntrlRig|WABP|ABP|A_|AS_|AM_|BS_|NS_|Skins/))[^.]*\.uasset$'
# b) złóż gamedata.json z tego eksportu
python3 extract.py           # zapisze ../../data/gamedata.json
# c) dołóż dane z gry do data.json (reszta pól pochodzi z wiki)
python3 ../wiki/fetch_data.py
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
- `kismet.py` to mały dekompilator tego bytecode'u (tokeny `EX_*` → czytelne linie). `extract.py` (kod w `weapon_data/`) czyta z niego
  operacje przez `bytecode_ops(...)`.
- Opis amplifikacji „jak w grze” jest osobno w `DA_Upgrade_*` → `ItemEffectData` (to samo kopiuje wiki).
  `extract.py` porównuje opis z tym, co faktycznie robi kod, i gdy się różnią, do UI idzie wartość z kodu.

## 3. Co trafia do `gamedata.json`

Dla każdej broni m.in.: `id`, `damage`, `rpm`, `mag`, `reload`, `shots[]` (wytrzymałość I–IV), `burn[]`,
`burnMissing`, `falloff`, `recoil`, `disp`, `lv` (wartości na poziomach), `amps` (opis vs kod). Mody: efekty
z kodu. `fetch_data.py` (`arcwiki/gamedata.py`) nakłada to na dane z wiki: wytrzymałość bierze z gry, a RPM/mag/
przeładowanie tylko tam, gdzie wiki nie podaje (bo w plikach to wartości bazowe).

## 4. Odświeżenie po łatce

1. Nowy `aes.txt` (jeśli się zmienił), nowy `.usmap`, wpis w `keys/VERSION`.
2. `dotnet run --project ../exporter -- json …` → `python3 extract.py` → `python3 ../wiki/fetch_data.py`.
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
cd pipeline/datamine
# wszystkie języki, Game + Shared
~/.dotnet/dotnet run --project ../exporter -- locres 'PioneerGame/Content/Localization/(Game|Shared)/[^/]+/(Game|Shared)\.locres$'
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

1. `dotnet run --project ../exporter -- locres …` pobiera wszystkie języki do `out/.../<lang>/*.json`.
2. Skrypt w Pythonie (wzorem `extract.py`) czyta potrzebne namespace'y ze wszystkich języków i składa
   `i18n-game.json` w postaci `{ key: { en, pl, de, … } }` albo `{ lang: { key: tekst } }`.
3. `fetch_data.py` (albo osobny krok) dokłada tłumaczenia do `data.json`, a UI pokazuje nazwy w języku strony.

Nazwy wewnętrzne broni (`id` w `gamedata.json`, np. `BattleRifle_BreachAction_01`) łączą się z kluczem
lokalizacji przez `DA_UIMetaData_*` tej broni — przy eksporcie statystyk warto od razu zapisać `TableId`+`Key`,
żeby nie szukać ich drugi raz.

## 6. Łup na mapach (pojemniki, wraki, skrytki — z pozycjami)

```bash
cd pipeline/datamine
# a) mapy: główny .umap + komórki World Partition (~6,5 GB JSON, ~4 min) + kwadraty map z gry
~/.dotnet/dotnet run --project ../exporter -- json 'Pioneer/Maps/(BuriedCity_01|FrozenTrail_01|MountainCompound|RivenTides_01|Spaceport_01|TheBlueGate_01|TheDam_02)/[^/]+_P(/_Generated_/[^/]+)?\.umap$' out/maps
~/.dotnet/dotnet run --project ../exporter -- json 'Pioneer/Maps/[^/]+/DA_[^/]*MapWidgetMetaData[^/]*\.uasset$' out/maps
# b) DA pojemników, ping info, aktywności łupu (punkt startowy dla zasobów)
~/.dotnet/dotnet run --project ../exporter -- json '/(DA_LootContainer|BP_SocketContainer|BP_SalvageContainer|DA_PingInfo)_[^/]*\.uasset$|Interactables/LootActivity/[^/]*\.uasset$' out/assets
# c) skan → lista brakujących siatek/klas/instancji poziomów → eksport; powtarzać, aż refs.txt pusty (3–4 razy)
python3 map_loot.py scan
~/.dotnet/dotnet ../exporter/bin/Debug/net10.0/Exporter.dll json @out/maploot/refs.txt out/assets
# d) wynik (potrzebuje też out/i18n z sekcji 5)
python3 map_loot.py build    # → out/maploot/<Mapa>.json + out/maploot/summary.md
```

Skąd się biorą punkty (każda mapa ma trzy źródła, wszystkie z pozycją w cm, układ świata UE):

- **socket** — zwykłe siatki (szafki, szuflady, auta, serwery, rośliny…) mają socket z tagiem
  `Socket.LootContainer.<Kategoria>.<Obiekt>`; gra tworzy tam pojemnik wg `DA_LootContainer_*` (tag → klasa).
  Siatki są też w instancjach HISM (`PerInstanceSMData`) i w komponentach blueprintów (wtedy siatka jest w
  szablonie klasy, nie w poziomie). Kategoria łupu = trzeci człon tagu → `ST_ItemDisplayTags` (Przemysł, Medycyna…).
  Tagi `Socket.Loot.*` (bez `Container`) to luźny łup — pominięte.
- **placed** — aktorzy postawieni w poziomie z komponentem łupu (`LootInteractionComponent` itp.): sterty wraków,
  głowy barona, szafki Kombajnu, kupy śniegu.
- **spawn** — aktorzy z `WeightedActorTypes` (spawnery i `GameModeLocationMarker`): skrytki łupieżców, plecaki,
  skrzynie, wraki ARC, kosze owoców. Aktywności (`ActivityNode` → `ActorSpawnerActivityContainer`) mówią, ile
  spawnerów z puli rusza (`SpawnersMin/Max`) i w jakich wariantach rundy (`ContentTags` = `RoundConfiguration.*`).
  Spawner bez aktywności uruchamia skrypt/quest (np. skrytki koczowników na Mroźnym szlaku).

Dodatkowo:

- **Warstwy danych** — komórka mapy należy do warstw (`DataLayers` w `WorldPartitionRuntimeLevelStreamingCell`);
  `RoundConfiguration_Coldsnap` itd. = obiekt tylko w tym wariancie rundy (np. kupy śniegu na Zaporze).
- **Instancje poziomów** — `LevelInstance` / `LevelInstanceSpawner` wskazują osobne `.umap` (wnętrze i trasy
  Walkera, radiowozy, TubeDelivery); skrypt wczytuje je rekurencyjnie i przelicza na współrzędne mapy (`sources`).
- **Kwadrat mapy** — `DA_*_MapWidgetMetaData` (`WorldPosition`, `WorldSize`, tekstura mapy z gry). Punkty poza nim
  (drzewa na horyzoncie) są odrzucane (`offmap`). Na teksturze: `u = (x − pos.x) / size.x`, `v = (y − pos.y) / size.y`.
- Pozycje sprawdzone: obszar „Baron Husk” na Zaporze leży 9 m od wyliczonego wraku barona.

Jak gra losuje spawnery (pola `pools` i `activities[].choices/p` w wyniku):

1. **Wariant rundy** — `ContentTags` węzła wybiera gałąź (Standard, Coldsnap, CacheThemAll…); gałęzie się wykluczają.
2. **Węzeł k z n** — `ActivityNode` uruchamia `SubnodesMin..Max` z `Subnodes`, równo albo wg `Weight`
   (`bUseWeightingForChildNodeSelection`). Np. klastry Extractora: 7–8 z 13 (Zapora, Błękitna Brama), 5–6 z 9 (Port).
   Klaster to 1–2 spawnery, które pojawiają się razem.
3. **Pula** — kontener losuje `SpawnersMin..Max` ze swoich spawnerów. W danych nie ma wag ani odległości między nimi,
   więc dla danych to równy los (sam algorytm jest w C++).
4. **Punkt spawnera** — spawner z kilkoma `PlacementPointList` stawia obiekt w jednym z nich: to jedno miejsce
   z wariantami (Zapora: 302 z 753 spawnerów).
   Lista działa tylko wtedy, gdy **komponent** (`ActorSpawnerComponent`, nie aktor) ma `PlacementMethod` = `PointList`.
   Bez tego pola obowiązuje wartość domyślna `SpawnerLocation`: obiekt stoi w miejscu spawnera, a lista jest
   nieużywaną pozostałością (19 stojaków na broń na Mroźnym szlaku, plecak w Porcie). Blueprint może ustawić metodę
   za swoje spawnery (`BP_ActorSpawner_BuriedDetectableItem`). Trzecia metoda, `Volumes`, losuje miejsce w bryle
   z pola `Volumes` aktora (5 spawnerów w Porcie); na mapie jest tylko jej środek.

Sockety pojemników ogranicza z kolei `LootPlacementLimiter`: w obszarze POI (`Volumes`) najwyżej `Limit` socketów
danego tagu (np. `Socket.Loot` ≤ 10). Na razie niemodelowane.

Czego brak: sockety `ARC.Wreck03` i `Raider.Backpack` nie mają `DA_LootContainer` (gra nic tam nie tworzy);
„Nomad Basket” z lokalizacji nie jest użyty w żadnym zasobie (pewnie AngelScript); zawartość łupu pojemników
(tabele) też jest poza plikami danych.

## 7. Przeciwnicy ARC (HP części, słabe punkty, modele 3D)

Wynik: `enemies.json` (w repo, dane widoku `#arcs`) i `assets/models/<id>.bin` (poza repo, jak `icons/`).

```sh
cd pipeline/datamine
D=~/.dotnet/dotnet
$D run --project ../exporter -c Release -- json 'Content/Pioneer/Enemies/.*/(DA_Balancing_C_|DA_EnemyMetaData_|DA_EnemyType_|C_|CS_|CSSC_|CSSM_)[^/]*\.uasset$' out/enemies
$D run --project ../exporter -c Release -- skel 'Content/Pioneer/Enemies/(?!.*Enemies_Archive).*/SK_[^/]*(?<!_Skeleton|_PhysicsAsset)\.uasset$' out/skel
python3 enemies.py      # potrzebuje też out/i18n z §5 (nazwy EN/PL)
```

- **Lista przeciwników:** `DA_EnemyType_*` z `DevelopmentAvailability = UserFacing`. Nazwa idzie przez wspólny
  `PersistenceDataAsset` do `DA_EnemyMetaData_*` (klucz `ID_ENEMY_*`), więc nie trzeba zgadywać, że np. Meerkat to
  Skulker, Runner to Shredder, a Tarragon to Bully. Metadane Wieżyczki leżą w `Enemies_Archive`,
  dlatego eksport JSON nie pomija tego folderu (balans stamtąd `enemies.py` ignoruje).
- **HP:** `DA_Balancing_C_*` → `AttributeData[]`: zapytanie o tagi części (`FGameplayTagQuery`) → `Health`.
  Żadna część w buildzie 26619995 nie pasuje do dwóch reguł o różnym HP; gdyby zaczęła, `enemies.py` przerwie z błędem.
- **Część → kość:** `C_*` → `CS_*` → `CSSC_File` (`CSSC_*` albo `CSSM_*`): `MergedBoneNameToPartTagsMap` (tagi) i
  `BoneNameToPartResistanceGroup` (klasa: Armor, WeakPoint, Critical, Fragile, Sturdy, Normal). Trójkąt modelu należy do części,
  której kość ma największą wagę; kość bez tagów bierze je od rodzica.
- **Co odpada:** `C_*.HealthService.ChainDestructionEventDefinitions` (np. zniszczony przegub Bastiona urywa dolną część nogi).
- **Model:** gra ma gotowe LOD-y; `exporter/Models/SkelExport.cs` bierze najdokładniejszy do 23 000 trójkątów (`SKEL_TRIS`), bez tekstur.
  `enemies.py` pomija naklejki i ekrany, skleja wierzchołki i zapisuje pozycje w 16 bitach: 30–220 KB na model.
- **Wyjątki:** Tick to jedna część (bryła statyczna), a widoczny model ze szkieletem jest w `Client_Only_SkeletalMesh`.
  Frigate Cannon ma wszędzie 999999 HP, czyli jest nie do zniszczenia.

- **Mnożniki na klasy części** są po stronie broni (`BP_Item_*`), nie przeciwnika: `AiArmorDamageMultiplier` (pancerz) i
  `AIWeakSpotDamageMultiplier` (słaby punkt) → `arcArmor`, `arcWeak` w `gamedata.json`. Brak wartości liczymy jako 1:
  dla pancerza zgadza się to z wiki, dla słabych punktów to założenie. Strzały na część liczy z nich `src/game/time-to-kill.ts`.
- **Łup** nie pochodzi z gry, tylko z sekcji „Loot” na wiki (`fetch_arcs` w `pipeline/wiki/arcwiki/loot.py` → `arcs` w `data.json`).

Czego nie ma w paczkach: mnożników dla pozostałych klas (Critical, Fragile, Sturdy; liczymy ×1) i tego, ile obrażeń
w część przechodzi na kadłub (liczy to zaszyfrowany AngelScript; `AiArmorPropagationMultiplier` broni jest pewnie częścią
tego wzoru, nieużywany).

## 8. Miejsca z łupem ARC (fregata, upadły cesarz, kombajn, wraki)

Wynik: `places.json` (w repo, dane stron `#place-<id>`). Potrzebuje też wyników §5 (nazwy), §6 (mapy) i §7 (id przeciwników).

```sh
cd pipeline/datamine
D=~/.dotnet/dotnet
$D run --project ../exporter -c Release -- json 'Interactables/(Frigate|FlyingPlatforms|CollectorTransmitterPanel)/(.*/)?(BP|DA|LI)_[^/]*\.(uasset|umap)$|Interactables/(Harvester_01|Extractor)/BP_[^/]*\.uasset$|Session/BP_WaveSpawnSequence_[^/]*\.uasset$|EnemyGroupTables/.*EGT_[^/]*\.uasset$|MapConditions/.*DA_[^/]*\.uasset$|POI/FrozenTrail/Walker_01/.*(LI_Walker|BP_|GE_)[^/]*\.(uasset|umap)$' out/places
python3 places.py
```

- **Kryptonimy:** cesarz to `Collector` (elementy) i `Walker` (wnętrze), asesor `Extractor`, kombajn też `Peppermint` (jak królowa), Hydra `Kebab`,
  Działo fregaty `Rose`, kurier `ARC_CargoShip`. Odzyskiwacz ARC to w kodzie `Courier`, więc to nie to samo co kurier na stronie.
- **Fregata:** cały statek to jeden poziom `LI_FrigateBlockout_Packed`, wstawiony na pięciu mapach. Liczby sztuk pochodzą z niego: 26 osłon
  `BP_FrigatePowerCoreShield` (850 HP) i 32 `BP_FrigateWeakPoint` (200 HP). Osłony to „Power Cores” z wiki: po 2–4 siedzą na 10
  aktorach `BP_FrigatePowerCore`, które własnego HP nie mają. Podział na sekcje wynika z pozycji: 6 w dolnym atrium, 12 na
  pokładzie, 8 we wnętrzu. Wiki raz podaje 18, raz 20 rdzeni przed ładownią; w plikach jest 18.
- **Hydry na fregacie:** punkty `Spawn_Kebab*` w `BP_FrigateBlockout`: 14 stałych, 2 przy rdzeniach na trzy przyciski, 4 + 2 przy zatrzaskach.
- **Fale:** `BP_WaveSpawnSequence_*` wskazuje tabelę `EGT_*`, a gra losuje z niej jedną grupę. Posiłki fregaty: `DA_FrigateAIManager`,
  fale przy ładunku: `BP_PreciousCargo`, ostatnia sala cesarza: `BP_CarrierCoupler`, asesor: `BP_Extractor`.
- **Cesarz:** wnętrze to część stała `LI_Walker_01_Int_04` i poziomy wymienne, wczytywane przez `LevelInstanceSpawner` w tym samym
  miejscu: sześć tras `LI_Walker_Route_{1,2,3}{A,B}` (zajmują tę samą przestrzeń, więc w rajdzie jest jedna), trzy labirynty
  `LI_Walker_Maze_0{1,2,3}` piętro niżej i niewidzialna ściana `LI_Walker_RouteBlocked`.
- **Trasy cesarza (reguła losowania):** jest w danych mapy, w `ActivityArea_FrozenTrail` (dziś komórka `9OG3…`; szukaj węzła `CollectorRoutes`).
  Każdy z sześciu węzłów `1A`–`3B` ma `LevelInstanceSpawnerActivityContainer` z trasą i z listą labiryntów (1A i 2B: żadnego, 2A: tylko 2 i 3)
  oraz węzeł `Enemies` ze `StaticSpawnActivityContainer`: hydra to `BP_SnapStaticSpawner_Kebab`, 1 stała plus 2 z 6 miejsc albo 3 z 3 (1B, 2A).
  Samych spawnerów w paczkach klienta nie ma: `SubObjectsToCellRemapping` w `FrozenTrail_01_P` przypisuje 8 spawnerów hydr do komórki `C48L…`,
  ale w surowym pliku tej komórki nazwy `Kebab` ani `SnapStatic` nie występują.
- **Miejsca i rodzaje stałych maszyn** (`emperor-spawns.json`, 20 spawnerów; plik jest poza repo ze względu na licencję źródła) są więc spoza plików klienta: z `content/maps/FrozenTrail_01_P/arc-spawners.json`
  w publicznym repo `NobodyByName/ARES-Server` (GPL-3.0; położenie, nazwa i tabela przeciwników). Wszystkie 20 id zgadza się z id w naszym
  `CollectorRoutes`, a położenia 8 hydr (X, Y) z niezależną mapą allthings.how. Trasy i losowanie (2 z 6) bierzemy z plików gry.
  `drop` to odległość do najbliższej powierzchni w modelu: spawner „Snap” przyczepia maszynę do powierzchni, ale której, nie wiemy na pewno
  (wieżyczki). Skład grup (`SQUADS` w `place3d/catalog/emperor.py`) pochodzi z tabel `EGT_StaticWorld_*`.
- **Ruchome maszyny** (`MOVES`, tamże): krzywe `C_Collector_*` z `MovingPlatforms/Collector`, przesunięcie w osi bryły `PlatformMesh`. Co i kiedy je
  uruchamia, jest w AngelScripcie, więc fazy względem siebie nie znamy. Prasy, tłok i filar ruszają w grze po wyzwoleniu, wózki jeżdżą same.
  Pod koniec drogi obrysy pras nachodzą na siebie o ok. 4 m; czy gra zatrzymuje je wcześniej, nie sprawdzono.
- **Kolejność sal:** z drzwi `BP_InteractiveDoor_Walker_01` w poziomach tras. `bAllowTriggerFromSideA/B` mówi, z której strony się otwierają
  (A to strona +X drzwi), `bIsExitDoor` to wyjście do szybu, a drzwi bez flagi są zamknięte. Co jest po obu stronach, sprawdziło wypełnianie
  wokselowe brył: w 1A i 3A do ostatniej sali wchodzi się prawym skrzydłem, w 2B i 3B lewym, a przejście lasery–magazyn w 1A i 3B
  zastawia ściana ładunków. Wynik to `path` w `ROUTES` (`place3d/catalog/emperor.py`); po zmianie poziomów trzeba go sprawdzić od nowa.
- **Lasery:** `BP_Collector_Laser_01` (12 promieni na pierścieniu) i `_02` (12 pojedynczych). Ruch jest w krzywych `C_Collector_Laser_02` (obrót 360°/25 s)
  i `C_Collector_Laser_01` (5,8 m w 3 s, powrót do 8 s), numery są zamienione. Osłony to `BP_LaserBlocker`: jeden układ w 1A/1B/2A, drugi w 2B/3A/3B.
  Obrażenia: `DamagePerBeam` 5 na promień i `GE_Burning` (1,125 co 0,1 s przez 1,5 s, bez kumulacji). Klasa AS `AWalkerLaser` ma
  `IsBeamBlockedBeforeTarget_Server` i `IsLaserBlockerHit`, więc promień zatrzymany przez `BlockerBox` nie rani tego, co za nim. Wartości domyślnych
  `bBeamEmitterAtPositiveAxisEnd` i `bOnlyDesignatedBlockersClip` nie odczytamy (StaticJIT): nie wiemy, od którego końca świeci promień ani czy
  zatrzymują go też zwykłe ściany.
- **Kroki na fregacie** (`ORDER` w `place3d/catalog/frigate.py`): sieć to `PowerOutSoftConnections` w `LI_FrigateBlockout_Packed`. Do przekaźnika `BP_FrigateHatchRelay` (6 par klap)
  dochodzi 6 wejść: `BP_Frigate_BreachableCore` (4 rdzenie po trzech przyciskach) i 5 grup z górnego pokładu (12 rdzeni). Przekaźnik otwiera
  `BP_FrigateHull_Gate_02`, a ta zasila zatrzaski. Dwa pozostałe rdzenie atrium otwierają `BP_Frigate_CargoGate_01`, która zasila bębny
  (`BP_Frigate_CargoRatchet`). Każdy zatrzask zasila też jedna para rdzeni z wnętrza. Wcześniejsze „ładownia po 18 rdzeniach” było błędne.
  Liczba osób: winda ma `MoveRequiredActiveCount` 2, rdzeń 3 skoordynowane interakcje. Zatrzaski i bębny mają po 2 interakcje (A i B), a pomost
  przycisk wysunięcia i blokady: „2 osoby” to stąd wniosek, nie pole w pliku. Poradniki mówią o co najmniej dwóch osobach przy zrzucie.
- **Sala z celami:**
  W trasach 1A i 2B `BP_CoolingApparatusPlatform_01` losuje 4 z 35 `BP_SignalWeakPoint` (grupy 3, 9, 9 i 14, po jednym z grupy). Niestabilny pojemnik: `GE_WalkerPayload_Explosive` (60 obrażeń, 3 m).
- **Czego nie ma:** HP żółtych celów kombajnu i słabych punktów w cesarzu (wartość domyślna z AngelScriptu) oraz zawartości pojemników.
  Łup jest z wiki (`fetch_places` w `pipeline/wiki/arcwiki/loot.py` → `places` w `data.json`).

## 9. Modele 3D miejsc

Wynik: `assets/models/place-<id>.bin` (poza repo, jak modele ARC) i `place-models.json` (w repo: części, liczby sztuk, opis pliku).

```sh
cd pipeline/datamine
D=~/.dotnet/dotnet
$D run --project ../exporter -c Release -- scene '/(LI_FrigateBlockout_Packed|LI_Walker_01_Int_04|LI_Walker_(Route_[123][AB]|Maze_0[123])|11X09U0CD11KIH9CBHFDHDU9U|C48LQWXF8WBMY4V0K37ZMQD94)\.umap$|/(BP_CollectorTransmitterPanel|BP_ARC_CargoShip|BP_ProbeCrashed_02|BP_Husk_BaronHead_WA|BP_DeforesterHusk|BP_ARCHusk_Medium_WA|BP_ARCHusk_Small_WA)\.uasset$' out/scene
$D run --project ../exporter -c Release -- skel '/SK_Probe_02\.uasset$' out/scene/skel
python3 place_models.py            # albo z id, np. python3 place_models.py frigate
```

- **`scene`** (`exporter/Models/SceneExport.cs`) składa bryły statyczne poziomu albo blueprintu: wartości z szablonów, instancje, zagnieżdżone poziomy
  i gniazda. Biblioteka pomija `AttachSocketName`, a wiszą na nim m.in. cele kombajnu: bez tego wszystkie leżą w jednym punkcie.
- **Skąd co jest:** kombajn to komórka Zapory `11X0…`, kadłub i nogi cesarza to komórka Przełęczy `C48L…` (nazwy komórek zmieniają się
  z buildem: szukaj `BP_HarvesterHull_C` i `SM_FZT_Walker_01_Ext_Body_A` w `out/maps`), wnętrze cesarza to `LI_Walker_01_Int_04`.
  Asesor to szkielet `SK_Probe_02`.
- **Opis miejsca** to plik w `place3d/catalog/`: sceny, części, pokoje, trasy, ruch, lasery i kroki. Kod, który składa model, jest w `place3d/`.
- **Części** (`parts`) wybiera wzorzec na klasę aktora albo nazwę bryły; reszta to kadłub. Efekty, światła, naklejki
  i śnieg są pomijane. Budżet trójkątów dzieli się według rozmiaru bryły.
- **Warianty:** trasy i labirynty cesarza to osobne pliki `assets/models/place-emperor-<route|maze>-<nazwa>.bin`, w skali modelu głównego.
  Strona pobiera tylko wybrane (listy „Trasa” i „Labirynt” obok modelu). W budżecie trójkątów wariant liczy się ułamkiem.
- **Lasery:** osobny plik `assets/models/place-emperor-lasers.bin` (obudowy, które się ruszają), a promienie i ruch są w `lasers` w JSON-ie.
- **Pomieszczenia:** `ROOMS` w `place3d/catalog/emperor.py`. Obrys pokoju liczy się z jego brył (`SM_FZT_WalkerInterior_*`), a miejsce
  startu kamery „od środka” jest wpisane ręcznie w metrach: po zmianie poziomu w grze trzeba je obejrzeć. Nazwy pokoi są nasze.
- **Uproszczenia:** przy ładunku kombajnu model pokazuje
  przekaźnik (`BP_CollectorTransmitterPanel`), a przy sondzie wersję rozbitą.

## 10. Zanim napiszesz „tego nie ma w plikach”

Kilka razy uznaliśmy, że czegoś nie ma, a było:

| Co | Gdzie było | Czemu umknęło |
|---|---|---|
| Mnożnik obrażeń w słabe punkty i pancerz | `BP_Item_*` broni | szukaliśmy tylko przy przeciwniku |
| Wymienne wnętrza cesarza (6 tras, 3 labirynty) | osobne poziomy `LI_Walker_*` | wzięliśmy tylko poziom główny |
| Reguła losowania tras i liczba hydr | `ActivityArea_FrozenTrail`, węzeł `CollectorRoutes` | szukaliśmy we wnętrzu, a ona jest na mapie, która je wczytuje |
| Sala z celami zamiast labiryntu (1A, 2B) | poziomy tras i lista labiryntów w węźle trasy | model pokazywał oba naraz i nikt nie sprawdził, czy to możliwe |
| Dwa układy osłon przed laserami, ruch laserów | `BP_LaserBlocker` w trasach, krzywe `C_Collector_Laser_*` | bryły potraktowane jak nieruchome, trasy nieporównane ze sobą |
| W których salach są hydry | poradniki graczy | po braku w plikach nie zajrzeliśmy nigdzie indziej |
| Dokładne miejsca hydr i rodzaje pozostałych maszyn | publiczne dane społeczności, dopasowane po id spawnerów | „nie ma w kliencie” wzięliśmy za „nie da się ustalić” |
| Metoda ustawiania spawnera (`PlacementMethod`) | na komponencie `ActorSpawnerComponent` | czytaliśmy ją z aktora; pusty wynik u wszystkich braliśmy za „gra tego nie podaje” |

Lista kontrolna:

1. **Kto tego używa?** Szukaj nie tylko w samym obiekcie, ale też w tym, co go wczytuje, losuje albo atakuje (mapa, `ActivityArea_*`, broń).
2. **Rodzeństwo:** wypisz `list` całego katalogu i wszystkie numery albo litery w nazwach (`_01`, `_02`, `1A`…). Każdy plik użyty albo z powodem pominięcia.
3. **Porównaj warianty** klasa po klasie: różnica w liczbie aktorów to zwykle coś, co gracz zauważy.
4. **Kryptonim i nazwa:** szukaj obu (`Kebab` i `Hydra`), w `out/` i w surowym pliku (`raw`), z próbą kontrolną na nazwie, która na pewno tam jest.
5. **Ruch i czas:** krzywe `C_*`, timeline'y i bytecode blueprintu, nie same bryły.
6. **Gracze:** porównaj z wiki i poradnikami. To, co opisują, a czego u nas nie ma, jest na liście braków.
7. **Puste pole to nie odpowiedź.** Gra zapisuje tylko to, co różni się od domyślnego. Gdy pole jest puste wszędzie, sprawdź, czy nie
   leży na komponencie albo w blueprincie. Gdy puste jest tylko u części, znaczy „wartość domyślna”: listy wartości i ich kolejność
   są w pliku `.usmap` (pierwsza, 0, to zwykle domyślna).
8. **Zapis braku:** pisz „nie znalazłem w X i Y”, nie „nie ma”. „Nie ma” dopiero po punktach 1–4 i 7, z dowodem.

## 11. Deszyfrowanie skryptów AngelScript

Pliki `PioneerGame/Script/PrecompiledScript.Cache` (bytecode) i `Binds.Cache` (bindingi typów UE)
są zaszyfrowane szyfrem strumieniowym XOR opartym na SplitMix64 z hardcodowanym seedem w .exe.

```bash
cd pipeline/datamine
# wyciąg plików cache (raw, żeby CUE4Parse nie próbował ich deserializować)
~/.dotnet/dotnet run --project ../exporter -- raw 'PioneerGame/Script/(PrecompiledScript|Binds)\.Cache$'
# deszyfrowanie
python3 decrypt_cache.py out/PioneerGame/Script/PrecompiledScript.Cache
python3 decrypt_cache.py out/PioneerGame/Script/Binds.Cache
# wynik: out/PioneerGame/Script/decrypted/PrecompiledScript_decrypted.bin itd.
```

Format pliku: `Magic(4B) + Version(4B, uint32=1) + zaszyfrowany payload`. Magic to `ASPJ` (skrypt)
albo `ASBD` (bindingi). Szyfrowanie zaczyna się od bajtu 8 — sam DataGuid jest zaszyfrowany.

Odszyfrowany payload skryptu: `DataGuid(16B) + BuildIdentifier(uint32, 4=Shipping) + ModuleCount(uint32) + moduły...`.
Odszyfrowany payload bindingów: `BindingCount(uint32) + wpisy (FString nazwa + FString ścieżka UE + właściwości...)`.

Algorytm (SplitMix64): seed w `keys/as-seed.txt` (poza repo; wartość jest na stałe w `PioneerGame.exe`), stałe `GOLDEN=0x9E3779B97F4A7C15`,
`MUL1=0xBF58476D1CE4E5B9`, `MUL2=0x94D049BB133111EB`. Keystream: `z=state; z=(z^(z>>30))*MUL1;
z=(z^(z>>27))*MUL2; z=z^(z>>31)`; XOR 8 bajtów LE; `state+=GOLDEN`. Pierwszy krok używa seeda
bez dodawania GOLDEN.

Skrypt wymaga numpy do szybkiego działania (~0,2 s na 36 MB); bez numpy działa, ale ~3 s.

### Parser modułów

`parse_asmodules.py` parsuje odszyfrowany PrecompiledScript.Cache do ostatniego bajtu.
Struktury: moduły → klasy (właściwości, metody, konstruktory) → funkcje (bytecode, ID) → enumeracje → globale.
Na końcu pliku: tablice referencji (TypeReferences, FunctionReferences, GlobalReferences, PropertyReferences, StaticNames).

```bash
python3 -I parse_asmodules.py out/PioneerGame/Script/decrypted/PrecompiledScript_decrypted.bin
```

### Domyślne wartości właściwości (StaticJIT)

ARC używa StaticJIT (Hazelight AngelScript plugin) — `__InitDefaults` ma pusty bytecode w cache,
bo skompilowany jest do natywnego kodu maszynowego w PioneerGame.exe. Domyślne wartości klas AS
(np. `UWeaponItem.BaseBurnRate`) są więc niedostępne z samego cache. Większość stron `.text` w exe
jest wyzerowana (EAC/Denuvo dekoduje je dopiero przy wykonaniu), więc z dumpa pamięci też nie da się
odczytać wszystkich.

Broń, która nie nadpisuje `BaseBurnRate` w swoim BP (Bantam, Stiletto), używa domyślnej klasy AS.
Wartość **0.000992** (≈1009 strzałów na I) pochodzi z danych wiki — `extract.py` ustawia ją
automatycznie z flagą `burnEstimated`.

### Mechanika paska trwałości (z dekompilacji natywnego kodu)

`FQuantizedDurability` przechowuje pasek jako **uint16** (0–65535), gdzie 65535 = 100%.
Stała skalowania `65535.0` (double) jest w sekcji `.rdata` exe.

```c
// SetValue(float value) — ustawia pasek (0.0–1.0 → 0–65535)
bool SetValue(float value) {
    uint16_t v = (uint16_t)(value * 65535.0);
    bool changed = (this->value != v);
    this->value = v;
    return changed;
}

// Burn(float delta) — zmienia pasek o delta (ujemne = zużycie)
bool Burn(float delta) {
    int d = (int)(delta * 65535.0);
    if (d == 0) return false;
    int result = clamp((int)this->value + d, 0, 65535);
    this->value = (uint16_t)result;
    return true;
}
```

Formuła strzałów: `effectiveBurnRate = BaseBurnRate × (1 + modifier)`, `shots = floor(1 / effectiveBurnRate) + 1`.
Dla BaseBurnRate = 0.000992 i modifierów `[0.0, −0.1, −0.2, −0.3]`: 1009 / 1121 / 1261 / 1441 strzałów (I–IV).

## 12. Czego model sam nie mówi (fakty do renderów)

Rzeczy z plików gry, na których potknęły się obrazy miejsc. Jak renderer je rysuje: `pipeline/maps/docs/PIPELINE.md`.

- **Kolor bywa w parametrach, nie w teksturze.** Murale i znaki (`Mask` albo `X`) mają w kanałach tekstury maski, a kolor każdego
  kanału w parametrach `Color Red`, `Color Green`, `Color Blue` (znaki: `R`, `G`, `B`), a przy `UseAlpha` także `Color Alpha`.
  Sam czerwony kanał daje mural bez dwóch z trzech kolorów.
- **Materiał bywa nadpisany na mapie.** Płaskie naklejki (`SM_DecalMesh_*`, `SM_DecalSplinePlane`) mają w modelu materiał zastępczy,
  a właściwy jest w komponencie na mapie (`OverrideMaterials`). Sam model to szara płyta.
- **Bryły, których gracz nie widzi:** `SM_LightGeo_*` (mgła i światło), `SM_LightBlockBox_*` (tylko rzucają cień),
  `1M_Cube` (obszary zadań, do 145 m długości).
- **Trójkąty zapisane dwa razy.** 242 z 6507 siatek mają ponad 1 m² trójkątów leżących dokładnie na sobie, po jednym na stronę
  (np. całe `SM_MCP_Assembly_Walls_03_A`). Gra rysuje tylko stronę zwróconą do kamery.
- **Ta sama nazwa, inna tekstura.** Gra używa niektórych nazw tekstur w dwóch folderach (np. `T_Concrete_Wall_05_CR`), więc
  tekstury trzeba rozróżniać po pełnej ścieżce.
- **Alfa to osobne dane.** W kanale alfa kolorów i normalnych jest wysokość, szorstkość albo metal, nie przezroczystość.
  Biblioteka, która mnoży kolor przez alfę, psuje teksturę.
- **Frozen Trail ma własne materiały przyrody:** skały i zaspy wychodzą z `M_FZT_Nature_01` i `M_FZT_SnowPiles_01`, a nie z tych co na
  innych mapach. Reguła szukająca przyrody po nazwie materiału musi znać oba.
- **Beton ścian** (`M_ArchitecturePreset_Concrete_01`) ma oprócz tekstury koloru parametry. Strona ich jeszcze nie pokazuje,
  próbna wersja jest za przełącznikiem `CONCRETE=1`:
  - `Tint`: mnoży teksturę razy dwa, więc 0,5 to „bez zmiany” (tak najlepiej wychodzą średnie z `RT Base Color`),
  - `Tiling`: jak gęsto powtarza się wzór na UV ściany. Ściany są rozwinięte w jednej skali, 2,33 m na powtórzenie, więc 0,25 daje
    9,3 m. Bez tego parametru wzór powtarza się za często,
  - `Overlay`: tekstura plam `T_Concrete_Color_Var_*`. Działa tylko z przełącznikiem `UseOverlay` (domyślnie wyłączony).
    `Use UV0 as Overlay UVs` też jest domyślnie wyłączony, więc plamy liczymy w skali wzoru ściany. To wniosek, nie pewność:
    zrzutów z gry do porównania nie mamy,
  - `T_Concrete_Color_Var_11` ma namalowane ciemne kwadratowe płyty i na podłodze daje szachownicę (używa go 10 z 463 materiałów),
  - druga tekstura (`CR Blend`, 172 materiały z `Enable Blend Textures`): nie wiadomo, jaka maska ją nakłada,
  - farba: `Use Paint`, `PaintColor1`, `PaintColor2`, `PaintLimit*`.

  Wartości domyślne przełączników są w `CachedExpressionData` materiału głównego.
  Jak gra je łączy, nie wiadomo: grafu materiału nie znaleźliśmy w paczkach. `RT Base Color` to średni kolor materiału: dla
  `MI_LaunchTunnelWalls_02` wynosi (0,558, 0,521, 0,456), a średnia tekstury (0,565, 0,539, 0,485), obie liniowo.
  Nadaje się do sprawdzenia, czy wybrana tekstura jest właściwa.

Wszystkie parametry materiałów wypisuje `Exporter matparams <lista> <folder>` ze zmienną `MATPARAMS_WANT=.`.
