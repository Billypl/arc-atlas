/*
 * Readable names for things the game never names on screen.
 *
 * Environment containers (drawers, bins, car trunks …) have no display name in the game files: the interaction prompt
 * only says what you do, and the loot tag shows the category ("Commercial", "Medical"). Their data assets carry just the
 * gameplay tag (Socket.LootContainer.<Category>.<Object>.<Part>) and asset names, so these names are ours, written from
 * the object (part names like "Lid_01" or "DrawerA" dropped). Several parts of one object (a kitchen counter with five
 * lids) share a name and merge into one sidebar row.
 */

/** The first pattern that matches gives the name. */
type NameRule = [pattern: RegExp, name: string];

/** Patterns for the tag after "Socket.LootContainer.<Category>.". */
export const SOCKET_NAMES: NameRule[] = [
  // ARC
  [/^Parasitic/, "ARC Parasite Panel"],
  [/^Wreck/, "ARC Wreck"],
  // Commercial
  [/^CashRegister/, "Cash Register"],
  [/^Centerbench/, "Counter Drawers"],
  [/^CupboardCafe/, "Café Cupboard"],
  [/^Dumpster/, "Dumpster"],
  [/^Freezer/, "Freezer"],
  [/^Fridge/, "Fridge"],
  [/^Gvt\.Trashbin|^TrashBin|^Trashbin|^TrashCan/i, "Trash Bin"],
  [/^GvtDesk/, "Office Desk"],
  [/^Shelf/, "Shelf Drawer"],
  [/^StackingBox/, "Stacking Box"],
  [/^Wrh\.FilingCabinet/, "Filing Cabinet"],
  // Electrical
  [/^Android/, "Android"],
  [/^AntennaSet/, "Antenna Box"],
  [/^ButtonPanel/, "Button Panel"],
  [/^CabinetDoor/, "Electrical Cabinet"],
  [/^Cmr\.WallAdd/, "Wall Junction Box"],
  [/^CoffeeMachine/, "Coffee Machine"],
  [/^DisplayTimeBoard/, "Departure Board"],
  [/^FloodLight/, "Floodlight Tower"],
  [/^Fusebox/, "Fuse Box"],
  [/^GeneratorM|^PowerGenerator/, "Generator"],
  [/^HighwayAntenna/, "Highway Antenna"],
  [/^LargeTicketBooth/, "Ticket Booth"],
  [/^PhoneBooth/, "Phone Booth"],
  [/^RoadBarrier/, "Road Barrier"],
  [/^Signals/, "Signal Box"],
  [/^SolarPanel/, "Solar Panel"],
  [/^SosBooth/, "SOS Booth"],
  [/^SupportStructure/, "Support Pylon"],
  [/^Transformer/, "Transformer"],
  [/^VendingMachine/, "Vending Machine"],
  [/^VentMachine|^vent/i, "Ventilation Unit"],
  // Exodus
  [/^Rocketparts/, "Rocket Parts"],
  // Generic
  [/^CrateCart/, "Crate Cart"],
  [/^TimeStamp/, "Time Clock"],
  // Industrial
  [/^Crate\.TopLid/, "Crate"],
  [/^Lockers/, "Lockers"],
  [/^RsrMachine/, "Machine Cabinet"],
  [/^Wrh\.ShippingCon/, "Shipping Container"],
  [/^Wrh\.ToolTrolley/, "Tool Trolley"],
  // Mechanical
  [/^AirCompressor/, "Air Compressor"],
  [/^Bus/, "Bus"],
  [/^Car0/, "Car"],
  [/^CompressorTrailer/, "Compressor Trailer"],
  [/^FuelSilo/, "Fuel Silo"],
  [/^PressureMonitor/, "Pressure Monitor"],
  [/^Rover/, "Rover"],
  [/^StreetSweeper/, "Street Sweeper"],
  [/^UtilityTruck/, "Utility Truck"],
  // Medical
  [/^Console_/, "Medical Console"],
  [/^Rsr\.Cabinet|^RsrCabinet/, "Medical Cabinet"],
  [/^RsrCartShelf/, "Medical Cart"],
  [/^Workbench/, "Workbench"],
  // Nature
  [/^BirdNest/, "Bird Nest"],
  [/^FruitBasket/, "Fruit Basket"],
  [/^GreatMullein/, "Great Mullein"],
  [/^Seedbox/, "Seed Box"],
  [/^Seedvault/, "Seed Vault Console"],
  [/^WaterTank/, "Water Tank"],
  // Old world
  [/^MuseumCrate/, "Museum Crate"],
  // Residential
  [/^AlpineWardrobe/, "Alpine Wardrobe"],
  [/^Closet/, "Closet"],
  [/^ConsoleChest/, "Chest of Drawers"],
  [/^CupboardKitchen/, "Kitchen Cupboard"],
  [/^Drawer\.Drawer/, "Drawer Unit"],
  [/^DrawerMedical/, "Medicine Cabinet"],
  [/^KitchenBench/, "Kitchen Counter"],
  [/^Refrigerator/, "Fridge"],
  [/^Suitcase/, "Suitcase"],
  [/^TVUnit/, "TV Stand"],
  [/^VenetianDrawer/, "Dresser"],
  [/^Wrh\.Desk/, "Desk"],
  // Security
  [/^Crate01/, "Security Crate"],
  [/^Locker01/, "Security Locker"],
  [/^LockerMedical/, "Medical Locker"],
  [/^SecurityCamera/, "Security Camera"],
  [/^TruckScanner/, "Truck Scanner"],
  // Tech
  [/^AnalogDisplay/, "Analog Display"],
  [/^Computer/, "Computer"],
  [/^Coms\.Console/, "Comms Console"],
  [/^DataStorage/, "Data Storage Unit"],
  [/^DeskMonitor/, "Desk Monitor"],
  [/^FaxMachine/, "Fax Machine"],
  [/^InformationTerminal/, "Information Terminal"],
  [/^Server/, "Server Rack"],
  [/^SwitchGearPanel/, "Switchgear Panel"],
  [/^TapeDrive/, "Tape Drive"],
];

