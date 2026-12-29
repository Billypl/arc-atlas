/*
 * Readable names for things the game never names on screen.
 *
 * Environment containers (drawers, bins, car trunks …) have no display name in the game files: the interaction prompt
 * only says what you do, and the loot tag shows the category ("Commercial", "Medical"). Their data assets carry just the
 * gameplay tag (Socket.LootContainer.<Category>.<Object>.<Part>) and asset names, so these names are ours, written from
 * the object (part names like "Lid_01" or "DrawerA" dropped). Several parts of one object (a kitchen counter with five
 * lids) share a name and merge into one sidebar row. The Polish names are ours too, for the same reason.
 */
import type { Name } from "./types";

/** The first pattern that matches gives the name. */
type NameRule = [pattern: RegExp, en: string, pl: string];

/** Patterns for the tag after "Socket.LootContainer.<Category>.". */
export const SOCKET_NAMES: NameRule[] = [
  // ARC
  [/^Parasitic/, "ARC Parasite Panel", "Panel pasożyta ARC"],
  [/^Wreck/, "ARC Wreck", "Wrak ARC"],
  // Commercial
  [/^CashRegister/, "Cash Register", "Kasa"],
  [/^Centerbench/, "Counter Drawers", "Szuflady lady"],
  [/^CupboardCafe/, "Café Cupboard", "Szafka kawiarniana"],
  [/^Dumpster/, "Dumpster", "Kontener na śmieci"],
  [/^Freezer/, "Freezer", "Zamrażarka"],
  [/^Fridge/, "Fridge", "Lodówka"],
  [/^Gvt\.Trashbin|^TrashBin|^Trashbin|^TrashCan/i, "Trash Bin", "Kosz na śmieci"],
  [/^GvtDesk/, "Office Desk", "Biurko urzędowe"],
  [/^Shelf/, "Shelf Drawer", "Szuflada regału"],
  [/^StackingBox/, "Stacking Box", "Skrzynka magazynowa"],
  [/^Wrh\.FilingCabinet/, "Filing Cabinet", "Szafa na akta"],
  // Electrical
  [/^Android/, "Android", "Android"],
  [/^AntennaSet/, "Antenna Box", "Skrzynka antenowa"],
  [/^ButtonPanel/, "Button Panel", "Panel z przyciskami"],
  [/^CabinetDoor/, "Electrical Cabinet", "Szafa elektryczna"],
  [/^Cmr\.WallAdd/, "Wall Junction Box", "Puszka ścienna"],
  [/^CoffeeMachine/, "Coffee Machine", "Ekspres do kawy"],
  [/^DisplayTimeBoard/, "Departure Board", "Tablica odjazdów"],
  [/^FloodLight/, "Floodlight Tower", "Maszt oświetleniowy"],
  [/^Fusebox/, "Fuse Box", "Skrzynka z bezpiecznikami"],
  [/^GeneratorM|^PowerGenerator/, "Generator", "Generator"],
  [/^HighwayAntenna/, "Highway Antenna", "Antena przy autostradzie"],
  [/^LargeTicketBooth/, "Ticket Booth", "Kasa biletowa"],
  [/^PhoneBooth/, "Phone Booth", "Budka telefoniczna"],
  [/^RoadBarrier/, "Road Barrier", "Szlaban drogowy"],
  [/^Signals/, "Signal Box", "Skrzynka sygnalizacyjna"],
  [/^SolarPanel/, "Solar Panel", "Panel słoneczny"],
  [/^SosBooth/, "SOS Booth", "Budka SOS"],
  [/^SupportStructure/, "Support Pylon", "Słup nośny"],
  [/^Transformer/, "Transformer", "Transformator"],
  [/^VendingMachine/, "Vending Machine", "Automat z przekąskami"],
  [/^VentMachine|^vent/i, "Ventilation Unit", "Wentylator"],
  // Exodus
  [/^Rocketparts/, "Rocket Parts", "Części rakiety"],
  // Generic
  [/^CrateCart/, "Crate Cart", "Wózek ze skrzyniami"],
  [/^TimeStamp/, "Time Clock", "Zegar do odbijania kart"],
  // Industrial
  [/^Crate\.TopLid/, "Crate", "Skrzynia"],
  [/^Lockers/, "Lockers", "Szafki"],
  [/^RsrMachine/, "Machine Cabinet", "Szafa maszyny"],
  [/^Wrh\.ShippingCon/, "Shipping Container", "Kontener transportowy"],
  [/^Wrh\.ToolTrolley/, "Tool Trolley", "Wózek narzędziowy"],
  // Mechanical
  [/^AirCompressor/, "Air Compressor", "Sprężarka"],
  [/^Bus/, "Bus", "Autobus"],
  [/^Car0/, "Car", "Samochód"],
  [/^CompressorTrailer/, "Compressor Trailer", "Przyczepa ze sprężarką"],
  [/^FuelSilo/, "Fuel Silo", "Silos na paliwo"],
  [/^PressureMonitor/, "Pressure Monitor", "Miernik ciśnienia"],
  [/^Rover/, "Rover", "Łazik"],
  [/^StreetSweeper/, "Street Sweeper", "Zamiatarka"],
  [/^UtilityTruck/, "Utility Truck", "Ciężarówka techniczna"],
  // Medical
  [/^Console_/, "Medical Console", "Konsola medyczna"],
  [/^Rsr\.Cabinet|^RsrCabinet/, "Medical Cabinet", "Szafka medyczna"],
  [/^RsrCartShelf/, "Medical Cart", "Wózek medyczny"],
  [/^Workbench/, "Workbench", "Stół roboczy"],
  // Nature
  [/^BirdNest/, "Bird Nest", "Ptasie gniazdo"],
  [/^FruitBasket/, "Fruit Basket", "Kosz z owocami"],
  [/^GreatMullein/, "Great Mullein", "Dziewanna drobnokwiatowa"],
  [/^Seedbox/, "Seed Box", "Skrzynka z nasionami"],
  [/^Seedvault/, "Seed Vault Console", "Konsola banku nasion"],
  [/^WaterTank/, "Water Tank", "Zbiornik na wodę"],
  // Old world
  [/^MuseumCrate/, "Museum Crate", "Skrzynia muzealna"],
  // Residential
  [/^AlpineWardrobe/, "Alpine Wardrobe", "Szafa alpejska"],
  [/^Closet/, "Closet", "Szafa"],
  [/^ConsoleChest/, "Chest of Drawers", "Komoda"],
  [/^CupboardKitchen/, "Kitchen Cupboard", "Szafka kuchenna"],
  [/^Drawer\.Drawer/, "Drawer Unit", "Szafka z szufladami"],
  [/^DrawerMedical/, "Medicine Cabinet", "Apteczka ścienna"],
  [/^KitchenBench/, "Kitchen Counter", "Blat kuchenny"],
  [/^Refrigerator/, "Fridge", "Lodówka"],
  [/^Suitcase/, "Suitcase", "Walizka"],
  [/^TVUnit/, "TV Stand", "Szafka pod telewizor"],
  [/^VenetianDrawer/, "Dresser", "Komoda wenecka"],
  [/^Wrh\.Desk/, "Desk", "Biurko"],
  // Security
  [/^Crate01/, "Security Crate", "Skrzynia ochrony"],
  [/^Locker01/, "Security Locker", "Szafka ochrony"],
  [/^LockerMedical/, "Medical Locker", "Szafka z lekami"],
  [/^SecurityCamera/, "Security Camera", "Kamera ochrony"],
  [/^TruckScanner/, "Truck Scanner", "Skaner ciężarówek"],
  // Tech
  [/^AnalogDisplay/, "Analog Display", "Wyświetlacz analogowy"],
  [/^Computer/, "Computer", "Komputer"],
  [/^Coms\.Console/, "Comms Console", "Konsola łączności"],
  [/^DataStorage/, "Data Storage Unit", "Szafa z danymi"],
  [/^DeskMonitor/, "Desk Monitor", "Monitor"],
  [/^FaxMachine/, "Fax Machine", "Faks"],
  [/^InformationTerminal/, "Information Terminal", "Terminal informacyjny"],
  [/^Server/, "Server Rack", "Szafa serwerowa"],
  [/^SwitchGearPanel/, "Switchgear Panel", "Rozdzielnica"],
  [/^TapeDrive/, "Tape Drive", "Napęd taśmowy"],
];

