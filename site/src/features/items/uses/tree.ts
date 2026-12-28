// Drzewo zastosowań: co powstaje z przedmiotu, co z tego i tak dalej. Zwinięte gałęzie dorysowują się po rozwinięciu.
import type { Recipe } from "../../../game/types";
import { bp, needBadges, stations } from "../../../shared/badges";
import { $, esc } from "../../../shared/dom";
import { icon } from "../../../shared/icons";
import { desc, lack, vis } from "../../../shared/items";
import { link } from "../../../shared/links";
import { markText } from "../../../shared/match";
import { BASE } from "../../../shared/settings/base";
import { opt } from "../../../shared/settings/options";
import { idx } from "../../../shared/view";
import { t } from "../texts";
import { quantityCells, type Factor } from "./quantity";

/** Tyle wierszy rysuje się naraz; dalsze gałęzie czekają na rozwinięcie. */
export const USUAL_ROWS = 1500;

interface Use {
  recipe: Recipe;
  /** ile sztuk składnika na jedną sztukę wyniku */
  per: number;
}

/** Miejsce w drzewie: co jest nad tą gałęzią. */
interface Place {
  factors: Factor[];
  /** 1: bezpośrednie zastosowania */
  depth: number;
  /** przedmioty nad gałęzią, razem z jej początkiem (przepisy potrafią zataczać koło) */
  path: Set<string>;
}

/** „Tylko to, co zrobisz teraz”: z włączoną bazą bez przepisów, na które brakuje stołu albo blueprintu. */
export const isNowOnly = (): boolean => BASE.on && !!opt.nowOnly;

function usesOf(item: string, path: Set<string>): Use[] {
  const isNow = isNowOnly();
  const recipes = (idx.byIn.get(item) || []).filter(recipe =>
    !path.has(recipe.out) && vis(recipe.out) && !(isNow && lack(recipe)));
  return recipes.map(recipe => {
    const [, qty] = recipe.in.find(([name]) => name === item)!;
    return { recipe, per: qty / recipe.qty };
  }).sort((a, b) => a.recipe.out.localeCompare(b.recipe.out));
}

/** Czy filtr pasuje do przedmiotu albo czegoś dalej w jego łańcuchu. */
export function hasMatch(item: string, filter: string): boolean {
  const isMatch = (name: string): boolean => name.toLowerCase().includes(filter);
  return isMatch(item) || [...desc(item)].some(isMatch);
}

/** Bezpośrednie zastosowania, które przepuszcza filtr. */
export const directCount = (item: string, filter: string): number =>
  usesOf(item, new Set([item])).filter(({ recipe }) => !filter || hasMatch(recipe.out, filter)).length;

const styleOf = (depth: number): string => `style="--d:${depth - 1}"`;

/** Nazwa z zaznaczonym fragmentem, który pasuje do filtra. */
function nameLink(name: string, filter: string): string {
  const plain = `<span class="nm">${esc(name)}</span>`;
  return link(name, `title="${esc(name)}"`).replace(plain, `<span class="nm">${markText(name, filter)}</span>`);
}

/**
 * Uwagi w jednej linii: blueprint pierwszy (nigdy nie znika, najwyżej się skraca), plakietki, „N dalej”. Co się nie
 * mieści, zostaje w podpowiedzi komórki.
 */
function notes(recipe: Recipe, further: string): string {
  const html = `${bp(recipe)}${needBadges(recipe.out)}${further}`;
  const said = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return `<span class="uc-g"${said ? ` title="${esc(said)}"` : ""}>${html}</span>`;
}

function stationCell(recipe: Recipe): string {
  const title = recipe.stations.length ? ` title="${esc(recipe.stations.join(" / "))}"` : "";
  return `<span class="uc-s"${title}>${stations(recipe)}</span>`;
}

export class UsesTree {
  /**
   * filter: małymi literami, pusty pokazuje wszystko; isOpen: które gałęzie są od razu rozwinięte;
   * budget: ile wierszy narysować najwyżej (sprawdzane przed każdą gałęzią).
   */
  constructor(
    private readonly filter: string,
    private readonly isOpen: (name: string, depth: number) => boolean,
    private budget: number,
  ) {}

  list(item: string, place: Place, limit = Infinity): string {
    const { filter } = this;
    const uses = usesOf(item, place.path).filter(({ recipe }) => !filter || hasMatch(recipe.out, filter));
    const shown = uses.slice(0, limit);
    if (!shown.length) return "";
    this.budget -= shown.length;
    return `<ul>${shown.map(use => this.node(use, item, place)).join("")}</ul>`;
  }

  /** Jeden wiersz w siatce: przedmiot (wcięcie drzewa w kolumnie), ile, razem, stół, uwagi. */
  private node({ recipe, per }: Use, parent: string, { factors, depth, path }: Place): string {
    const name = recipe.out;
    const own: Factor[] = [...factors, [per, parent]];
    const further = usesOf(name, path).length;
    const cells = (lead: string, count = ""): string =>
      `<span class="uc-i">${lead}${nameLink(name, this.filter)}</span>${quantityCells(own, recipe.qty)}`
      + `<span class="uc-x">${stationCell(recipe)}${notes(recipe, count)}</span>`;
    if (!further) return `<li><div class="row ur" ${styleOf(depth)}>${cells('<span class="leafpad"></span>')}</div></li>`;
    const inside = { factors: own, depth: depth + 1, path: new Set([...path, name]) };
    const isOpen = this.isOpen(name, depth);
    const inner = isOpen && this.budget > 0 ? this.list(name, inside) : "";
    const row = cells(`<span class="tw">${icon("chevron", 14)}</span>`, `<span class="q">${t("uses.further", { n: further })}</span>`);
    return `<li><details ${isOpen ? "open" : ""} ${branchData(name, inside)} ${inner ? 'data-done="1"' : ""}>`
      + `<summary class="row ur" ${styleOf(depth)}>${row}</summary>${inner}</details></li>`;
  }
}

/* ---------- gałęzie dorysowywane po rozwinięciu ---------- */

/** Miejsce gałęzi zapisane w atrybutach. */
const branchData = (name: string, { factors, depth, path }: Place): string =>
  `data-n="${esc(name)}" data-fx="${esc(JSON.stringify(factors))}" data-depth="${depth - 1}"`
  + ` data-path="${esc(JSON.stringify([...path]))}"`;

function readBranch({ fx, depth, path }: DOMStringMap): Place {
  return {
    factors: JSON.parse(fx!) as Factor[],
    depth: Number(depth) + 1,
    path: new Set(JSON.parse(path!) as string[]),
  };
}

export function bindTreeToggle(): void {
  $("#panel").addEventListener("toggle", ({ target }) => {
    if (!(target instanceof HTMLDetailsElement)) return;
    const { dataset, open } = target;
    if (!open || dataset.done || !dataset.n) return;
    dataset.done = "1";
    const tree = new UsesTree("", () => false, USUAL_ROWS);
    target.insertAdjacentHTML("beforeend", tree.list(dataset.n, readBranch(dataset)));
  }, true);
}
