// Podstawowe cechy przedmiotu.
import type { Index } from "./data-index";

export const typeOf = (idx: Index, name: string): string => idx.ITEMS[name]?.type || "Other";
export const rarity = (idx: Index, name: string): string => (idx.ITEMS[name]?.rarity || "none").toLowerCase();

/** Broń bez poziomu: „Kettle IV” -> „Kettle” (nazwy w weaponMods i Conflicts są bez poziomu). */
export const weaponBase = (name: string): string => name.replace(/\s+(I|II|III|IV|V)$/, "");
