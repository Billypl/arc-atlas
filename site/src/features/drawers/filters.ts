// Szuflada „Filtry”: kategorie przedmiotów, które widać w wyszukiwarce, drzewach, rankingach i grafach.
import { groupBy } from "../../game/collections";
import { categories, categoriesChanged } from "../../shared/categories";
import { $, $opt } from "../../shared/dom";
import { bindDrawer, openDrawer } from "../../shared/drawer";
import { typeOf } from "../../shared/items";
import { LONE_KEY, hidden } from "../../shared/settings/hidden";
import { idx } from "../../shared/view";
import { chip } from "./chip";
import { t, tn } from "./texts";
import "./drawers.css";

const typeLabel = (type: string): string => type === "Other" ? t("filters.other") : type;

function group(id: string, title: string, chips: string[]): string {
  return `<section class="dgrp" aria-labelledby="${id}"><h3 id="${id}">${title}</h3><ul class="chips">${chips.join("")}</ul></section>`;
}

function tools(): string {
  const all = categories();
  const shown = all.filter(category => !hidden.has(category)).length;
  const state = hidden.size ? tn("filters.shownOf", shown, { total: all.length }) : t("filters.allShown");
  return `<div class="bptools"><span class="fstate">${state}</span>
      <button class="btn sm" id="freset"${hidden.size ? "" : " disabled"}>${t("filters.showAll")}</button>`
    + `<button class="btn sm" id="fnone"${shown ? "" : " disabled"}>${t("filters.hideAll")}</button></div>`;
}

export function renderFilters(): void {
  const types = [...groupBy(idx.NAMES, typeOf)].sort(([a, x], [b, y]) => y.length - x.length || a.localeCompare(b));
  const typeChips = types.map(([type, { length: count }]) =>
    chip({ attribute: "type", key: type, label: typeLabel(type), isOn: !hidden.has(type), count }));
  const loneChip = chip({
    attribute: "type",
    key: LONE_KEY,
    label: t("filters.lone"),
    isOn: !hidden.has(LONE_KEY),
    title: t("filters.lone.title"),
    count: idx.LONE.size,
  });
  $("#fbody").innerHTML = `<p class="note">${t("filters.note")}</p>${tools()}
    ${group("fcat-h", t("filters.cats"), typeChips)}${group("flone-h", t("filters.searchOnly"), [loneChip])}`;
  $("#fcount").textContent = hidden.size ? tn("filters.hiddenCount", hidden.size) : "";
}

/** Po przerysowaniu fokus wraca na podany przycisk: „pokaż wszystko” i „ukryj wszystko” gasną po użyciu. */
function change(apply: () => void, focus: string): void {
  apply();
  categoriesChanged();
  $opt(`#fbody ${focus}`)?.focus();
}

function toggle(category: string): void {
  if (!hidden.delete(category)) hidden.add(category);
}

export function bindFilters(): void {
  bindDrawer("#fdrawer");
  $("#fbtn").onclick = ({ currentTarget }) => openDrawer("#fdrawer", currentTarget as HTMLElement);
  $("#fbody").addEventListener("click", ({ target }) => {
    const button = (target as Element).closest<HTMLElement>("[data-type], #freset, #fnone");
    if (!button) return;
    const { type } = button.dataset;
    if (type) change(() => toggle(type), `[data-type="${CSS.escape(type)}"]`);
    else if (button.id === "freset") change(() => hidden.clear(), "#fnone");
    else change(() => categories().forEach(category => hidden.add(category)), "#freset");
  });
}
