// Lista (dok i pełna strona): co zbierać najpierw i stan „albumu” materiałów (bez DOM).
import type { Raw } from "./crafting";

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
  return raw.map(x => ({ n: x.n, have: x.own, need: x.need, full: x.rest <= 0 }))
    .sort((a, b) => b.need - a.need || a.n.localeCompare(b.n));
}

/** Co zbierać najpierw: materiał, którego brakuje najwięcej sztuk (remis: większa potrzeba, potem nazwa). */
export function nextToGather(raw: Raw[]): Raw | null {
  let best: Raw | null = null;
  for (const x of raw) {
    if (x.rest <= 0) continue;
    if (!best || x.rest > best.rest || (x.rest === best.rest && (x.need > best.need || (x.need === best.need && x.n.localeCompare(best.n) < 0)))) best = x;
  }
  return best;
}

/** Ile rodzajów materiałów jeszcze brakuje, z ilu. */
export function missingKinds(raw: Raw[]): { missing: number; total: number } {
  return { missing: raw.filter(x => x.rest > 0).length, total: raw.length };
}
