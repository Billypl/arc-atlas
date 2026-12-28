// Lista (dok i pełna strona): co zbierać najpierw i stan „albumu” materiałów (bez DOM).
import type { Raw } from "./crafting";
import type { Index } from "./data-index";

/** Miejsce w albumie: znaczek „wklejony”, gdy masz dość, puste miejsce z „mam / potrzeba”, gdy brakuje. */
export interface Slot {
  n: string;
  have: number;
  need: number;
  full: boolean;
}

// Kolejność według potrzeby (malejąco), potem nazwy: nie zależy od „mam”, więc miejsce nie skacze,
// gdy wpisujesz, ile już masz.
export function albumSlots(raw: Raw[]): Slot[] {
  const slots = raw.map(({ n, own, need, rest }): Slot => ({ n, have: own, need, full: rest <= 0 }));
  return slots.sort((a, b) => b.need - a.need || a.n.localeCompare(b.n));
}

const byUrgency = (a: Raw, b: Raw): number => b.rest - a.rest || b.need - a.need || a.n.localeCompare(b.n);

/** Co zbierać najpierw: materiał, którego brakuje najwięcej sztuk (remis: większa potrzeba, potem nazwa). */
export function nextToGather(raw: Raw[]): Raw | null {
  const [first] = raw.filter(({ rest }) => rest > 0).sort(byUrgency);
  return first ?? null;
}

/** Ile rodzajów materiałów jeszcze brakuje, z ilu. */
export function missingKinds(raw: Raw[]): { missing: number; total: number } {
  return { missing: raw.filter(({ rest }) => rest > 0).length, total: raw.length };
}

export interface Sum {
  sum: number;
  /** false: przy którymś materiale tej liczby nie znamy, więc suma jest co najmniej taka */
  isComplete: boolean;
}

/** Łączna waga i wartość tego, czego brakuje. */
export function missingWorth(idx: Pick<Index, "ITEMS">, raw: Raw[]): { weight: Sum; value: Sum } {
  const total = (field: "weight" | "value"): Sum => {
    const known = raw.filter(({ n }) => idx.ITEMS[n]?.[field] != null);
    return {
      sum: known.reduce((sum, { n, rest }) => sum + idx.ITEMS[n][field]! * rest, 0),
      isComplete: known.length === raw.length,
    };
  };
  return { weight: total("weight"), value: total("value") };
}
