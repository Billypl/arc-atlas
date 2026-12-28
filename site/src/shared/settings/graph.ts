// Graf przedmiotu (arc-graph).
import { store } from "./store";

export interface GraphOpts {
  /** poziomy zastosowań (0 = auto) */
  up: number;
  /** ile najlepszych źródeł z recyklingu */
  src: number;
  craft: boolean;
  /** pod przedmiotem: co daje jego rozłożenie */
  down: boolean;
}

export const G: GraphOpts = store.merged<GraphOpts>("arc-graph", { up: 0, src: 8, craft: true, down: true });
export const saveGraph = (): void => store.set("arc-graph", G);
