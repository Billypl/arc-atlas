// Szuflada „Moja baza”: posiadane poziomy stołów i blueprinty.
import { BASE_DRAWER } from "../../shared/base-toggle";
import { $, $opt, esc } from "../../shared/dom";
import { bindDrawer, openDrawer } from "../../shared/drawer";
import { icon } from "../../shared/icons";
import { render, renderDrawers } from "../../shared/page";
import { BASE, BASE_BP, saveBase } from "../../shared/settings/base";
import { V, idx } from "../../shared/view";
import { chip } from "./chip";
import { t } from "./texts";
import "./drawers.css";

/* ---------- HTML ---------- */

function levelButton(station: string, level: number): string {
  const none = esc(t("base.level.none"));
  const label = level ? `aria-label="${esc(t("base.level.n", { n: level }))}"` : `aria-label="${none}" title="${none}"`;
  const isOwned = level === (BASE.st[station] || 0);
  return `<button data-st="${esc(station)}" data-lv="${level}" aria-pressed="${isOwned}" ${label}>${level}</button>`;
}

function stationRow([station, max]: [string, number]): string {
  const levels = Array.from({ length: max + 1 }, (_, level) => levelButton(station, level));
  return `<li class="bst"><span class="bn">${esc(station)}</span><span class="seg lv" role="group"`
    + ` aria-label="${esc(t("base.level.aria", { st: station }))}">${levels.join("")}</span></li>`;
}

/** Blueprinty pasujące do filtra: po nazwie albo po tym, co odblokowują. */
function shownBlueprints(): [string, string[]][] {
  const filter = V.bpFilter.trim().toLowerCase();
  const isMatch = (name: string): boolean => name.toLowerCase().includes(filter);
  return [...idx.BLUEPRINTS].filter(([blueprint, unlocks]) => isMatch(blueprint) || unlocks.some(isMatch));
}

const blueprintChip = ([blueprint, unlocks]: [string, string[]]): string => chip({
  attribute: "bp",
  key: blueprint,
  label: blueprint.replace(/ Blueprint$/, ""),
  isOn: BASE_BP.has(blueprint),
  title: t("base.bp.unlocks", { items: unlocks.join(", ") }),
});

function blueprintTools(isEmpty: boolean): string {
  const isFiltered = !!V.bpFilter.trim();
  const field = `<input class="field" id="bpq" type="search" placeholder="${esc(t("base.bpSearch"))}" value="${esc(V.bpFilter)}"`
    + ` aria-label="${esc(t("base.bpSearch.aria"))}">`;
  const disabled = isEmpty ? " disabled" : "";
  const select = isFiltered ? t("base.selectShown") : t("base.selectAll");
  const clear = isFiltered ? t("base.clearShown") : t("base.clearAll");
  return `<div class="bptools"><span class="field-i">${icon("search", 14)}${field}</span>
        <button class="btn sm" id="bpall"${disabled}>${select}</button>`
    + `<button class="btn sm" id="bpnone"${disabled}>${clear}</button></div>`;
}

function stationsGroup(): string {
  const title = `${t("base.stations")} <span class="note">${t("base.stations.note")}</span>`;
  return `<section class="dgrp" aria-labelledby="bst-h"><h3 id="bst-h">${title}</h3>`
    + `<ul class="bsts">${idx.STATIONS.map(stationRow).join("")}</ul></section>`;
}

function blueprintsGroup(): string {
  const shown = shownBlueprints();
  const count = t("base.blueprints.count", { n: BASE_BP.size, total: idx.BLUEPRINTS.size });
  const list = shown.length
    ? `<ul class="chips">${shown.map(blueprintChip).join("")}</ul>`
    : `<p class="empty">${t("base.bp.none", { q: esc(V.bpFilter) })}</p>`;
  return `<section class="dgrp" aria-labelledby="bbp-h"><h3 id="bbp-h">${t("base.blueprints")} <span class="note">${count}</span></h3>
      ${blueprintTools(!shown.length)}${list}</section>`;
}

export function renderBase(): void {
  $("#bcount").textContent = BASE.on ? t("base.onBadge") : "";
  const text = `<b>${t("base.use")}</b><span class="note">${t("base.always")}</span>`;
  $("#bbody").innerHTML = `
    <label class="switch" for="bon"><input type="checkbox" role="switch" id="bon" ${BASE.on ? "checked" : ""}>`
    + `<span class="sw" aria-hidden="true"></span><span class="swt">${text}</span></label>
    ${stationsGroup()}${blueprintsGroup()}`;
}

/* ---------- zdarzenia ---------- */

/** Po zmianie szuflada rysuje się od nowa: fokus wraca na odpowiednik klikniętego przycisku. */
function saveChange(focus: string): void {
  saveBase();
  renderDrawers();
  render();
  $opt(`#bbody ${focus}`)?.focus();
}

function setLevel(station: string, level: number): void {
  if (level) BASE.st[station] = level;
  else delete BASE.st[station];
  saveChange(`[data-st="${CSS.escape(station)}"][data-lv="${level}"]`);
}

function toggleBlueprint(blueprint: string): void {
  if (!BASE_BP.delete(blueprint)) BASE_BP.add(blueprint);
  saveChange(`[data-bp="${CSS.escape(blueprint)}"]`);
}

/** „Zaznacz” i „odznacz” działają na to, co przepuszcza filtr. */
function setShownBlueprints(isOwned: boolean, focus: string): void {
  for (const [blueprint] of shownBlueprints()) {
    if (isOwned) BASE_BP.add(blueprint);
    else BASE_BP.delete(blueprint);
  }
  saveChange(focus);
}

function onClick(event: MouseEvent): void {
  const button = (event.target as Element).closest<HTMLElement>("[data-st], [data-bp], #bpall, #bpnone");
  if (!button) return;
  const { st: station, lv: level, bp: blueprint } = button.dataset;
  if (station) setLevel(station, Number(level));
  else if (blueprint) toggleBlueprint(blueprint);
  else setShownBlueprints(button.id === "bpall", `#${button.id}`);
}

/** Pisanie w filtrze rysuje szufladę od nowa; kursor zostaje w tym samym miejscu. */
function filterBlueprints(field: HTMLInputElement): void {
  const position = field.selectionStart;
  V.bpFilter = field.value;
  renderBase();
  const next = $<HTMLInputElement>("#bpq");
  next.focus();
  next.setSelectionRange(position, position);
}

export function bindBase(): void {
  const drawer = $(BASE_DRAWER);
  bindDrawer(BASE_DRAWER);
  $("#bbtn").onclick = ({ currentTarget }) => openDrawer(BASE_DRAWER, currentTarget as HTMLElement);
  drawer.addEventListener("click", onClick);
  drawer.addEventListener("change", ({ target }) => {
    const field = target as HTMLInputElement;
    if (field.id !== "bon") return;
    BASE.on = field.checked;
    saveChange("#bon");
  });
  drawer.addEventListener("input", ({ target }) => {
    const field = target as HTMLInputElement;
    if (field.id === "bpq") filterBlueprints(field);
  });
}