/** Patterns for the class of placed and spawned objects that have no ping title in the game files. */
export const CLASS_NAMES: NameRule[] = [
  [/^BP_ARCBeacon/, "ARC Beacon", "Nadajnik ARC"],
  [/^BP_BuriedDetectableItem_AmmoBox/, "Buried Ammo Box", "Zakopana skrzynia z amunicją"],
  [/^BP_BuriedDetectableItem_MedicalBag/, "Buried Medical Bag", "Zakopana apteczka"],
  [/^BP_BuriedDetectableItem_Suitcase/, "Buried Suitcase", "Zakopana walizka"],
  [/^BP_BuriedDetectableItem_WeaponCase/, "Buried Weapon Case", "Zakopany futerał na broń"],
  [/^BP_BuriedDetectableItem_SpawnItem_.*Key$/, "Buried Key", "Zakopany klucz"],
  [/^BP_BuriedDetectableItem_SpawnItem/, "Buried Item", "Zakopany przedmiot"],
  [/^BP_CarrierLootHatch/, "Carrier Loot Hatch", "Luk z łupem lotniskowca"],
  [/^BP_FakeCloset/, "Fake Closet", "Fałszywa szafa"],
  [/^BP_HarvesterLocker/, "Harvester Locker", "Szafka kombajnu"],
  [/^BP_HuskPile/, "Husk Pile", "Sterta wraków"],
  [/^BP_LaunchTowerLootActivity/, "Launch Tower Loot", "Łupy z wieży startowej"],
  [/^BP_SocketContainer_Rsr_WeaponsRack/, "Weapons Rack", "Stojak na broń"],
  [/^BP_StackingBox/, "Stacking Box", "Skrzynka magazynowa"],
  [/^BP_WalkerPanel/, "Walker Panel", "Panel kroczącej maszyny"],
  [/^BP_WalkerPayload_Unstable/, "Unstable Walker Payload", "Niestabilny ładunek kroczącej maszyny"],
];

