# Wyniki dataminingu ARC Raiders (build 26619995, v2.6.0)

Konkretne liczby wyciągnięte z plików gry. Instrukcje ekstrakcji → `EXTRACTING.md`.

## Pancerze

| Typ | HP | Mitygacja/plate | Utrata trwałości od DMG | Strefy | Naprawa w ruchu |
|-----|----|-----------------|------------------------|--------|-----------------|
| Light | 40 | 40.0% | *(default)* | Body, Head, Legs | tak |
| Medium | 70 | 42.5% | *(default)* | Body, Head, Legs | tak |
| Heavy | 90 | 52.5% | 15% | Body, Head, Legs | tak |

Źródło: `BP_Item_Armor_{Light,Medium,Heavy}Body` (CUE4Parse).

## Pasek trwałości broni

Pasek = uint16 (0–65535). Zużycie na strzał = `BaseBurnRate × 65535`.
Strzały = `floor(1 / (BaseBurnRate × (1 + modifier))) + 1`.

Modyfikatory jakości: I = 0.0, II = −0.1, III = −0.2, IV = −0.3.

Dla BaseBurnRate = 0.000992: 1009 / 1121 / 1261 / 1441 strzałów (I–IV).

Źródło: dekompilacja `FQuantizedDurability.Burn()` i `SetValue()` z natywnego kodu StaticJIT.
Kod → EXTRACTING.md §11.

## Zakopane skarby (Buried Treasure)

### Szansa na pułapkę

| Wariant | TrapChance | Pułapka |
|---------|-----------|---------|
| **Base** (Suitcase, AmmoBox, MedicalBag, WeaponCase) | **30%** | Tick |
| SpawnItem (losowy przedmiot) | 30% (dziedziczy) | Tick |
| **SpawnItem_Blizzard** | **10%** | Tick |
| **SpawnItem_Blizzard_Key** | **20%** | Tick |
| SpawnItem_Frozen | 30% (dziedziczy) | Tick |

Jedyny wróg w `TrapSpawnList`: `DA_EnemyType_Tick`, weight = 1.0.

### Wartość łupu i czas kopania

| Wariant | SpawnValue | Loot table | SingleItem | Czas kopania |
|---------|-----------|------------|------------|-------------|
| Suitcase | *(kontener)* | `Loot.Activity.BuriedTreasure` | nie | 6s |
| AmmoBox | *(kontener)* | `Loot.Container.AmmoBox` | nie | 6s |
| MedicalBag | *(kontener)* | `Loot.Container.MedicalBag` | nie | 6s |
| WeaponCase | *(kontener)* | `Loot.Container.WeaponCase` | nie | 6s |
| SpawnItem | 10 000 | `BuriedTresureSingleItems` | tak | 6s |
| SpawnItem_Blizzard | **50 000** | `BuriedTresureSingleItems_Blizzard` | tak | 6s |
| SpawnItem_Blizzard_Key | **50 000** | `BuriedTresureSingleItems_BlizzardKey` | tak | 6s |
| *_Frozen (wszystkie) | jak bazowy | jak bazowy | — | **2s** |

Blizzardowe mają 5× wartość (50k vs 10k). Frozen kopie się 3× szybciej (2s vs 6s).

Źródło: `BP_BuriedDetectableItem_*` (CUE4Parse).

### Kontenery — tagi DynamicLootType

| Wariant | Tag lootu |
|---------|-----------|
| Suitcase | `Loot.Activity.BuriedTreasure` |
| AmmoBox | `Loot.Container.AmmoBox` |
| MedicalBag | `Loot.Container.MedicalBag` |
| WeaponCase | `Loot.Container.WeaponCase` |
| Frozen Suitcase | `Loot.Container.Frozen.Suitcase` |
| Frozen AmmoBox | `Loot.Container.Frozen.AmmoBox` |
| Frozen MedicalBag | `Loot.Container.Frozen.MedicalBag` |
| Frozen WeaponCase | `Loot.Container.Frozen.WeaponCase` |

## Burza elektromagnetyczna (Electromagnetic Storm)

