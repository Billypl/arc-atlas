// Sekcja „Crafting”: przepisy na przedmiot rozpisane do surowców.
import type { Recipe } from "../../../game/types";
import { bp, needBadges, stations } from "../../../shared/badges";
import { esc } from "../../../shared/dom";
import { fmt } from "../../../shared/format";
import { icon } from "../../../shared/icons";
import { recipe as recipeOf, vis } from "../../../shared/items";
import { link } from "../../../shared/links";
import { V, idx } from "../../../shared/view";
import { t } from "../texts";

/** Głębiej drzewo się nie rozwija. */
const MAX_DEPTH = 7;

const quantity = (needed: number): string => `<span class="q"><b>${fmt(needed)}×</b></span>`;

/** Drzewo składników; po drodze sumuje surowce, na których się kończy. */
class IngredientTree {
  readonly totals = new Map<string, number>();

  /** needed: ile składnika trzeba tutaj, z ilości w przepisie; path: przedmioty nad tą gałęzią (przepisy potrafią zataczać koło). */
  list({ in: ingredients }: Recipe, needed: (qty: number) => number, path: Set<string>): string {
    const shown = ingredients.filter(([name]) => vis(name));
    return `<ul>${shown.map(([name, qty]) => this.node(name, needed(qty), path)).join("")}</ul>`;
  }

  private node(name: string, needed: number, path: Set<string>): string {
    const recipe = recipeOf(name);
    if (!recipe || path.has(name) || path.size > MAX_DEPTH) return this.leaf(name, needed);
    const made = recipe.qty > 1 ? t("craft.yields", { n: recipe.qty }) : "";
    const station = `<span class="st">${t("craft.at", { st: recipe.stations.map(esc).join(" / ") })}${made}</span>`;
    const summary = `<span class="tw">${icon("chevron", 14)}</span>${quantity(needed)}${link(name)} ${station} ${bp(recipe)}`;
    const kids = this.list(recipe, qty => needed * qty / recipe.qty, new Set([...path, name]));
    return `<li><details open><summary class="row">${summary}</summary>${kids}</details></li>`;
  }

  private leaf(name: string, needed: number): string {
    this.totals.set(name, (this.totals.get(name) || 0) + needed);
    const row = `<span class="leafpad"></span>${quantity(needed)}${link(name)} ${needBadges(name)}`;
    return `<li><div class="row">${row}</div></li>`;
  }
}

function heading(recipe: Recipe, title: string): string {
  const notes = [
    recipe.qty > 1 ? t("craft.yieldsNote", { n: recipe.qty }) : "",
    recipe.skill ? t("craft.requires", { skill: esc(recipe.skill) }) : "",
  ].filter(Boolean);
  return `<h4>${title}${stations(recipe)}${bp(recipe)}${notes.map(note => `<span class="note">${note}</span>`).join("")}</h4>`;
}

function card(recipe: Recipe, title: string): string {
  const tree = new IngredientTree();
  const html = tree.list(recipe, qty => qty / recipe.qty, new Set([V.cur]));
  // przy samych surowcach suma powtarzałaby drzewo
  const isDeep = recipe.in.some(([name]) => idx.byOut.has(name));
  const totals = [...tree.totals].map(([name, qty]) => `<span class="tq"><b>${fmt(qty)}×</b>${link(name)}</span>`);
  const sum = isDeep ? `<div class="totals"><span class="note">${t("craft.totals")}</span>${totals.join("")}</div>` : "";
  return `<section class="blk">${heading(recipe, title)}<div class="tree">${html}</div>${sum}</section>`;
}

export function craftSection(): string {
  const recipes = idx.byOut.get(V.cur) || [];
  const item = `<b>${esc(V.cur)}</b>`;
  if (!recipes.length) {
    return `<div class="sec"><h3>${t("craft.title")}</h3><p class="empty">${t("craft.none", { item })}</p></div>`;
  }
  const titleOf = (index: number): string => recipes.length > 1 ? t("craft.recipeN", { n: index + 1 }) : t("craft.recipe");
  const cards = recipes.map((recipe, index) => card(recipe, titleOf(index)));
  return `<div class="sec"><h3>${t("craft.title")}</h3><p class="sub">${t("craft.sub", { item })}</p>`
    + `<div class="recipes">${cards.join("")}</div></div>`;
}
