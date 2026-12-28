/*
 * Nagłówek przedmiotu w kolejności, w jakiej gracz czyta stronę: nazwa i znaczek, werdykt (sprzedać czy rozłożyć),
 * do czego trzeba go zachować, a pod spodem fakty.
 */
import { addToList } from "../../../shared/add-to-list";
import { $, $opt, esc } from "../../../shared/dom";
import { fmt } from "../../../shared/format";
import { icon } from "../../../shared/icons";
import { wikiUrl } from "../../../shared/links";
import { rarityText } from "../../../shared/rarity";
import { typeHash } from "../../../shared/route";
import { stamp } from "../../../shared/stamp";
import { V, idx } from "../../../shared/view";
import { SEPARATOR } from "../separator";
import { t } from "../texts";
import { facts } from "./facts";
import { keepBlock, needsOf } from "./keep";
import { verdictBand } from "./verdict-band";
import "../items.css";

/** Dłuższa nazwa dostaje mniejszy krój. */
const LONG_NAME = 22;

function crumbs(item: string): string {
  const type = idx.ITEMS[item]?.type;
  return `<nav class="crumb cap" aria-label="${esc(t("crumb.aria"))}"><a href="#items">${t("crumb.items")}</a>`
    + `<span aria-hidden="true">/</span><a href="#${typeHash(type || "Other")}">${esc(type || t("filters.other"))}</a></nav>`;
}

function meta(item: string): string {
  const { type, weight, stack, rp } = idx.ITEMS[item] || {};
  const parts = [rarityText(item)];
  if (type) parts.push(`<span>${esc(type)}</span>`);
  if (weight != null) parts.push(`<span><b>${fmt(weight)}</b> kg</span>`);
  if (stack != null) parts.push(`<span>${t("head.stack", { v: `<b>${stack}</b>` })}</span>`);
  if (rp) parts.push(`<span>${t("head.rp", { v: `<b>${fmt(rp)}</b>` })}</span>`);
  return `<p class="meta">${parts.join(SEPARATOR)}</p>`;
}

function actions(item: string): string {
  const add = idx.byOut.has(item)
    ? `<button class="btn pri" id="addlist">${icon("plus", 14)}${t("head.addCalc")}</button>`
    : "";
  const wiki = `${t("head.wiki")}${icon("external", 14)}`;
  return `<div class="acts">${add}<a class="btn" href="${wikiUrl(item)}" target="_blank" rel="noopener">${wiki}</a></div>`;
}

export function renderHead(): void {
  const item = V.cur;
  const needs = needsOf(item);
  const isLong = item.length > LONG_NAME;
  $("#head").innerHTML = `${crumbs(item)}
    <div class="ihead">
      ${stamp(item, "hd")}
      <div><h1${isLong ? ' class="long"' : ""}>${esc(item)}</h1>${meta(item)}</div>
      ${actions(item)}
    </div>
    ${verdictBand(item, needs.length)}
    <div class="irow${needs.length ? " has-keep" : ""}">${facts(item)}${keepBlock(needs)}</div>`;
  document.title = `${item} · ARC Raiders Crafting Atlas`;
  bindHead(item);
}

function bindHead(item: string): void {
  const add = $opt("#addlist");
  if (add) add.onclick = () => addToList([[item, 1]], item);
  const more = $opt("#keepmore");
  if (!more) return;
  more.onclick = () => {
    V.keepAll = !V.keepAll;
    renderHead();
    $("#keepmore").focus();
  };
}