| Parametr | Wartość |
|----------|---------|
| **LightingHitChancePlayer** | **80%** |
| LightningCooldownWhenTargetAI | 45s |
| LightningStrikeAnticipationDelay | 2.1s (czas ostrzeżenia) |
| MaxAmountOfStrikes | 8 jednocześnie |
| MaxDynamicLocalizedStorms | 6 |
| MaxAnglePlayerPrediction | 30° |
| FossilizedLightningSpawnInterval | 45s |

Piorun trafia gracza z 80% szansą. Po trafieniu AI cooldown 45s.
Fossilized Lightning spawnuje się co 45 sekund.

Źródło: `DA_ElectroMagneticStorm_Default` (CUE4Parse).

## Cold Snap

| Parametr | Wartość |
|----------|---------|
| WarmupDuration | 30s |
| SnowMeltDuration | 30s |
| CoveredInSnowDuration | 45s |

Gracz dostaje komponent `ColdSnapCharacterComponent` (AS).

Źródło: `DA_ColdSnap_Default` (CUE4Parse).

## Konfiguracje sesji (Round Configs)

### Czasy

| Tryb | Max czas sesji | Grace Period | Zamknięcie extraction |
|------|---------------|-------------|----------------------|
| Default | — | 150s | — |
| Night Raid | — | 150s | 1200s (20 min) |
| Extractor | — | — | 1200s (20 min) |
| Electromagnetic Storm | — | — | 1200s (20 min) |
| Frigate | **2195s (36.6 min)** | 150s | — |
| Hidden Bunker | **2495s (41.6 min)** | — | 1500s (25 min) |
| Locked Gate | **2495s (41.6 min)** | — | 1680s (28 min) |
| Onboarding / Practice | 5100s (85 min) | — | — |
| Cache Them All | — | 150s | — |
| Buried Treasure | — | — | — |
| Cold Snap | — | — | — |
| Harvest Season | — | 150s | — |
| Harvester | — | 150s | — |
| Huskus Pocus | — | 150s | — |
| Landing Probes | — | 150s | — |
| Redirection | — | 150s | — |

### Mnożniki AI

| Tryb | MaxAISpawnBudgetMultiplier |
|------|---------------------------|
| Extractor | **1.15** (15% więcej ARC) |
| reszta | 1.0 (default) |

### Specjalne mechaniki per tryb

| Tryb | Mechanika |
|------|-----------|
| Cold Snap | gracz dostaje `ColdSnapCharacterComponent` |
| Wind Storm | gracz dostaje `TurbulenceCharacterComponent` |
| Frigate | filtrowane spawny graczy |

### Tryby z zamykaniem extraction pointów

Extractor, Night Raid i Electromagnetic Storm zamykają punkty po 20 min.
Hidden Bunker po 25 min, Locked Gate po 28 min.

Night Raid i Electromagnetic Storm: stopniowe zamykanie (`GradualShutdown`),
z dokładną liczbą aktywnych punktów. Extractor: stopniowe otwieranie (`GradualStartup`, 4 na start).

Źródło: `DA_RoundConfiguration_*` (CUE4Parse).

## Pogoda — oświetlenie per tryb i mapa

Round configs z sufixem `LightingScenarios` definiują losowe pogody:

- **Buried City**: Cache Them All → Sandstorm (1.2) / BuriedCity (1.0); Extractor → niestandardowe
- **Frozen Trail**: Night Raid → Night.FrozenTrail; ColdSnap → niestandardowe
- **Mountain Compound**: Night Raid → NightStellaMontis
- **Dam**: ProbeHeist → Rainstorm
- **Spaceport**: ProbeHeist → OrangeSunset

Wagi > 1.0 oznaczają większą szansę (np. Sandstorm 1.2 vs standard 1.0 w Cache Them All).

Źródło: `DA_RoundConfigurationLightingScenarios*` (CUE4Parse).

## Tabele lootu (Value-Based Loot System)

System lootu opiera się na **budżecie wartości** (`SpawnValue`): tabela ma listę wpisów (item queries),
a gra losuje przedmioty z wyników tych queries. Wpisy nie mają wag w plikach klienta.

> **Niepotwierdzone (domysły, nie dane z plików):**
> - losowanie jest równe w obrębie tabeli — w plikach nie ma wag, ale to nie dowodzi równych szans
>   (wagi może trzymać serwer);
> - gra losuje aż do wyczerpania budżetu, a ilość zależy od stosunku wartości przedmiotu do budżetu —
>   samego algorytmu losowania nie znaleźliśmy.

