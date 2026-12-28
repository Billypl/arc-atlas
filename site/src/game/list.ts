// Cofanie zmian na Liście („Wyczyść listę”, „Wyzeruj mam”, usunięcie celu): migawka stanu przed zmianą
// i przywrócenie jej dokładnie (kolejność celów, ilości, „zdobędę gotowe”, „mam”). Bez DOM i bez localStorage.
import type { CalcState } from "./crafting";

/** Głęboka kopia stanu Listy (wiersze listy to tablice, więc kopiujemy je osobno). */
export const snapCalc = (c: CalcState): CalcState => ({
  list: c.list.map(([n, q]) => [n, q]),
  keep: [...c.keep],
  have: { ...c.have },
});

/** Przywraca migawkę w miejscu (obiekt CALC zostaje ten sam, bo trzymają go inne moduły). */
export function restoreCalc(target: CalcState, snap: CalcState): void {
  const s = snapCalc(snap);
  target.list = s.list; target.keep = s.keep; target.have = s.have;
}

/** Czyści całą Listę: cele, „zdobędę gotowe” i „mam”. */
export function clearCalc(c: CalcState): void {
  c.list = []; c.keep = []; c.have = {};
}

/** Zeruje „mam” na wszystkich poziomach. */
export function resetHave(c: CalcState): void {
  c.have = {};
}

/** Usuwa cel z pozycji i; zwraca jego nazwę (albo null, gdy takiej pozycji nie ma). */
export function removeTarget(c: CalcState, i: number): string | null {
  if (i < 0 || i >= c.list.length) return null;
  return c.list.splice(i, 1)[0][0];
}
