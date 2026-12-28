// Lista kalkulatora zapisana w localStorage (arc-calc; poprzednia lista przed wczytaniem z linku: arc-calc-prev).
import type { CalcState } from "../../game/list";
import { store } from "./store";

export const CALC: CalcState = store.merged<CalcState>("arc-calc", { list: [], keep: [], have: {} });
export const saveCalc = (): void => store.set("arc-calc", CALC);
export const savePrevCalc = ({ list, keep, have }: CalcState): void => store.set("arc-calc-prev", { list, keep, have });
export const loadPrevCalc = (): Partial<CalcState> => store.get<Partial<CalcState>>("arc-calc-prev", {});
