// Werdykt „sprzedać czy przetworzyć” dla przedmiotu: wartość sprzedaży kontra wartość tego, co daje recykling
// w bazie (bez DOM). Recykling wygrywa tylko, gdy daje więcej.
// Gdy przedmiot jest potrzebny gdzie indziej (stoły, projekty, questy…), decyzją jest „zachowaj”, a sprzedaż
// albo recykling zostaje radą na nadmiar.
import type { Index } from "./data-index";
import type { Qty } from "./types";

export type SurplusKind = "sell" | "recycle" | "none";
export type VerdictKind = "keep" | SurplusKind;

export interface Verdict {
  /** keep: potrzebny do czegoś (keep > 0); inaczej to samo co surplus */
  kind: VerdictKind;
  /** co zrobić z nadmiarem: sell: sprzedaż daje tyle samo albo więcej; recycle: recykling daje więcej; none: wiki nie podaje wartości */
  surplus: SurplusKind;
  /** do ilu rzeczy przedmiot jest potrzebny (stoły, projekty, questy, amplifikacje, badania) */
  keep: number;
  /** wartość sprzedaży (null, gdy wiki jej nie podaje) */
  sell: number | null;
  /** łączna wartość tego, co daje recykling w bazie (null: nie da się przetworzyć albo brak wartości) */
  recycle: number | null;
  /** czy przedmiot w ogóle da się przetworzyć w bazie */
  canRecycle: boolean;
}

/** Łączna wartość listy przedmiotów; null, gdy któryś nie ma wartości. */
export function worth(idx: Pick<Index, "ITEMS">, list: Qty[]): number | null {
  let total = 0;
  for (const [name, qty] of list) {
    const value = idx.ITEMS[name]?.value;
    if (value == null) return null;
    total += value * qty;
  }
  return total;
}

function surplusOf(sell: number | null, recycle: number | null): SurplusKind {
  if (sell == null) return "none";
  return recycle != null && recycle > sell ? "recycle" : "sell";
}

/** keep: do ilu rzeczy przedmiot jest potrzebny; 0 = do niczego, wtedy decyduje wartość. */
export function verdict(idx: Pick<Index, "ITEMS" | "recFrom">, name: string, keep = 0): Verdict {
  const sell = idx.ITEMS[name]?.value ?? null;
  const recycling = (idx.recFrom.get(name) || []).find(({ type }) => type === "recycling");
  const recycle = recycling ? worth(idx, recycling.out) : null;
  const surplus = surplusOf(sell, recycle);
  return { kind: keep > 0 ? "keep" : surplus, surplus, keep, sell, recycle, canRecycle: !!recycling };
}
