// Cele: co i ile chcesz zrobić.
import { removeTarget } from "../../../game/list";
import type { Qty } from "../../../game/types";
import { bp, stations } from "../../../shared/badges";
import { $opt, esc } from "../../../shared/dom";
import { icon } from "../../../shared/icons";
import { recipe as recipeOf } from "../../../shared/items";
import { link } from "../../../shared/links";
import { CALC } from "../../../shared/settings/list";
import { t } from "../texts";
import { saveList, undoable } from "../undo";

/** Pole z ilością i przyciskami − i +. */
function quantity(name: string, qty: number, index: number): string {
  const step = (by: number, label: string, sign: "minus" | "plus"): string =>
    `<button data-step="${index}" data-d="${by}" aria-label="${esc(label)}">${icon(sign, 14)}</button>`;
  const field = `<input type="number" inputmode="numeric" min="1" step="1" value="${qty}" data-qty="${index}"`
    + ` aria-label="${esc(t("calc.qty.aria", { item: name }))}">`;
  return `<span class="cqty">${step(-1, t("calc.less"), "minus")}${field}${step(1, t("calc.more"), "plus")}</span>`;
}

function row([name, qty]: Qty, index: number): string {
  const recipe = recipeOf(name);
  const remove = `<button class="btn sm ghost" data-del="${index}" aria-label="${esc(t("calc.remove.aria", { item: name }))}">`
    + `${t("calc.remove")}</button>`;
  return `<tr><td>${link(name)} ${recipe ? bp(recipe) : ""}</td><td>${quantity(name, qty, index)}</td>`
    + `<td>${recipe ? stations(recipe) : ""}</td><td class="act">${remove}</td></tr>`;
}

export function targetsTable(): string {
  const head = `<tr><th>${t("th.item")}</th><th>${t("th.howMany")}</th><th>${t("th.station")}</th><th></th></tr>`;
  const table = `<table class="ctbl ttbl"><thead>${head}</thead><tbody>${CALC.list.map(row).join("")}</tbody></table>`;
  return `<section class="blk"><h2>${t("calc.targets")}</h2><div class="tblwrap">${table}</div></section>`;
}

function remove(index: number): void {
  const target = CALC.list[index];
  if (!target) return;
  undoable(t("toast.removed", { item: `<b>${esc(target[0])}</b>` }), calc => {
    removeTarget(calc, index);
  });
  // fokus na „usuń” w wierszu, który wskoczył na to miejsce (albo w poprzednim), a w pustej Liście na polu dodawania
  const next = $opt(`[data-del="${Math.min(index, CALC.list.length - 1)}"]`) || $opt("#cq");
  next?.focus();
}

export function bindTargets(panel: HTMLElement): void {
  for (const button of panel.querySelectorAll<HTMLElement>("[data-step]")) {
    button.onclick = () => {
      const target = CALC.list[Number(button.dataset.step)];
      target[1] = Math.max(1, target[1] + Number(button.dataset.d));
      saveList();
    };
  }
  for (const field of panel.querySelectorAll<HTMLInputElement>("[data-qty]")) {
    field.onchange = () => {
      const qty = Math.round(Number(field.value));
      if (qty >= 1) CALC.list[Number(field.dataset.qty)][1] = qty;
      saveList();
    };
  }
  for (const button of panel.querySelectorAll<HTMLElement>("[data-del]")) {
    button.onclick = () => remove(Number(button.dataset.del));
  }
}
