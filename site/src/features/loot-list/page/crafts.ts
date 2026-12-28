// Kolejność craftu: od składników do gotowych przedmiotów.
import type { Craft } from "../../../game/crafting";
import { bp, stations } from "../../../shared/badges";
import { esc } from "../../../shared/dom";
import { fmt } from "../../../shared/format";
import { link } from "../../../shared/links";
import { t } from "../texts";
import { ownedField } from "../album";
import { alternatives } from "./alternatives";

/** Głębsze poziomy nie wcinają się już dalej. */
const MAX_INDENT = 6;
const INDENT_PX = 14;

/** Co odejmuje zapas i ile zostanie, gdy przepis daje po kilka sztuk. */
function notes({ need, own, rest, made, r: recipe, k: times }: Craft): string[] {
  const list: string[] = [];
  if (own && rest) list.push(t("calc.order.needHave", { need: fmt(need), own: fmt(own) }));
  if (own && !rest) list.push(t("calc.order.haveAll", { need: fmt(need) }));
  if (made > rest) list.push(t("calc.order.surplus", { made, rest: fmt(rest), extra: fmt(made - rest) }));
  else if (recipe.qty > 1 && times) list.push(t("calc.order.yields", { made }));
  return list;
}

function nameCell(craft: Craft): string {
  const said = notes(craft);
  const surplus = said.length ? `<div class="surplus">${said.join(" · ")}</div>` : "";
  const indent = Math.min(craft.lvl, MAX_INDENT) * INDENT_PX;
  return `<td><div style="padding-left:${indent}px">${link(craft.n)} ${bp(craft.r)}${surplus}`
    + `${craft.k ? alternatives(craft, false) : ""}</div></td>`;
}

/** Cele nie mają pola „mam” ani „zdobędę gotowe”: ich ilość ustawia się wyżej. */
function row(craft: Craft): string {
  const { n: name, k: times, need, lvl, r: recipe } = craft;
  const readyMade = `<button class="btn sm" data-keep="${esc(name)}" title="${esc(t("calc.keep.title"))}">${t("calc.keep")}</button>`;
  return `<tr class="${times ? "" : "done"}"><td class="num"><b>${times}×</b></td>${nameCell(craft)}`
    + `<td class="num">${lvl ? ownedField(name, need, "have") : ""}</td><td>${stations(recipe)}</td>`
    + `<td class="act">${lvl ? readyMade : ""}</td></tr>`;
}

export function craftsTable(crafts: Craft[]): string {
  const head = `<tr><th class="num">${t("th.crafts")}</th><th>${t("th.item")}</th><th class="num">${t("th.have")}</th>`
    + `<th>${t("th.station")}</th><th></th></tr>`;
  const table = `<table class="ctbl crafts"><thead>${head}</thead><tbody>${crafts.map(row).join("")}</tbody></table>`;
  return `<section class="blk"><h2>${t("calc.order")} <span class="note">${t("calc.order.note")}</span></h2>`
    + `<div class="tblwrap">${table}</div></section>`;
}
