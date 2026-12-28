// Numbers and names, written the same way on every page.
import type { TableEntry } from "../../game/encyclopedia/types";

export const percent = (share: number): string => `${Math.round(share * 100)}%`;

/** "2–5" */
export const stack = ({ stackMin, stackMax }: { stackMin: number; stackMax: number }): string => `${stackMin}–${stackMax}`;

/** What the entry draws from; an empty query takes anything. */
export const entryName = ({ query }: TableEntry): string => query || "any";
