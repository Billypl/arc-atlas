# Dane z plików gry ARC Raiders

Czyta paczki gry z dysku przez CUE4Parse. Gra nie musi działać, więc anti-cheat nie ma tu nic do roboty.

1. Wrzuć do `keys/` klucz (`aes.txt`) i mapowania (`ArcRaiders.usmap`) z
   https://github.com/ARC-Data-Raiders/DataRaiders/tree/main/Unpacking. Po każdej łatce weź nowe
   i wpisz wersję do `keys/VERSION`.
2. Eksport programem [`../exporter`](../exporter/Program.cs) (potrzebny .NET 10; domyślnie czyta kopię buildu 26619995, ścieżki zmieniają `ARC_PAKS` i `ARC_KEYS`):
   `~/.dotnet/dotnet run --project ../exporter -- json 'Items/(Firearms|Launchers|WeaponMod|Melee)/(?!.*/(T_|SK_|SM_|MI_|M_|CntrlRig|WABP|ABP|A_|AS_|AM_|BS_|NS_|Skins/))[^.]*\.uasset$'`
3. `python3 extract.py` zapisze `../../data/gamedata.json`.
4. `python3 ../wiki/fetch_data.py` dołoży te dane do `data.json`.

Inne polecenia eksportera (`dotnet run --project ../exporter -- …`): `list <regex>` wypisuje ścieżki,
`raw <regex>` zapisuje pliki ini/json/csv bez zmian, a `locres <regex>` wyciąga tłumaczenia z `.locres` do JSON.
`skel <regex>` zapisuje geometrię modeli ze szkieletem, a `python3 enemies.py` robi z niej i z danych
balansu `../../data/enemies.json` i `../../assets/models/` (przeciwnicy ARC, EXTRACTING.md §7).
`python3 places.py` robi `../../data/places.json` (fregata, cesarz, kombajn, wraki; EXTRACTING.md §8),
a `python3 place_models.py` ich modele 3D (§9).

**Pełna instrukcja krok po kroku (z lokalizacjami): [EXTRACTING.md](EXTRACTING.md).**

## Skąd biorą się liczby

- **Bytecode blueprintów** (`provider.ReadScriptData = true`, dekompilacja w `kismet.py`) to źródło prawdy dla:
  - zestawów jakości (`BP_WeaponQualitySet_*` → `ModifyAttributes`): która tablica idzie do której statystyki i jaką
    operacją (`Add` / `AddMult` / `Multiply`). Zestaw nieużyty przez funkcję (Vulcano „Clip Size”) nic nie zmienia;
  - modów i amplifikacji (`ModifyWeaponAttributes`). `BakedModifiersDelta` to zapisany wynik tej funkcji, ale przy
    części amplifikacji nieaktualny (Bettina Bigger Mag: brak +15 magazynku).
- **Opis w grze** amplifikacji: `DA_Upgrade_*` → `ItemEffectData` (to samo kopiuje wiki).
- **Kombinacje amplifikacji** (`Ascended/Permutations/BP_Item_*`): mnożnik pancerza ARC, rozmiar serii, śrut, tryb
  przeładowania – efekty, których nie ma w `ModifyWeaponAttributes`.
- `PioneerGame/Script/PrecompiledScript.Cache` (AngelScript) jest zaszyfrowany osobnym kluczem: logika z klas
  AngelScript (np. wytrzymałość Bantama i Stiletto, bonus wytrzymałości poziomu V) nie jest dostępna.
