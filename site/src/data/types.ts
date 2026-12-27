// Kształt data.json (zapisuje go fetch_data.py z ARC Raiders Wiki).

/** [przedmiot, ile sztuk] */
export type Qty = [name: string, qty: number];

/** Sekcja „Sources” ze strony wiki jako drzewo: [tekst z linkami [[...]], dzieci]. */
export type SrcNode = [text: string, children: SrcNode[]];

export interface Item {
  rarity?: string | null;
  type?: string | null;
  value?: number | null;
  weight?: number | null;
  stack?: number | null;
  /** Research Points, które daje przedmiot. */
  rp?: number;
  src?: SrcNode[];
  /** Strefy łupu. */
  loc?: string[];
  /** Plik obrazka przedmiotu na wiki („ARC Alloy.png”). */
  img?: string;
  /** Miniatura w icons/<rozmiar>/ (np. „arc-alloy.webp”); tylko gdy fetch_data.py ma oba rozmiary. */
  icon?: string;
}

export interface Recipe {
  out: string;
  qty: number;
  in: Qty[];
  /** „Gunsmith 3”, „Workbench 1”, „Inventory” (craft w rajdzie). */
  stations: string[];
  blueprint: string | null;
  skill: string | null;
  amplified?: boolean;
}

export type RecycleType = "recycling" | "salvaging";

export interface Recycle {
  type: RecycleType;
  in: string;
  out: Qty[];
}

export interface Upgrade {
  station: string;
  level: number;
  item: string;
  qty: number;
}

export interface ProjectItem {
  project: string;
  stage: number;
  item: string;
  qty: number;
}

export interface QuestItem {
  quest: string;
  item: string;
  qty: number;
}

export interface Amp {
  weapon: string;
  amp: string;
  item: string;
  qty: number;
  research: string | null;
  requires: string | null;
}

export interface Research {
  project: string;
  unlocks: string;
  item: string;
  qty: number;
  task?: string[];
}

export interface Reward {
  item: string;
  qty: number;
  quest?: string;
  project?: string;
  stage?: number | null;
  grant?: boolean;
}

/** Mod broni (tabela Cargo weaponMods). */
export interface Mod {
  name: string;
  /** „Muzzle”, „Underbarrel”, „Light-Mag”, „Stock”… */
  slot: string | null;
  /** efekty w brzmieniu wiki, np. „20% Reduced Horizontal Recoil”, „+5 Magazine Size” */
  fx: string[];
  /** bronie bez poziomu („Kettle”) */
  weapons: string[];
}

/** Co amplifikacja robi na jednej broni V (strona Amplified Weapons). */
export interface AmpFx {
  weapon: string;
  amp: string;
  desc: string;
  fx: string[];
  /** amplifikacje albo sloty modów („Magazine Mod”), których nie da się z nią połączyć */
  conflicts: string[];
  /** z kodu gry: linie opisu, które kod liczy inaczej ([opis w grze, wartość z kodu], fx ma już wartość z kodu)
   *  i efekty, których opis nie wymienia (poza kalkulatorem) */
  game?: { changed?: [string, string][]; hidden?: string[] };
}

/** Strona broni na wiki (infobox i bonusy z ulepszeń), klucz: broń bez poziomu („Kettle”). */
/** Dane z plików gry (pipeline/datamine → gamedata.json → fetch_data.py). Kąty w stopniach. */
export interface GameInfo {
  ver?: string;
  /** zużycie paska wytrzymałości na strzał, poziomy I–IV */
  burn?: number[];
  /** [metry, mnożnik obrażeń] */
  falloff?: [number, number][];
  rpm?: number;
  burst?: number;
  rpmFill?: boolean;
  /** mnożnik obrażeń na pancerz ARC i na słabe punkty ARC; brak: 1 */
  arcArmor?: number;
  arcWeak?: number;
  reloadFill?: boolean;
  /** BaseBurnRate oszacowany z klasy AS (StaticJIT), nie z BP */
  burnEstimated?: boolean;
  /** wartości na poziomach I–IV tak, jak liczy je gra: rpm, mag, reload (s), dispRec; mnożniki (hrecoil, dispGain,
   *  dispMax); przesunięcia względem bazy (cooldown w s, velocity w m/s) */
  lv?: Partial<Record<GameLvKey, number[]>>;
  /** odrzut: pionowo v° w n strzałach, poziomo do h°, celując × ads */
  recoil?: { v: number; n: number; h: number; ads?: number };
  /** rozrzut (°): z biodra w postawach, celując × ads, przyrost na strzał, maksimum, powrót °/s */
  disp?: { stand?: number; crouch?: number; move?: number; sprint?: number; ads?: number; gain?: number; max?: number; rec?: number };
}
export type GameLvKey = "rpm" | "mag" | "reload" | "hrecoil" | "dispGain" | "dispMax" | "dispRec" | "cooldown" | "velocity";

