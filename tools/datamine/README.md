# Dane z plików gry ARC Raiders

Czyta paczki gry z dysku przez CUE4Parse. Gra nie musi działać, więc anti-cheat nie ma tu nic do roboty.

1. Wrzuć do `keys/` klucz (`aes.txt`) i mapowania (`ArcRaiders.usmap`) z
   https://github.com/ARC-Data-Raiders/DataRaiders/tree/main/Unpacking. Po każdej łatce weź nowe
   i wpisz wersję do `keys/VERSION`.
2. Eksport (potrzebny .NET 10; ścieżkę do paczek zmienia `ARC_PAKS`):
   `~/.dotnet/dotnet run -- json 'Items/(Firearms|Launchers|WeaponMod|Melee)/(?!.*/(T_|SK_|SM_|MI_|M_|CntrlRig|WABP|ABP|A_|AS_|AM_|BS_|NS_|Skins/))[^.]*\.uasset$'`
3. `python3 extract.py` zapisze `../../gamedata.json`.
4. `python3 ../../fetch_data.py` dołoży te dane do `data.json`.

Inne tryby: `dotnet run -- list <regex>` wypisuje ścieżki, a `dotnet run -- raw <regex>` zapisuje pliki ini, json i podobne bez zmian.
