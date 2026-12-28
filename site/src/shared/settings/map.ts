// Mapa wszystkich przepisów (arc-map).
import { store } from "./store";

export interface MapOpts {
  recycle: boolean;
}

export const M: MapOpts = store.merged<MapOpts>("arc-map", { recycle: false });
export const saveMap = (): void => store.set("arc-map", M);
