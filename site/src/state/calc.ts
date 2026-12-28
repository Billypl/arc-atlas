// Lista kalkulatora zapisana w localStorage (arc-calc; poprzednia lista przed wczytaniem z linku: arc-calc-prev).
import type { CalcState } from "../game/crafting";
import { store } from "./store";

export const CALC: CalcState = Object.assign({ list: [], keep: [], have: {} }, store.get<Partial<CalcState>>("arc-calc", {}));
export const saveCalc = (): void => store.set("arc-calc", CALC);
export const savePrevCalc = (c: CalcState): void => store.set("arc-calc-prev", { list: c.list, keep: c.keep, have: c.have });
export const loadPrevCalc = (): Partial<CalcState> => store.get<Partial<CalcState>>("arc-calc-prev", {});
