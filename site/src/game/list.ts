// Lista (kalkulator): cele, „zdobędę gotowe” i „mam”, z cofaniem zmian. Bez DOM i bez localStorage.
import type { Qty } from "./types";

/**
 * list: [nazwa, ile sztuk] do wytworzenia.
 * have: {nazwa: ile masz} na dowolnym poziomie; zapas półproduktu zmniejsza liczbę craftów, a więc i wszystko pod nim.
 * keep: przedmioty, których nie craftujesz, tylko zdobywasz gotowe (łup, handel), więc trafiają do listy „Do zdobycia”.
 */
export interface CalcState {
  list: Qty[];
  keep: string[];
  have: Record<string, number>;
}

export function calcAdd(calc: CalcState, name: string, qty: number): void {
  const row = calc.list.find(([known]) => known === name);
  if (row) row[1] += qty;
  else calc.list.push([name, qty]);
}

/** Usuwa cel z pozycji; zwraca jego nazwę (albo null, gdy takiej pozycji nie ma). */
export function removeTarget(calc: CalcState, index: number): string | null {
  if (index < 0 || index >= calc.list.length) return null;
  const [[name]] = calc.list.splice(index, 1);
  return name;
}

/** Zeruje „mam” na wszystkich poziomach. */
export function resetHave(calc: CalcState): void {
  calc.have = {};
}

/** Czyści całą Listę: cele, „zdobędę gotowe” i „mam”. */
export function clearCalc(calc: CalcState): void {
  calc.list = [];
  calc.keep = [];
  calc.have = {};
}

/* ---------- cofanie ---------- */

/** Głęboka kopia stanu Listy (wiersze listy to tablice, więc kopiujemy je osobno). */
export const snapCalc = (calc: CalcState): CalcState => ({
  list: calc.list.map(([name, qty]) => [name, qty]),
  keep: [...calc.keep],
  have: { ...calc.have },
});

/** Przywraca migawkę w miejscu (obiekt CALC zostaje ten sam, bo trzymają go inne moduły). */
export function restoreCalc(target: CalcState, snapshot: CalcState): void {
  Object.assign(target, snapCalc(snapshot));
}
