// Broń, dla której strony maszyn i miejsc liczą strzały na część (arc-gun).
import { store } from "./store";

export interface ArcGun {
  /** nazwa bez poziomu */
  w: string;
  lv: number;
}

export const ARCGUN: ArcGun = store.merged<ArcGun>("arc-gun", { w: "Ferro", lv: 1 });
export const saveArcGun = (): void => store.set("arc-gun", ARCGUN);
