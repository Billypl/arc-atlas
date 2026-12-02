// „Moja baza”: posiadane poziomy stołów i blueprinty. Bez DOM i bez localStorage (stan podaje wywołujący).
import type { Index } from "../data/index";
import type { Qty, Recipe } from "../data/types";
import { FREE_ST, push, stParse } from "../data/util";
import type { Craft } from "./calc";

/** st: {stół: posiadany poziom}, bp: posiadane blueprinty, on: czy uwzględniać je w przepisach. */
export interface BaseState {
  on: boolean;
  st: Record<string, number>;
  bp: string[];
}

/** Czego brakuje do przepisu. */
export interface Lack {
  /** „Gunsmith 3” albo null */
  st: string | null;
  /** nazwa blueprintu albo null */
  bp: string | null;
}

export const stOk = (base: BaseState, s: string): boolean => {
  const [n, l] = stParse(s);
  return FREE_ST.has(n) || (base.st[n] || 0) >= l;
};

// Czego brakuje do przepisu; null, gdy zrobisz go teraz albo baza jest wyłączona.
// Przy kilku stołach do wyboru brakujący to ten, do którego najbliżej (najmniej poziomów do ulepszenia).
export function lack(r: Recipe, base: BaseState, owned: ReadonlySet<string>): Lack | null {
  if (!base.on) return null;
  let st: string | null = null;
  if (r.stations.length && !r.stations.some(s => stOk(base, s))) {
    const gap = ([n, l]: [string, number]) => l - (base.st[n] || 0);
    st = r.stations.map(stParse).sort((a, b) => gap(a) - gap(b))[0].join(" ");
  }
  const bp = r.blueprint && !owned.has(r.blueprint) ? r.blueprint : null;
  return st || bp ? { st, bp } : null;
}

/** Materiały ulepszeń stołu n z posiadanego poziomu do poziomu lv: [[przedmiot, ile]]. */
export function upgradeCost(idx: Pick<Index, "D">, base: BaseState, n: string, lv: number): Qty[] {
  const have = base.st[n] || 0, m = new Map<string, number>();
  for (const u of idx.D.upgrades) if (u.station === n && u.level > have && u.level <= lv) m.set(u.item, (m.get(u.item) || 0) + u.qty);
  return [...m];
}

export interface StationLack {
  lv: number;
  items: string[];
}

/** Co odblokować, żeby zrobić całą listę: brakujące poziomy stołów (najwyższy potrzebny) i blueprinty. */
export function calcLacks(crafts: Craft[], base: BaseState, owned: ReadonlySet<string>): { st: Map<string, StationLack>; bps: Map<string, string[]> } {
  const st = new Map<string, StationLack>(), bps = new Map<string, string[]>();
  for (const c of crafts) {
    const L = c.k ? lack(c.r, base, owned) : null; if (!L) continue;
    if (L.st) { const [n, l] = stParse(L.st); const e = st.get(n) || { lv: 0, items: [] }; e.lv = Math.max(e.lv, l); e.items.push(c.n); st.set(n, e); }
    if (L.bp) push(bps, L.bp, c.n);
  }
  return { st, bps };
}

/** Najbliższe ulepszenie stołu: z poziomu from na to, z jego materiałami. */
export interface NextUpgrade {
  station: string;
  from: number;
  to: number;
  max: number;
  cost: Qty[];
}

/** Dla każdego stołu poniżej maksymalnego poziomu: materiały na następny poziom (kolejność jak w idx.STATIONS). */
export function nextUpgrades(idx: Pick<Index, "D" | "STATIONS">, base: BaseState): NextUpgrade[] {
  const out: NextUpgrade[] = [];
  for (const [n, max] of idx.STATIONS) {
    const from = base.st[n] || 0;
    if (from >= max) continue;
    out.push({ station: n, from, to: from + 1, max, cost: upgradeCost(idx, base, n, from + 1) });
  }
  return out;
}