/** Patterns for the class of placed and spawned objects that have no ping title in the game files. */
export const CLASS_NAMES: NameRule[] = [
  [/^BP_ARCBeacon/, "ARC Beacon"],
  [/^BP_BuriedDetectableItem_AmmoBox/, "Buried Ammo Box"],
  [/^BP_BuriedDetectableItem_MedicalBag/, "Buried Medical Bag"],
  [/^BP_BuriedDetectableItem_Suitcase/, "Buried Suitcase"],
  [/^BP_BuriedDetectableItem_WeaponCase/, "Buried Weapon Case"],
  [/^BP_BuriedDetectableItem_SpawnItem_.*Key$/, "Buried Key"],
  [/^BP_BuriedDetectableItem_SpawnItem/, "Buried Item"],
  [/^BP_CarrierLootHatch/, "Carrier Loot Hatch"],
  [/^BP_FakeCloset/, "Fake Closet"],
  [/^BP_HarvesterLocker/, "Harvester Locker"],
  [/^BP_HuskPile/, "Husk Pile"],
  [/^BP_LaunchTowerLootActivity/, "Launch Tower Loot"],
  [/^BP_SocketContainer_Rsr_WeaponsRack/, "Weapons Rack"],
  [/^BP_StackingBox/, "Stacking Box"],
  [/^BP_WalkerPanel/, "Walker Panel"],
  [/^BP_WalkerPayload_Unstable/, "Unstable Walker Payload"],
];

/**
 * Map conditions: internal round name → the name the game shows (ST_MapCondition). Standard is a round with no condition.
 * Names missing from the string table keep the internal name split into words.
 */
const CONDITION_NAMES: Record<string, string> = {
  Standard: "Normal",
  BirdCity: "Bird City",
  CacheThemAll: "Uncovered Caches",
  Coldsnap: "Cold Snap",
  ElectromagneticStorm: "Electromagnetic Storm",
  Extractor: "Close Scrutiny",
  Frigate: "ARC Frigate",
  HarvestSeason: "Lush Blooms",
  Harvester: "Harvester",
  HiddenBunker: "Hidden Bunker",
  HuskusPocus: "Husk Graveyard",
  LockedGate: "Locked Gate",
  NightRaid: "Night Raid",
  ProbeHeist: "Prospecting Probes",
  Queens: "The Queens",
  Redirection: "Redirection",
  RepairExtractions: "Some Assembly Required",
  Spearmint: "Matriarch",
  TowerDefence: "Launch Tower Loot",
  ToxicSwamp: "Toxic Swamp",
};

export const conditionName = (round: string): string =>
  CONDITION_NAMES[round] ?? round.replace(/([a-z])([A-Z])/g, "$1 $2");

/** The name for a tag or a class; undefined: no rule knows it. */
export const nameFor = (rules: NameRule[], text: string): string | undefined => rules.find(([pattern]) => pattern.test(text))?.[1];
