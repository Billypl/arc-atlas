// „Moja baza” zapisana w localStorage (arc-base). BASE.bp trzymamy też jako zbiór BASE_BP.
import type { BaseState } from "../../game/base";
import { store } from "./store";

export const BASE: BaseState = store.merged<BaseState>("arc-base", { on: false, st: {}, bp: [] });
export const BASE_BP = new Set<string>(BASE.bp);

export function saveBase(): void {
  BASE.bp = [...BASE_BP].sort();
  store.set("arc-base", BASE);
}
