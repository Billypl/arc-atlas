// Skąd wziąć przedmiot: recykling i rozbiórka (także kilka kroków po kolei) oraz łańcuch zastosowań w górę.
import type { Index, RecycleEdge } from "./data-index";
import type { RecycleType } from "./types";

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

type IsShown = (name: string) => boolean;

const MAX_PATHS = 20000;

const isMadeFrom = (idx: Index, name: string, part: string): boolean =>
  (idx.byOut.get(name) || []).some(recipe => recipe.in.some(([used]) => used === part));

export function sourcePaths(idx: Index, target: string, opt: SourceOpts, isShown: IsShown): SourcePath[] {
  const found: Pick<SourcePath, "src" | "yield" | "steps">[] = [];
  const search = (item: string, amount: number, after: SourceStep[], seen: Set<string>, depth: number): void => {
    for (const { src, qty, type } of idx.recTo.get(item) || []) {
      const isSkipped = !opt[type] || seen.has(src) || !isShown(src) || found.length > MAX_PATHS;
      if (isSkipped) continue;
      const total = amount * qty;
      const steps = [{ from: src, to: item, qty, type }, ...after];
      found.push({ src, yield: total, steps });
      if (depth < opt.depth) search(src, total, steps, new Set([...seen, src]), depth + 1);
    }
  };
  search(target, 1, [], new Set([target]), 1);
  return found.map(path => {
    const { value, weight } = idx.ITEMS[path.src] || {};
    return {
      ...path,
      per: path.yield,
      val: value ? path.yield / value * 100 : null,
      kg: weight ? path.yield / weight : null,
      loop: isMadeFrom(idx, path.src, target),
    };
  });
}

/** Porządek ścieżek: najlepsze według miary, potem krótsze, potem większy uzysk. */
export const pathCmp = (key: SortKey) => (a: SourcePath, b: SourcePath): number =>
  (b[key] ?? -1) - (a[key] ?? -1) || a.steps.length - b.steps.length || b.yield - a.yield;

/** Najlepsza ścieżka z każdego przedmiotu, od najlepszej. */
export function bestPaths(paths: SourcePath[], compare: (a: SourcePath, b: SourcePath) => number): SourcePath[] {
  const best = new Map<string, SourcePath>();
  for (const path of paths) {
    const known = best.get(path.src);
    if (!known || compare(path, known) < 0) best.set(path.src, path);
  }
  return [...best.values()].sort(compare);
}

/** Wszystkie przedmioty osiągalne w górę (do czego trafia `name`, przechodnio). */
export function descendants(idx: Index, name: string, isShown: IsShown): Set<string> {
  const seen = new Set<string>();
  const waiting = [name];
  while (waiting.length) {
    for (const { out } of idx.byIn.get(waiting.pop()!) || []) {
      if (seen.has(out) || out === name || !isShown(out)) continue;
      seen.add(out);
      waiting.push(out);
    }
  }
  return seen;
}

/** Jeden przedmiot, który wypada z rozłożenia: ile sztuk z recyklingu w bazie, ile z rozbiórki w rajdzie. */
export interface BreakdownOut {
  item: string;
  recycling?: number;
  salvaging?: number;
}

type Methods = Pick<SourceOpts, "recycling" | "salvaging">;

/**
 * Co daje rozłożenie jednej sztuki `item` (tylko bezpośrednio, jeden krok): wyjścia recyklingu i rozbiórki
 * połączone w jeden wpis na przedmiot, z wyłączonymi rodzajami i ukrytymi przedmiotami pominiętymi. Po nazwie.
 */
export function breakdownOutputs(idx: Index, item: string, opt: Methods, isShown: IsShown): BreakdownOut[] {
  const outputs = new Map<string, BreakdownOut>();
  for (const { type, out } of idx.recFrom.get(item) || []) {
    if (!opt[type]) continue;
    for (const [name, qty] of out) {
      if (name === item || !isShown(name)) continue;
      const output = outputs.get(name) || { item: name };
      output[type] = (output[type] || 0) + qty;
      outputs.set(name, output);
    }
  }
  return [...outputs.values()].sort((a, b) => a.item.localeCompare(b.item));
}

/**
 * Najwydajniejszy przedmiot do recyklingu w bazie (najwięcej sztuk z jednej, przy remisie najtańszy), bez tych
 * robionych z samego `name`.
 */
export function bestRecycle(idx: Index, name: string, isShown: IsShown): RecycleEdge | null {
  const usable = (idx.recTo.get(name) || []).filter(({ type, src }) =>
    type === "recycling" && isShown(src) && !isMadeFrom(idx, src, name));
  const price = (src: string): number => idx.ITEMS[src]?.value ?? 1e9;
  const [best] = usable.sort((a, b) => b.qty - a.qty || price(a.src) - price(b.src));
  return best ?? null;
}