### Zakopane skarby — SpawnItem

**BuriedTresureSingleItems** (SpawnValue = 10 000, 4 wpisy):
1. Dowolny Trinket (biżuteria/pamiątka) — stack 1
2. **Broń Common** — stack 1, **trwałość 20–60%**, cap 60–65%
3. Dowolny materiał (bez kluczy, natury, Frozen Trail) — stack 1
4. **Czerwona biżuteria koralowa** (exact: `DA_Item_Salvage_RedCoralJewelry_01`) — stack 1

**BuriedTresureSingleItems_Blizzard** (SpawnValue = 50 000, 2 wpisy):
1. High-tier Trinket **LUB Broń Epic/Rare** — stack 1
2. **Czerwona biżuteria koralowa** — stack 1

**BuriedTresureSingleItems_BlizzardKey** (SpawnValue = 50 000, 1 wpis):
1. **Czerwona biżuteria koralowa** — stack 1

Blizzardowe skarby dają dużo lepszy loot: bronie Epic/Rare zamiast Common i 5× budżet wartości.

### ARC (wraki)

**ARC** (1 wpis):
1. Dowolne przedmioty z kategorii `ARC`, z wyłączeniem: wrogów, receptur, fregaty, cesarza

### Kategorie tabel kontenerowych

74 tabele lootowe pogrupowane po kategoriach:

| Kategoria | Tabele | Typowe wpisy |
|-----------|--------|-------------|
| Commercial | CommercialAll (4), Rare/Uncommon (1 each) | Uncommon 1–3, Rare 1, Trinket 1, Recyclables 1 |
| Electrical | ElectricalAll (4), Basic/Rare/Uncommon (1 each) | Uncommon 2–5, Rare 1, Trinket 1, Recyclables 1 |
| Industrial | IndustrialAll (3), Rare/Uncommon (1 each) | Uncommon 1–3, Rare 1, Recyclables 1 |
| Mechanical | MechanicalAll (4), Basic/Rare/Uncommon (1 each) | Uncommon 1–3, Rare 1, Trinket 1, Recyclables 1 |
| Exodus | ExodusMixed (4), Epic/Uncommon (1 each) | Uncommon 1–3, Rare 1, Epic 1, Recyclables 1 |
| Medical | MedicalMixed (2), Recyclables (1) | Healing consumable 1–2, Epic/Rare material 1–2 |
| Civilian | CivilianMixedAll (4), Materials (3) | Mixed Residential/Civilian materials |
| Nature | FrozenTrail (3 exact items) | Specyficzne rośliny |
| ARC | ARC (1) | Kategoria ARC (bez fregaty/cesarza) |
| Buried Treasure | 3 tabele (patrz wyżej) | Broń, trinkety, materiały |

**Frozen Trail** ma warianty `_FrozenTrail` wielu tabel (z innymi filtrami map).

### Kontenery dynamiczne — co wiemy

Każdy kontener dynamiczny ma w BP tag `DynamicLootType` i opcjonalnie `StaticLootSpawnTargetStacks`
(ile slotów na przedmioty, z wagami):

| Kontener | DynamicLootType | Sloty (Target × Weight) |
|----------|----------------|------------------------|
| AmmoBox | `Loot.Container.AmmoBox` | *(brak, default)* |
| AmmoBox High | `Loot.Container.AmmoBoxHigh` | *(brak)* |
| MedicalBag | `Loot.Container.MedicalBag` | *(brak)* |
| **WeaponCase** | `Loot.Container.WeaponCase` | **1×3.0, 2×2.0** (60/40%) |
| WeaponCase High | `Loot.Container.WeaponCaseHigh` | 1×3.0, 2×2.0 |
| **Backpack** | `Loot.Container.RaiderBackpack` | **4×2.0, 5×3.0** (40/60%) |
| WeaponsRack | `Loot.Container.WeaponsRack` | 1×2.0, 2×3.0 (40/60%) |
| GrenadeContainer | `Loot.Container.GrenadeContainer` | *(brak)* |
| FruitBasket | `Loot.Container.FruitBasket` | *(brak)* |
| FruitBasket Winter | `Loot.Container.FruitBasket.WinterEvent` | *(brak)* |
| Blizzard Emergency | `Loot.Container.BlizzardEmergencyBox` | *(brak)* |
| Frigate Hatches | `Loot.Activity.Frigate.Hatches` | *(brak)* |
| Collector Hatch | `Loot.Activity.Collector.Hatch` | *(brak)* |
| Collector Payload | `Loot.Activity.Collector.Payload` | *(brak)* |

