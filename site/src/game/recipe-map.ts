// Mapa wszystkich przepisów: przedmioty, powiązania między nimi i poziom każdego przedmiotu.
import type { Index } from "./data-index";

export type LinkKind = "craft" | "recycling";

export interface MapLink {
  from: string;
  to: string;
  kind: LinkKind;
}

export interface MapItem {
  name: string;
  /** ile powiązań ma przedmiot */
  links: number;
  /** 0: surowiec, n: o jeden więcej niż jego najgłębszy składnik, -1: nadaje się tylko do recyklingu */
  tier: number;
}

export interface RecipeMap {
  items: MapItem[];
  links: MapLink[];
}

type IsShown = (name: string) => boolean;

/** Powiązania widocznych przedmiotów, każde raz. */
function linksOf(idx: Index, isShown: IsShown, hasRecycling: boolean): MapLink[] {
  const links = new Map<string, MapLink>();
  const add = (from: string, to: string, kind: LinkKind): void => {
    const key = `${from}>${to}>${kind}`;
    if (from !== to && isShown(from) && isShown(to) && !links.has(key)) links.set(key, { from, to, kind });
  };
  for (const recipe of idx.D.recipes) {
    for (const [ingredient] of recipe.in) add(ingredient, recipe.out, "craft");
  }
  if (!hasRecycling) return [...links.values()];
  for (const { in: item, out, type } of idx.D.recycle) {
    if (type !== "recycling") continue;
    for (const [output] of out) add(item, output, "recycling");
  }
  return [...links.values()];
}

/** Poziomy craftowania; przepisy potrafią zataczać koło, więc przedmiot z drogi liczy się jak surowiec. */
function craftTiers(idx: Index, isShown: IsShown): (name: string) => number {
  const known = new Map<string, number>();
  const tierOf = (name: string, path: Set<string>): number => {
    if (known.has(name)) return known.get(name)!;
    const recipes = idx.byOut.get(name) || [];
    if (!recipes.length || path.has(name)) return 0;
    path.add(name);
    let tier = 1;
    for (const [ingredient] of recipes.flatMap(recipe => recipe.in)) {
      if (isShown(ingredient) && ingredient !== name) tier = Math.max(tier, tierOf(ingredient, path) + 1);
    }
    path.delete(name);
    known.set(name, tier);
    return tier;
  };
  return name => tierOf(name, new Set());
}

export function recipeMap(idx: Index, isShown: IsShown, hasRecycling: boolean): RecipeMap {
  const links = linksOf(idx, isShown, hasRecycling);
  const ingredients = new Set(links.filter(({ kind }) => kind === "craft").map(({ from }) => from));
  const craftTier = craftTiers(idx, isShown);
  const tierOf = (name: string): number => {
    if (idx.byOut.has(name)) return craftTier(name);
    return ingredients.has(name) ? 0 : -1;
  };
  const counts = new Map<string, number>();
  for (const name of links.flatMap(({ from, to }) => [from, to])) counts.set(name, (counts.get(name) ?? 0) + 1);
  return { items: [...counts].map(([name, links]) => ({ name, links, tier: tierOf(name) })), links };
}
