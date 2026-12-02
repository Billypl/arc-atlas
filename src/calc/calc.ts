// Kalkulator craftingu: rozpisuje listę celów na crafty i surowce (bez DOM i bez localStorage).
import type { Index, RecycleEdge } from "../data/index";
import type { Qty, Recipe } from "../data/types";
import { recipe } from "./recipe";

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

/** „Albo”: półprodukt wyżej, który w całości zastępuje dany przedmiot. */
export interface Alt {
  c: Craft;
  f: number;
}

interface Line {
  n: string;
  /** potrzeba łącznie */
  need: number;
  /** z tego masz */
  own: number;
  /** need - own */
  rest: number;
  alts: Alt[];
}

/** Przedmiot do zdobycia (surowiec albo „zdobędę gotowe”). */
export type Raw = Line;

export interface Craft extends Line {
  /** ile craftów */
  k: number;
  /** ile sztuk dadzą (k * r.qty) */
  made: number;
  r: Recipe;
  /** odległość od celu (cele = 0) */
  lvl: number;
}

export function calcAdd(calc: CalcState, n: string, q: number): void {
  const row = calc.list.find(x => x[0] === n);
  if (row) row[1] += q; else calc.list.push([n, q]);
}

// Rozpisuje listę: każdy półprodukt w pełnych craftach (przepis dający 3 szt. przy potrzebie 4 to 2 crafty).
// Przedmioty idą od wyników w dół (porządek topologiczny), więc zapotrzebowanie na półprodukt jest już pełne,
// zanim odejmiemy zapas i policzymy crafty. Poziom to odległość od celu (cele = 0), do wcięć w tabeli.
export function calcRun(idx: Index, calc: CalcState, raid: boolean): { crafts: Craft[]; raw: Raw[] } {
  const keep = new Set(calc.keep), have = calc.have;
  const rec = (n: string) => keep.has(n) ? null : recipe(idx, n, raid);
  const order: string[] = [], state = new Map<string, number>();
  const visit = (n: string) => {
    if (state.has(n)) return;
    state.set(n, 1);
    const r = rec(n); if (r) for (const [m] of r.in) visit(m);
    order.push(n);
  };
  for (const [n] of calc.list) visit(n);
  order.reverse();
  const need = new Map<string, number>(), lvl = new Map<string, number>();
  for (const [n, q] of calc.list) { need.set(n, (need.get(n) || 0) + q); lvl.set(n, 0); }
  const crafts: Craft[] = [], raw: Raw[] = [];
  for (const n of order) {
    const q = need.get(n); if (!q) continue;
    const own = Math.min(have[n] || 0, q), rest = q - own;
    const r = rec(n);
    if (!r) { raw.push({ n, need: q, own, rest, alts: [] }); continue; }
    const k = Math.max(0, Math.ceil(rest / r.qty - 1e-9)); // max: bez -0, gdy zapas pokrywa całość
    crafts.push({ n, need: q, own, rest, k, made: k * r.qty, r, lvl: lvl.get(n) || 0, alts: [] });
    for (const [m, c] of r.in) {
      need.set(m, (need.get(m) || 0) + k * c);
      lvl.set(m, Math.max(lvl.get(m) ?? 0, (lvl.get(n) || 0) + 1));
    }
  }
  // Jaka część zapotrzebowania na przedmiot bierze się z każdego półproduktu nad nim (share[x][a] = 0..1).
  // Dzięki temu przy 190× Chemicals można napisać „albo 10× Crude Explosives, albo 3× Explosive Compound”.
  const byName = new Map(crafts.map(c => [c.n, c])), share = new Map<string, Map<string, number>>();
  for (const c of crafts) {
    const sc = share.get(c.n) || new Map<string, number>();
    if (c.lvl > 0) sc.set(c.n, 1);
    share.set(c.n, sc);
    if (!c.k) continue;
    for (const [m, cnt] of c.r.in) {
      const total = need.get(m); if (!total) continue;
      const sm = share.get(m) || new Map<string, number>(); share.set(m, sm);
      for (const [a, f] of sc) sm.set(a, (sm.get(a) || 0) + f * c.k * cnt / total);
    }
  }
  // Tylko półprodukty, przez które przechodzi całe zapotrzebowanie: „albo” znaczy wtedy naprawdę „zamiast”.
  // Najbliższe pierwsze, najwyżej trzy.
  const altsOf = (x: Line): Alt[] => [...(share.get(x.n) || [])].filter(([a, f]) => a !== x.n && f > .999 && byName.get(a)!.rest > 0)
    .map(([a]) => ({ c: byName.get(a)!, f: 1 })).sort((p, q) => q.c.lvl - p.c.lvl).slice(0, 3);
  for (const x of [...crafts, ...raw]) x.alts = altsOf(x);
  raw.sort((a, b) => b.rest - a.rest || b.need - a.need || a.n.localeCompare(b.n));
  return { crafts: crafts.reverse(), raw };
}

// Najwydajniejszy przedmiot do recyklingu w bazie (najwięcej sztuk z jednej), bez tych robionych z samego n.
// `shown`: czy przedmiot nie jest ukryty filtrem kategorii.
export function bestRecycle(idx: Index, n: string, shown: (n: string) => boolean): RecycleEdge | null {
  let best: RecycleEdge | null = null;
  for (const e of idx.recTo.get(n) || []) {
    if (e.type !== "recycling" || !shown(e.src)) continue;
    if ((idx.byOut.get(e.src) || []).some(r => r.in.some(([m]) => m === n))) continue;
    if (!best || e.qty > best.qty || (e.qty === best.qty && (idx.ITEMS[e.src]?.value ?? 1e9) < (idx.ITEMS[best.src]?.value ?? 1e9))) best = e;
  }
  return best;
}