Weapon Case: 60% szans na 1 item, 40% na 2. Backpack: 40% na 4, 60% na 5 itemów.

### Kontenery → Tabele (łańcuch danych)

Socket na mapie → `DA_LootContainer_*` (tag socketu → klasa BP) → `ItemContainerComponent.DynamicLootType`
→ `UDynamicLootSpawnManager.TagToLootTableDataAssetMap` → `UDynamicLootTableDataAsset` → `Entries[]`.

187 typów kontenerów (DA_LootContainer), z których 74 statycznych tabel lootowych (StaticValueLootTable).

### Dynamiczne tabele lootu — dlaczego brakuje danych

Tabele decydujące **co** może wypaść w plecaku, skrzyni z bronią, ammo boxie, torbie medycznej
i fregatach (`DynamicLootTableDataAsset`) **nie istnieją w plikach klienta**.

Konfiguracja gry rejestruje katalog skanowania:
```
PrimaryAssetTypesToScan: DynamicLootTableDataAsset
Directories: /Game/Pioneer/Items/LootTables/DynamicLootTables
```
ale ten katalog jest **pusty** we wszystkich 35 pakach (IoStore + .pak). Klasa AS
`UDynamicLootTableDataAsset` (extends `UOptionalPrimaryDataAsset`) definiuje strukturę:
- `Key` — tag (np. `Loot.Container.AmmoBox`)
- `Entries[]` z polami: Item, ItemQuery, QualityLevel, StackSize, DurabilityConfig, Chance, Quantity
- `FDynamicLootConfigEntry` z `MatchQuery` (tag expression) i `bStopIfMatches`

Ale instancje (pliki `.uasset` z danymi) nie są w buildzie klienta.
Dodatkowo: `ClassesExcludedOnDedicatedClient=DynamicLootTableDataAsset`.

**Wniosek**: tabele dynamicznego lootu są trzymane po stronie serwera.
Serwer (`RequestLootSpawn_Server`) wybiera przedmioty i wysyła wynik klientowi.
Klient wie **co** wypadło, ale nie zna tabel, z których losowano.

Jedyne sposoby na te dane:
1. Zbieranie statystyk z gry (obserwacja drop rate'ów)
2. Dump pamięci klienta w trakcie aktywnej rundy (serwer może przesyłać tabele do klienta)
3. Dump pamięci serwera (nierealistyczne)

Źródło: `DefaultGame.ini`, analiza klas AS w `PrecompiledScript.Cache`, brak plików w pakach.

### Modyfikatory sesji (Session Modifiers)

Każda runda ma modyfikatory wpływające na loot i walkę:

| Modyfikator | Opis |
|-------------|------|
| LootValue_050 | **−50% wartości lootu** (jest we WSZYSTKICH rundach!) |
| LootDropAmount | +1000% ilości (dev/test) |
| LootDropAmount_Box_Less | −25% lootu w skrzyniach |
| LootDropAmount_Enemy_More / _Less | Więcej/mniej z wrogów |
| DamageDealt_Enemies_Less | Wrogowie zadają −60% DMG |
| DamageDealt_Enemies_More | Wrogowie zadają +100% DMG |
| DamageTaken_Enemies | Wrogowie przyjmują −50% DMG |
| DamageTaken_Player | Gracze przyjmują +50% DMG |
| Health_Player | +50% HP graczy |
| HealthRegen_Player | Regen HP |
| BleedOutRate / _Less / _More | Szybkość wykrwawiania DBNO |

**Uwaga**: `LootValue_050` (mult=0.5) jest jako pierwszy modyfikator w prawie każdej konfiguracji rundy.

> **Niepotwierdzone (domysł):** że bazowe wartości przedmiotów są podwójne, a 50% redukcja to "normalna" gra.
> Z plików wynika tylko, że modyfikator jest na liście, nie jak serwer go stosuje.

Źródło: `StaticValueLootTable_*`, `DA_SessionMod_*`, `DA_RoundConfiguration_*` (CUE4Parse).
