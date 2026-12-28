// Stan widoku strony: wczytane dane i to, co jest otwarte.
import type { Index } from "../game/data-index";
import type { LootMaps } from "./loot-map";
import { loadTab, type Tab } from "./settings/tab";

/** Indeks danych (ustawiany raz po wczytaniu data.json). */
export let idx: Index;
export const setIndex = (index: Index): void => { idx = index; };

/** Mapa łupu; null: jeszcze się nie wczytała albo jej nie ma. */
export let loot: LootMaps | null = null;
export const setLoot = (maps: LootMaps | null): void => { loot = maps; };

export interface CalcNotice {
  n: number;
  bad: number;
  prev: boolean;
}

export type View =
  /** strona główna (pusty hash) */
  | "home"
  /** strona przedmiotu */
  | "item"
  /** amplifikacja (#amp-…) */
  | "amp"
  /** mapa wszystkiego (#map) */
  | "map"
  /** pełna Lista (#list) */
  | "list"
  /** strona maszyny albo miejsca (#arc-…, #place-…) */
  | "arcs"
  /** katalog (#items, #items-<rodzaj>, #amps) */
  | "items"
  /** spis miejsc */
  | "places"
  /** spis maszyn */
  | "machines"
  /** nieznany hash */
  | "missing";

export const V = {
  view: "home" as View,
  /** otwarty przedmiot ("" przed pierwszym route); mapa i Lista pamiętają ostatni */
  cur: "",
  /** otwarta karta amplifikacji (zamiast przedmiotu) */
  ampCur: null as string | null,
  /** otwarty przeciwnik (id z enemies.json) */
  arc: "",
  /** otwarte miejsce (id z places.json) zamiast przeciwnika */
  place: "",
  /** katalog: "" (wszystko), "amps" albo rodzaj przedmiotów */
  cat: "",
  /** nieznany adres (bez #) */
  miss: "",
  tab: loadTab() as Tab,
  /** długie listy rozwinięte ponad limit (klucze list: src, rw, uses, ampw, ampr) */
  uncap: new Set<string>(),
  treeFilter: "",
  bpFilter: "",
  /** „Nie sprzedawaj” rozwinięte do pełnej listy */
  keepAll: false,
  /** po wczytaniu listy z linku */
  calcNotice: null as CalcNotice | null,
  /** otwarte „Więcej opcji” (klucze sekcji), żeby przerysowanie panelu ich nie zamykało */
  more: new Set<string>(),
};
