// „Moja baza” zapisana w localStorage (arc-base). BASE.bp trzymamy też jako zbiór BASE_BP.
import type { BaseState } from "../calc/base";
import { store } from "./store";

export const BASE: BaseState = Object.assign({ on: false, st: {}, bp: [] }, store.get<Partial<BaseState>>("arc-base", {}));
export const BASE_BP = new Set<string>(BASE.bp);
export const saveBase = (): void => { BASE.bp = [...BASE_BP].sort(); store.set("arc-base", BASE); };
