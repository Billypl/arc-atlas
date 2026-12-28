// Miejsca: places.json (pipeline/datamine/places.py) i modele z place-models.json (place_models.py).
import type { Lasers, Model3D, ModelChunk, Mover } from "./model-types";

/* ---------- places.json ---------- */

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

export interface Places {
  version: string;
  maps: Record<string, { en: string; pl: string }>;
  places: Place[];
}

/* ---------- place-models.json ---------- */

/** Sztuki jednej części i ich położenia (u16, jak wierzchołki). */
interface PartSpots {
  n: number;
  at?: number[][];
}

/** k: rodzaj części (place.p.*); by: sztuki części w wariancie (klucz: numer w vars od 1). */
export interface PlacePart extends PartSpots {
  k: string;
  by?: Record<string, PartSpots>;
}

/** Krok przy przyciskach: ile osób, gdzie stoją i co się odblokowuje. */
export interface Step {
  k: string;
  who: number;
  at: number[][];
  to: number[][];
}

/** Pomieszczenie (place.room.*) w jednostkach modelu: pudełko [min, max], oko i cel wzroku w widoku od środka. */
export interface Room {
  k: string;
  box: number[];
  eye: number[];
  look: number[];
}

/** Stałe maszyny: rodzaj, pokój, skład jednej grupy [id przeciwnika, od, do] i w której trasie ile grup z ilu miejsc. */
export interface Spawn {
  k: string;
  room: string;
  mix: [string, number, number][];
  n: Record<string, [groups: number, spots: number]>;
}

/** Zasady trasy: labirynty do wylosowania, układ osłon przed laserami, pokoje od szybu do ostatniej sali. */
export interface RouteRules {
  mazes: string[];
  cover: number;
  path: string[];
}

export interface PlaceModel {
  id: string;
  /** pierwsza część to kadłub */
  parts: PlacePart[];
  model: Model3D;
  /** wymienne kawałki miejsca ("route:1A", "maze:2"), każdy we własnym pliku */
  vars?: (ModelChunk & { k: string })[];
  rooms?: Room[];
  /** klucz jak w vars ("route:1A") */
  routes?: Record<string, RouteRules>;
  steps?: Step[];
  /** Ruchome zespoły; grupa geometrii wskazuje swój czwartą liczbą. */
  movers?: Mover[];
  spawns?: Spawn[];
  lasers?: Lasers;
}