export interface WeaponInfo {
  type?: string;
  ammo?: string;
  mode?: string;
  /** przebicie pancerza ARC, np. „Very Weak (0.2x)” */
  arc?: string;
  trait?: string;
  /** szybkostrzelność z tabeli na stronie Weapons (poziom I), gdy infoboks nie podaje RPM */
  rpm?: string;
  /** wartości z plików gry (pipeline/datamine): wersja, zużycie paska na strzał na poziomach, spadek obrażeń [m, mnożnik] */
  game?: GameInfo;
  /** naprawa na poziomie („I”…„IV”): koszt i ile przywraca („+50”, punkty paska wytrzymałości) */
  repair?: Record<string, { in: Qty[]; dur: string }>;
  /** statystyka -> wartości jak na wiki: jedna (wszystkie poziomy) albo po jednej na poziom (null: wiki nie podaje) */
  stats: Record<string, (string | null)[]>;
  /** poziom ("2".."4") -> bonusy względem poziomu I, np. „25% Increased Fire Rate” */
  perks?: Record<string, string[]>;
}

export interface Data {
  source: string;
  fetched: string;
  items: Record<string, Item>;
  recipes: Recipe[];
  recycle: Recycle[];
  upgrades: Upgrade[];
  projects: ProjectItem[];
  quests: QuestItem[];
  amps?: Amp[];
  research?: Research[];
  rewards?: Reward[];
  mods?: Mod[];
  ampfx?: AmpFx[];
  weapons?: Record<string, WeaponInfo>;
  arcs?: ArcLoot[];
  places?: PlaceLoot[];
}
/** Przeciwnik ARC: nazwy i łup ze strony wiki. Szczegóły (części, HP) są w enemies.json, ładowanym tylko w widoku ARC. */
export interface ArcLoot { id: string; name: { en: string; pl: string }; loot: string[] }
/** Miejsce z łupem (fregata, kombajn, wraki…): alias = inne nazwy z wiki, wiki = tytuł strony. Reszta jest w places.json. */
export interface PlaceLoot extends ArcLoot { alias: string[]; wiki?: string }

/* ---------- miejsca (places.json z pipeline/datamine/places.py), ładowane tylko na stronie miejsca ---------- */
export interface Place {
  id: string;
  name: { en: string; pl: string };
  maps: string[];
  /** stali obrońcy (id z enemies.json) */
  guards?: string[];
  /** co trzeba rozbić: n sztuk po hp (brak hp: gra trzyma je w zaszyfrowanym kodzie) */
  targets?: { k: "shield" | "yellow"; n: number; hp?: number }[];
  /** gra losuje jedną grupę: [id przeciwnika, min, max] */
  waves?: { k: string; groups: [string, number, number][][] }[];
}
export interface Places { version: string; maps: Record<string, { en: string; pl: string }>; places: Place[] }

