// Ustawienia widoków zapisane w localStorage: źródła i drzewo (arc-opt), ukryte kategorie (arc-hidden),
// graf (arc-graph), mapa (arc-map), broń w widoku ARC (arc-gun), kamera modeli 3D (arc-cam), otwarta zakładka (arc-tab).
import type { SortKey } from "../game/sources";
import { store } from "./store";

export interface Options {
  recycling: boolean;
  salvaging: boolean;
  depth: number;
  sort: SortKey;
  /** tylko najlepsza ścieżka na przedmiot */
  best: boolean;
  /** przepisy w rajdzie */
  raid: boolean;
  /** tylko to, co zrobisz teraz (z włączoną bazą) */
  nowOnly?: boolean;
}
export const opt: Options = Object.assign({ recycling: true, salvaging: true, depth: 2, sort: "per", best: true, raid: false } as Options, store.get<Partial<Options>>("arc-opt", {}));
export const saveOpt = (): void => store.set("arc-opt", opt);

// Filtr „bez craftingu i recyklingu” trzyma się w tym samym zbiorze `hidden` pod kluczem LONE_KEY.
export const LONE_KEY = "__lone";
export const hidden = new Set<string>(store.get<string[]>("arc-hidden", []));
export const saveHidden = (): void => store.set("arc-hidden", [...hidden]);

export interface GraphOpts {
  /** poziomy zastosowań (0 = auto) */
  up: number;
  /** ile najlepszych źródeł z recyklingu */
  src: number;
  craft: boolean;
  /** pod przedmiotem: co daje jego rozłożenie */
  down: boolean;
}
export const G: GraphOpts = Object.assign({ up: 0, src: 8, craft: true, down: true }, store.get<Partial<GraphOpts>>("arc-graph", {}));
export const saveGraph = (): void => store.set("arc-graph", G);

export interface MapOpts { recycle: boolean }
export const M: MapOpts = Object.assign({ recycle: false }, store.get<Partial<MapOpts>>("arc-map", {}));
export const saveMap = (): void => store.set("arc-map", M);

/** Broń, dla której widok ARC liczy strzały na część. */
export interface ArcGun { w: string; lv: number }
export const ARCGUN: ArcGun = Object.assign({ w: "Ferro", lv: 1 }, store.get<Partial<ArcGun>>("arc-gun", {}));
export const saveArcGun = (): void => store.set("arc-gun", ARCGUN);

// Przegląd (skąd się bierze + do czego idzie) i graf. Dawne "uses" / "sources" (połączone w Przegląd) oraz
// "map" / "calc" (dziś osobne widoki #map, #list) wracają do "overview".
// "gear" (Uzbrojenie) jest tylko na stronie broni i moda; gdzie indziej pokazuje się Przegląd.
export type Tab = "overview" | "gear" | "graph";
export const TABS: readonly Tab[] = ["overview", "gear", "graph"];
export const loadTab = (): Tab => { const s = store.get<string>("arc-tab", "overview"); return s === "graph" || s === "gear" ? s : "overview"; };
export const saveTab = (t: Tab): void => store.set("arc-tab", t);

/** Kamera na modelach 3D: mnożniki czułości obracania, prędkości chodzenia i przybliżania (1: domyślnie). */
export const CAM = { turn: 1, walk: 1, zoom: 1 };
export type Cam = typeof CAM;
const cam0 = store.get<Partial<Cam>>("arc-cam", {});
export const cam: Cam = { ...CAM };
for (const k of Object.keys(CAM) as (keyof Cam)[]) { const v = Number(cam0?.[k]); if (v >= .2 && v <= 3) cam[k] = v; }
export const saveCam = (): void => store.set("arc-cam", cam);
