// Stan widoku strony: wczytane dane i to, co jest otwarte.
import type { Index } from "../data/index";
import { loadTab, type Tab } from "../state/options";

/** Indeks danych (ustawiany raz po wczytaniu data.json). */
export let idx: Index;
export const setIndex = (i: Index): void => { idx = i; };

export interface CalcNotice {
  n: number;
  bad: number;
  prev: boolean;
}

/** home: strona główna (pusty albo nieznany hash), item: strona przedmiotu, amp: amplifikacja (#amp-…), map: mapa wszystkiego (#map), list: pełna Lista (#list), arcs: przeciwnicy i miejsca (#arcs, #arc-…, #place-…). */
export type View = "home" | "item" | "amp" | "map" | "list" | "arcs";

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