/* ---------- ARC: przeciwnicy (enemies.json z pipeline/datamine/enemies.py) ---------- */
export interface EnemyPart {
  /** rodzaj części: klucz tekstu arc.k.* */
  k: string;
  /** odmiana: Heavy/Medium/Light (pancerz), Rifle, GatlingGun… (broń) */
  sub?: string;
  pos?: "Upper" | "Lower";
  /** klasa odporności z gry */
  cls: "WeakPoint" | "Critical" | "Armor" | "Normal" | "Fragile" | "Sturdy";
  hp?: number;
  /** ile takich części */
  n: number;
  /** oznaczona w grze jako Indestructible */
  ind?: 1;
  /** bez własnej geometrii na modelu */
  nogeo?: 1;
  /** części, które odpadają po zniszczeniu tej */
  breaks?: number[];
}
export interface EnemyAttack { dmg: number; type: "Blunt" | "Explosive" | "Thermal" | "Shock"; parts: number[] }
/** v: wierzchołki, i: indeksy, cm: ile cm to pełny zakres u16, size: wymiary w cm, groups: [część, początek, liczba indeksów] */
/** Kawałek geometrii: liczba wierzchołków i indeksów, grupy [część, początek, liczba indeksów]. */
export interface ModelChunk { v: number; i: number; groups: [part: number, start: number, count: number, mover?: number][] }
export interface Model3D extends ModelChunk { cm: number; size: number[] }
/** place-models.json: k to rodzaj części (place.p.*), n liczba sztuk, at ich położenia (u16, jak wierzchołki); pierwsza część to kadłub.
 *  vars: wymienne kawałki miejsca ("route:1A", "maze:2"), każdy we własnym pliku; by: sztuki części w wariancie (klucz: numer w vars od 1). */
export interface PlaceModel {
  id: string;
  parts: { k: string; n: number; at?: number[][]; by?: Record<string, { n: number; at?: number[][] }> }[];
  model: Model3D;
  vars?: (ModelChunk & { k: string })[];
  rooms?: Room[];
  /** Zasady tras ("route:1A"): labirynty do wylosowania, układ osłon przed laserami, pokoje od szybu do ostatniej sali. */
  routes?: Record<string, { mazes: string[]; cover: number; path: string[] }>;
  steps?: Step[];
  /** Ruchome zespoły; grupa geometrii wskazuje swój czwartą liczbą. */
  movers?: Mover[];
  /** Stałe maszyny: rodzaj, pokój, skład jednej grupy [id przeciwnika, od, do] i w której trasie ile grup z ilu miejsc. */
  spawns?: { k: string; room: string; mix: [string, number, number][]; n: Record<string, [number, number]> }[];
  lasers?: Lasers;
}
/** Obrót (sekundy na obrót, środek, oś) albo przesunięcie: keys to [czas, ułamek drogi], a ostatni czas to okres. */
export type Mover = { spin: number; at: number[]; axis: number[] } | { slide: number[]; keys: [number, number][] };
/** Lasery (models/place-<id>-lasers.bin): groups to obudowy zespołów, beams to [zespół, początek, koniec], w jednostkach modelu.
 *  Zespół albo się obraca (spin: sekundy na obrót), albo wysuwa i wraca (keys: start, koniec wysuwania, koniec powrotu w s). */
export interface Lasers extends ModelChunk { room: string; movers: ({ spin: number; at: number[]; axis: number[] } | { slide: number[]; keys: number[] })[]; beams: [number, number[], number[]][];
  /** Osłony w obu układach (ROUTES.cover): środek i trzy połówki boków bryły, która zatrzymuje promień. */
  cover?: number[][][] }
/** Krok przy przyciskach: ile osób, gdzie stoją i co się odblokowuje. */
export interface Step { k: string; who: number; at: number[][]; to: number[][] }
/** Pomieszczenie (place.room.*) w jednostkach modelu: pudełko [min, max], oko i cel wzroku w widoku od środka. */
export interface Room { k: string; box: number[]; eye: number[]; look: number[] }
export interface Enemy {
  id: string;
  code: string;
  name: { en: string; pl: string };
  /** HP kadłuba */
  hp?: number;
  parts: EnemyPart[];
  attacks: EnemyAttack[];
  model: Model3D;
}
export interface Enemies { version: string; enemies: Enemy[] }