/**
 * Map conditions: internal round name → the names the game shows (ST_MapCondition). Standard is a round with no condition.
 * Blizzard and Turbulence are not in the string table, so those names are ours; any other keeps its internal name, split
 * into words.
 */
const CONDITION_NAMES: Record<string, Name> = {
  Standard: { en: "Normal round", pl: "Zwykła runda" },
  Blizzard: { en: "Blizzard", pl: "Zamieć" },
  BirdCity: { en: "Bird City", pl: "Miasto ptaków" },
  CacheThemAll: { en: "Uncovered Caches", pl: "Odsłonięte skrytki" },
  Coldsnap: { en: "Cold Snap", pl: "Nagłe ochłodzenie" },
  ElectromagneticStorm: { en: "Electromagnetic Storm", pl: "Burza elektromagnetyczna" },
  Extractor: { en: "Close Scrutiny", pl: "Dokładne przeszukanie" },
  Frigate: { en: "ARC Frigate", pl: "Fregata ARC" },
  HarvestSeason: { en: "Lush Blooms", pl: "Pora żniw" },
  Harvester: { en: "Harvester", pl: "Kombajn" },
  HiddenBunker: { en: "Hidden Bunker", pl: "Ukryty bunkier" },
  HuskusPocus: { en: "Husk Graveyard", pl: "Cmentarzysko wraków" },
  LockedGate: { en: "Locked Gate", pl: "Zamknięta brama" },
  NightRaid: { en: "Night Raid", pl: "Nocny rajd" },
  ProbeHeist: { en: "Prospecting Probes", pl: "Sondy badawcze" },
  Queens: { en: "The Queens", pl: "Królowe" },
  Redirection: { en: "Redirection", pl: "Przekierowanie" },
  RepairExtractions: { en: "Some Assembly Required", pl: "Wymagany jest montaż" },
  Spearmint: { en: "Matriarch", pl: "Matriarchini" },
  TowerDefence: { en: "Launch Tower Loot", pl: "Łupy z wieży startowej" },
  ToxicSwamp: { en: "Toxic Swamp", pl: "Toksyczne bagno" },
  Turbulence: { en: "Turbulence", pl: "Turbulencje" },
};

export const conditionName = (round: string): Name =>
  CONDITION_NAMES[round] ?? { en: round.replace(/([a-z])([A-Z])/g, "$1 $2") };

/** The name for a tag or a class; undefined: no rule knows it. */
export function nameFor(rules: NameRule[], text: string): Name | undefined {
  const rule = rules.find(([pattern]) => pattern.test(text));
  return rule && { en: rule[1], pl: rule[2] };
}
