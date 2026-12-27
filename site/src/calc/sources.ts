// Wyszukiwanie źródeł: recykling i rozbiórka (także kilka kroków po kolei) oraz łańcuch zastosowań w górę.
import type { Index } from "../data/index";
import type { RecycleType } from "../data/types";

export interface SourceStep {
  from: string;
  to: string;
  qty: number;
  type: RecycleType;
}

export interface SourcePath {
  /** co rozłożyć */
  src: string;
  /** ile sztuk celu daje jedna sztuka `src` */
  yield: number;
  steps: SourceStep[];
  /** na 1 szt. */
  per: number;
  /** na 100 wartości */
  val: number | null;
  /** na 1 kg */
  kg: number | null;
  /** `src` sam jest craftowany z celu */
  loop: boolean;
}

export type SortKey = "per" | "val" | "kg";
export const SORT_KEYS: readonly SortKey[] = ["per", "val", "kg"];

export interface SourceOpts {
  recycling: boolean;
  salvaging: boolean;
  /** ile kroków rozbiórki po kolei */
  depth: number;
}

export function sourcePaths(idx: Index, target: string, opt: SourceOpts, vis: (n: string) => boolean): SourcePath[] {
  const out: Omit<SourcePath, "per" | "val" | "kg" | "loop">[] = [];
  const dfs = (item: string, mult: number, chain: SourceStep[], seen: Set<string>, depth: number) => {
    for (const e of idx.recTo.get(item) || []) {
      if (!opt[e.type] || seen.has(e.src) || !vis(e.src) || out.length > 20000) continue;
      const m = mult * e.qty;
      const steps = [{ from: e.src, to: item, qty: e.qty, type: e.type }, ...chain];
      out.push({ src: e.src, yield: m, steps });
      if (depth < opt.depth) dfs(e.src, m, steps, new Set([...seen, e.src]), depth + 1);
    }
  };
  dfs(target, 1, [], new Set([target]), 1);
  return out.map(p => {
    const it = idx.ITEMS[p.src] || {};
    return {
      ...p,
      per: p.yield,
      val: it.value ? p.yield / it.value * 100 : null,
      kg: it.weight ? p.yield / it.weight : null,
      loop: (idx.byOut.get(p.src) || []).some(r => r.in.some(x => x[0] === target)),
    };
  });
}

/** Porządek ścieżek: najlepsze według miary, potem krótsze, potem większy uzysk. */
export const pathCmp = (key: SortKey) => (a: SourcePath, b: SourcePath): number =>
  ((b[key] ?? -1) - (a[key] ?? -1)) || (a.steps.length - b.steps.length) || (b.yield - a.yield);

/** Wszystkie przedmioty osiągalne w górę (do czego trafia n, przechodnio). */
export function descendants(idx: Index, n: string, vis: (n: string) => boolean): Set<string> {
  const seen = new Set<string>(), stack = [n];
  while (stack.length) {
    const x = stack.pop()!;
    for (const r of idx.byIn.get(x) || []) if (!seen.has(r.out) && r.out !== n && vis(r.out)) { seen.add(r.out); stack.push(r.out); }
  }
  return seen;
}

/** Jeden przedmiot, który wypada z rozłożenia: ile sztuk z recyklingu w bazie, ile z rozbiórki w rajdzie. */
export interface BreakdownOut {
  item: string;
  recycling?: number;
  salvaging?: number;
}

/**
 * Co daje rozłożenie jednej sztuki `item` (tylko bezpośrednio, jeden krok): wyjścia recyklingu i rozbiórki
 * połączone w jeden wpis na przedmiot, z wyłączonymi rodzajami i ukrytymi przedmiotami pominiętymi. Po nazwie.
 */
export function breakdownOutputs(idx: Index, item: string, opt: Pick<SourceOpts, "recycling" | "salvaging">, vis: (n: string) => boolean): BreakdownOut[] {
  const by = new Map<string, BreakdownOut>();
  for (const r of idx.recFrom.get(item) || []) {
    if (!opt[r.type]) continue;
    for (const [m, q] of r.out) {
      if (m === item || !vis(m)) continue;
      const o = by.get(m) || { item: m };
      o[r.type] = (o[r.type] || 0) + q;
      by.set(m, o);
    }
  }
  return [...by.values()].sort((a, b) => a.item.localeCompare(b.item));
}
