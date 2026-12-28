// Kalkulator craftingu: rozpisuje listę celów na crafty i surowce (bez DOM i bez localStorage).
import type { Index } from "./data-index";
import type { CalcState } from "./list";
import { recipe } from "./recipe";
import type { Qty, Recipe } from "./types";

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

type RecipeOf = (name: string) => Recipe | null;

const MAX_ALTERNATIVES = 3;

const add = (totals: Map<string, number>, name: string, amount: number): void => {
  totals.set(name, (totals.get(name) || 0) + amount);
};

/** Przedmioty od wyników w dół: każdy dopiero po wszystkim, co go potrzebuje. */
function fromTargetsDown(targets: Qty[], recipeOf: RecipeOf): string[] {
  const order: string[] = [];
  const seen = new Set<string>();
  const visit = (name: string): void => {
    if (seen.has(name)) return;
    seen.add(name);
    for (const [part] of recipeOf(name)?.in ?? []) visit(part);
    order.push(name);
  };
  for (const [name] of targets) visit(name);
  return order.reverse();
}

interface Plan {
  crafts: Craft[];
  raw: Raw[];
  need: Map<string, number>;
}

// Każdy półprodukt w pełnych craftach (przepis dający 3 szt. przy potrzebie 4 to 2 crafty). Przedmioty idą od wyników
// w dół, więc zapotrzebowanie na półprodukt jest już pełne, zanim odejmiemy zapas i policzymy crafty.
function plan({ list, have }: CalcState, recipeOf: RecipeOf): Plan {
  const need = new Map<string, number>();
  const depth = new Map<string, number>();
  for (const [name, qty] of list) {
    add(need, name, qty);
    depth.set(name, 0);
  }
  const crafts: Craft[] = [];
  const raw: Raw[] = [];
  for (const name of fromTargetsDown(list, recipeOf)) {
    const needed = need.get(name);
    if (!needed) continue;
    const own = Math.min(have[name] || 0, needed);
    const line: Line = { n: name, need: needed, own, rest: needed - own, alts: [] };
    const found = recipeOf(name);
    if (!found) {
      raw.push(line);
      continue;
    }
    const times = Math.max(0, Math.ceil(line.rest / found.qty - 1e-9)); // max: bez -0, gdy zapas pokrywa całość
    const level = depth.get(name) || 0;
    crafts.push({ ...line, k: times, made: times * found.qty, r: found, lvl: level });
    for (const [part, qty] of found.in) {
      add(need, part, times * qty);
      depth.set(part, Math.max(depth.get(part) ?? 0, level + 1));
    }
  }
  return { crafts, raw, need };
}

/** Dla przedmiotu: jaka część zapotrzebowania (0–1) bierze się z każdego półproduktu nad nim. */
type Shares = Map<string, Map<string, number>>;

function sharesOf({ crafts, need }: Plan): Shares {
  const shares: Shares = new Map();
  const of = (name: string): Map<string, number> => {
    const known = shares.get(name) ?? new Map<string, number>();
    shares.set(name, known);
    return known;
  };
  for (const craft of crafts) {
    const own = of(craft.n);
    if (craft.lvl > 0) own.set(craft.n, 1);
    if (!craft.k) continue;
    for (const [part, qty] of craft.r.in) {
      const total = need.get(part);
      if (!total) continue;
      const ofPart = of(part);
      for (const [above, share] of own) add(ofPart, above, share * craft.k * qty / total);
    }
  }
  return shares;
}

/**
 * „Albo”: przy 190× Chemicals można napisać „albo 10× Crude Explosives, albo 3× Explosive Compound”. Tylko półprodukty,
 * przez które przechodzi całe zapotrzebowanie, bo „albo” znaczy wtedy naprawdę „zamiast”. Najbliższe pierwsze.
 */
function alternatives({ n: name }: Line, shares: Shares, crafts: Map<string, Craft>): Alt[] {
  const above = [...(shares.get(name) || [])].filter(([other, share]) => other !== name && share > .999);
  const unfinished = above.map(([other]) => crafts.get(other)!).filter(craft => craft.rest > 0);
  const nearest = unfinished.sort((a, b) => b.lvl - a.lvl).slice(0, MAX_ALTERNATIVES);
  return nearest.map(craft => ({ c: craft, f: 1 }));
}

/** Rozpisuje listę. Crafty idą od najgłębszych półproduktów do celów, surowce od tych, których brakuje najwięcej. */
export function calcRun(idx: Index, calc: CalcState, raid: boolean): { crafts: Craft[]; raw: Raw[] } {
  const keep = new Set(calc.keep);
  const planned = plan(calc, name => keep.has(name) ? null : recipe(idx, name, raid));
  const { crafts, raw } = planned;
  const shares = sharesOf(planned);
  const byName = new Map(crafts.map(craft => [craft.n, craft]));
  for (const line of [...crafts, ...raw]) line.alts = alternatives(line, shares, byName);
  raw.sort((a, b) => b.rest - a.rest || b.need - a.need || a.n.localeCompare(b.n));
  return { crafts: crafts.reverse(), raw };
}
