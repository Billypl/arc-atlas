"""Names and pictures of containers, and the loot tables their families most likely use."""

# DynamicLootType tag suffix -> name shown on the page
CONTAINER_NAMES = {
    "AmmoBox": {"en": "Ammo Box", "pl": "Skrzynia z amunicją"},
    "AmmoBoxHigh": {"en": "Ammo Box (High Tier)", "pl": "Skrzynia z amunicją (wysokiej klasy)"},
    "WeaponCase": {"en": "Weapon Case", "pl": "Skrzynia z bronią"},
    "WeaponCaseHigh": {"en": "Weapon Case (High Tier)", "pl": "Skrzynia z bronią (wysokiej klasy)"},
    "WeaponsRack": {"en": "Weapons Rack", "pl": "Stojak na broń"},
    "GrenadeContainer": {"en": "Grenade Container", "pl": "Pojemnik na granaty"},
    "MedicalBag": {"en": "Medical Bag", "pl": "Torba medyczna"},
    "FruitBasket": {"en": "Fruit Basket", "pl": "Kosz z owocami"},
    "FruitBasket.WinterEvent": {"en": "Fruit Basket (Winter Event)", "pl": "Kosz z owocami (zimowe wydarzenie)"},
    "RaiderBackpack": {"en": "Raider Backpack", "pl": "Plecak bandyty"},
    "BlizzardEmergencyBox": {"en": "Blizzard Emergency Box", "pl": "Skrzynia ratunkowa (blizzard)"},
    "Collector.Hatch": {"en": "Collector Hatch", "pl": "Właz kolektora"},
    "Collector.Payload": {"en": "Collector Payload", "pl": "Ładunek kolektora"},
    "Frigate.Hatches": {"en": "Frigate Hatches", "pl": "Włazy fregaty"},
}

# containers of activities, added when the export has no blueprint for them: id -> name
ACTIVITY_CONTAINERS = {
    "Frigate.Hatches": {"en": "Frigate Hatches", "pl": "Luki fregate"},
    "Collector.Hatch": {"en": "Collector Hatch", "pl": "Luk kolektora"},
    "Collector.Payload": {"en": "Collector Payload", "pl": "Ładunek kolektora"},
}

# Frigate.Hatches has no picture
CONTAINER_THUMBS = {
    "AmmoBox": "BP_SocketContainer_Raider_AmmoBox_01_Lid_A_Dynamic.webp",
    "AmmoBoxHigh": "BP_SocketContainer_Raider_AmmoBox_01_Lid_A_DynamicHighTier.webp",
    "WeaponCase": "BP_SocketContainer_Raider_WeaponCase_01_Lid_A_01_Dynamic.webp",
    "WeaponCaseHigh": "BP_SocketContainer_Raider_WeaponCase_01_Lid_A_01_DynamicHigh.webp",
    "WeaponsRack": "BP_SocketContainer_Rsr_WeaponsRack_01_Dynamic.webp",
    "GrenadeContainer": "BP_SocketContainer_Raider_GrenadeContainer_01_Lid_A_Dynamic.webp",
    "MedicalBag": "BP_SocketContainer_Raider_MedicalBag_01_Lid_A__Dynamic.webp",
    "FruitBasket": "BP_SocketContainer_Raider_FruitBasket_01_Dynamic.webp",
    "FruitBasket.WinterEvent": "BP_SocketContainer_Raider_FruitBasket_01_Dynamic_WinterEvent.webp",
    "RaiderBackpack": "BP_SocketContainer_Raider_Backpack_Dynamic.webp",
    "BlizzardEmergencyBox": "BP_StackingBox_Dynamic_Blizzard.webp",
    "Collector.Hatch": "BP_WalkerPanel_Dynamic_01.webp",
    "Collector.Payload": "BP_WalkerPayload_Dynamic_01.webp",
}

# A guess from the names: Socket.LootContainer.X ↔ StaticValueLootTable_XAll / StaticValueLootTable_X*
FAMILY_TABLES = {
    "ARC": ["StaticValueLootTable_ARC"],
    "Commercial": ["StaticValueLootTable_CommercialAll", "StaticValueLootTable_TrinketsCommercial",
                   "StaticValueLootTable_RecyclablesCommercial"],
    "Electrical": ["StaticValueLootTable_ElectricalAll", "StaticValueLootTable_ElectricalTechMixedMaterialsAll"],
    "Exodus": ["StaticValueLootTable_ExodusMixed", "StaticValueLootTable_EpicMaterialsExodus"],
    "Generic": ["StaticValueLootTable_GlobalCommonMaterials"],
    "Industrial": ["StaticValueLootTable_IndustrialAll", "StaticValueLootTable_MechanicalIndustrialMixedAll"],
    "Mechanical": ["StaticValueLootTable_MechanicalAll", "StaticValueLootTable_MechanicalIndustrialMixedAll"],
    "Medical": ["StaticValueLootTable_MedicalMixed", "StaticValueLootTable_RecyclablesMedical"],
    "Military": ["StaticValueLootTable_SecurityAll"],
    "Nature": ["StaticValueLootTable_Nature"],
    "OldWorld": ["StaticValueLootTable_OldWorldAll", "StaticValueLootTable_TrinketsOldWorld"],
    "Raider": ["StaticValueLootTable_MechanicalAll"],
    "Residential": ["StaticValueLootTable_ResidentialAll", "StaticValueLootTable_TrinketsResidential",
                    "StaticValueLootTable_RecyclablesResidential"],
    "Security": ["StaticValueLootTable_SecurityAll", "StaticValueLootTable_RecyclablesSecurity"],
    "Tech": ["StaticValueLootTable_ElectricalTechMixedMaterialsAll", "StaticValueLootTable_RecyclablesTechnological"],
}

# family -> words in the file name of a picture that shows it well, best first
FAMILY_PICTURES = {
    "ARC": ["ArcPayload", "WasabiPanel"],
    "Commercial": ["Cmr_CashRegister", "Cmr_CoffeeMachine", "Cmr_Shelf"],
    "Electrical": ["Gvt_Machine", "AntennaSet", "AnalogDisplay"],
    "Exodus": ["Rocketparts"],
    "Generic": ["TimeStamp", "CrateCart", "StackingBox"],
    "Industrial": ["Rsr_Machine", "Crate_M", "Rsr_Lockers"],
    "Mechanical": ["AirCompressor", "Car_01", "Car_02", "Car_03"],
    "Medical": ["LockerMedical", "Rsr_Cabinet", "MedicalLocker"],
    "Military": ["Rsr_WeaponsRack"],
    "Nature": ["BirdNest", "SalvageContainer_Moss"],
    "OldWorld": ["CUL_MuseumCrate", "StudyDesk"],
    "Residential": ["Res_Suitcase", "ConsoleChestDrawer", "AlpineWardrobe"],
    "Security": ["Sct_SecurityCamera", "TruckScanner"],
    "Tech": ["Coms_Console", "Gvt_Computer", "Gvt_Server"],
}
