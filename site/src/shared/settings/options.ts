// Źródła i drzewo zastosowań (arc-opt).
import type { SortKey } from "../../game/sources";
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

export const opt: Options = store.merged<Options>("arc-opt", {
  recycling: true,
  salvaging: true,
  depth: 2,
  sort: "per",
  best: true,
  raid: false,
});
export const saveOpt = (): void => store.set("arc-opt", opt);

// Skróty dla plików, które jeszcze są w ui/: znikną razem z nim. Nowy kod importuje wprost z osobnych plików.
export * from "./camera";
export * from "./graph";
export * from "./gun";
export * from "./hidden";
export * from "./map";
export * from "./tab";
