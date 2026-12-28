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
