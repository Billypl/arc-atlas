// „Moja baza”: posiadane poziomy stołów i blueprinty. Bez DOM i bez localStorage (stan podaje wywołujący).
import { push } from "./collections";
import type { Craft } from "./crafting";
import type { Index } from "./data-index";
import { FREE_STATIONS, parseStation } from "./stations";
import type { Qty, Recipe } from "./types";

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

/** Ile poziomów brakuje do stołu („Gunsmith 3”); zero albo mniej: stół jest. */
function levelsMissing(base: BaseState, station: string): number {
  const [name, level] = parseStation(station);
  return level - (base.st[name] || 0);
}

export const stOk = (base: BaseState, station: string): boolean =>
  FREE_STATIONS.has(parseStation(station)[0]) || levelsMissing(base, station) <= 0;

// Czego brakuje do przepisu; null, gdy zrobisz go teraz albo baza jest wyłączona.
// Przy kilku stołach do wyboru brakujący to ten, do którego najbliżej (najmniej poziomów do ulepszenia).
export function lack({ stations, blueprint }: Recipe, base: BaseState, owned: ReadonlySet<string>): Lack | null {
  if (!base.on) return null;
  const isStationMissing = stations.length > 0 && !stations.some(station => stOk(base, station));
  const byDistance = [...stations].sort((a, b) => levelsMissing(base, a) - levelsMissing(base, b));
  const st = isStationMissing ? byDistance[0] : null;
  const bp = blueprint && !owned.has(blueprint) ? blueprint : null;
  return st || bp ? { st, bp } : null;
}

/** Materiały ulepszeń stołu z posiadanego poziomu do poziomu `target`: [[przedmiot, ile]]. */
export function upgradeCost(idx: Pick<Index, "D">, base: BaseState, station: string, target: number): Qty[] {
  const owned = base.st[station] || 0;
  const cost = new Map<string, number>();
  for (const upgrade of idx.D.upgrades) {
    const isNeeded = upgrade.station === station && upgrade.level > owned && upgrade.level <= target;
    if (isNeeded) cost.set(upgrade.item, (cost.get(upgrade.item) || 0) + upgrade.qty);
  }
  return [...cost];
}

export interface StationLack {
  lv: number;
  /** do czego jest potrzebny */
  items: string[];
}

/** Co odblokować, żeby zrobić całą listę: brakujące poziomy stołów (najwyższy potrzebny) i blueprinty. */
export interface ListLacks {
  st: Map<string, StationLack>;
  bps: Map<string, string[]>;
}

export function calcLacks(crafts: Craft[], base: BaseState, owned: ReadonlySet<string>): ListLacks {
  const st: ListLacks["st"] = new Map();
  const bps: ListLacks["bps"] = new Map();
  for (const craft of crafts) {
    const missing = craft.k ? lack(craft.r, base, owned) : null;
    if (missing?.st) {
      const [name, level] = parseStation(missing.st);
      const known = st.get(name) || { lv: 0, items: [] };
      st.set(name, { lv: Math.max(known.lv, level), items: [...known.items, craft.n] });
    }
    if (missing?.bp) push(bps, missing.bp, craft.n);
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
  const unfinished = idx.STATIONS.filter(([station, max]) => (base.st[station] || 0) < max);
  return unfinished.map(([station, max]) => {
    const from = base.st[station] || 0;
    const to = from + 1;
    return { station, from, to, max, cost: upgradeCost(idx, base, station, to) };
  });
}
