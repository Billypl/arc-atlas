// Strona jednej maszyny (#arc-<id>): części z HP, model i łup.
import { roleOf, unbreakable } from "../../game/machine-parts";
import type { Enemy } from "../../game/machine-types";
import { help } from "../../shared/disclosure";
import { $, $opt, esc } from "../../shared/dom";
import { enemies, enemyName, hpText, loadEnemies } from "../../shared/encounters/enemies";
import { lootList } from "../../shared/encounters/loot-list";
import { machineNav } from "../../shared/encounters/side-lists";
import { bindGun, gunPicker, paintKill } from "../../shared/encounters/weapon-picker";
import { loadFailed, loading } from "../../shared/load-state";
import { scrollSide } from "../../shared/side-nav";
import { V, idx } from "../../shared/view";
import { hasModel } from "../../shared/viewer/files";
import { showModel, stageHtml } from "../../shared/viewer/stage";
import { attacks } from "./attacks";
import { Highlight } from "./highlight";
import { swatch, toneOf } from "./part-name";
import { partsTable } from "./parts-table";
import { t } from "./texts";
import { weakParts } from "./weak-parts";
import "./machines.css";

const LEGEND = ["weak", "crit", "armor", "body"] as const;

function current(): Enemy {
  const all = enemies!.enemies;
  return all.find(({ id }) => id === V.arc) ?? all.find(({ id }) => id === "bastion") ?? all[0];
}

function heading(enemy: Enemy): string {
  const label = unbreakable(enemy) ? t("arc.hp.never") : t("arc.hp");
  const hp = enemy.hp === undefined ? "" : `<p class="arc-hp"><b>${hpText(enemy)}</b> <span>${label}</span></p>`;
  return `<header class="arc-h"><h1>${esc(enemyName(enemy))}</h1>${hp}</header>`;
}

function modelView(enemy: Enemy): string {
  const weakOnly = weakParts(enemy).size
    ? `<button class="btn sm" id="arc-weak" aria-pressed="false">${t("arc.onlyWeak")}</button>`
    : `<span class="note">${t("arc.noWeak")}</span>`;
  const legend = LEGEND.map(tone => `<span>${swatch(tone)}${t(`arc.leg.${tone}`)}</span>`).join("");
  return `<div class="arc-view">
      ${stageHtml()}
      <div class="arc-bar">${weakOnly}<button class="btn sm ghost" id="arc-reset">${t("arc.reset")}</button></div>
      <p class="legend arc-leg">${legend}</p>
    </div>`;
}

export function renderMachine(): string {
  if (!enemies) return loading();
  const enemy = current();
  const isShown = hasModel(enemy.id);
  const loot = idx.D.arcs?.find(({ id }) => id === enemy.id)?.loot ?? [];
  return `<div class="arcs">
    ${machineNav(enemy.id)}
    <div class="arc-main">
      ${heading(enemy)}
      <div class="${isShown ? "arc-cols" : "arc-plain"}">
        ${isShown ? modelView(enemy) : ""}
        <div class="arc-data">
          ${gunPicker()}
          ${partsTable(enemy, isShown)}
          ${attacks(enemy)}
          ${lootList(loot)}
          ${help("arcs", t("arc.line", { v: esc(enemies.version) }), t("arc.how"))}
        </div>
      </div>
    </div></div>`;
}

function bindTable(enemy: Enemy, highlight: Highlight): void {
  const rows = document.querySelectorAll<HTMLElement>(".arc-t tr[data-part]");
  for (const row of rows) {
    const part = Number(row.dataset.part);
    row.onpointerenter = () => highlight.point(part);
    row.onpointerleave = () => highlight.point(null);
  }
  for (const button of document.querySelectorAll<HTMLElement>("[data-pick]")) {
    button.onclick = () => highlight.choose(Number(button.dataset.pick));
  }
  // po zmianie broni tylko komórki, żeby nie ruszać modelu
  bindGun(() => {
    for (const row of rows) paintKill(row, enemy.parts[Number(row.dataset.part)]);
    highlight.paintTip(null);
  });
}

function bindModel(enemy: Enemy, highlight: Highlight, redraw: () => void): void {
  const weakOnly = $opt("#arc-weak");
  if (weakOnly) weakOnly.onclick = () => highlight.choose("weak");
  $("#arc-reset").onclick = () => highlight.reset();
  void showModel({
    file: enemy.id,
    name: enemyName(enemy),
    model: enemy.model,
    tones: enemy.parts.map(part => toneOf(roleOf(enemy, part))),
    failed: redraw,
  }, {
    hover: part => highlight.point(part),
    pick: part => highlight.choose(part),
  });
}

export function bindMachine(redraw: () => void): void {
  if (!enemies) {
    loadEnemies().then(() => {
      if (V.view === "arcs") redraw();
    }).catch(loadFailed);
    return;
  }
  const enemy = current();
  const highlight = new Highlight(enemy);
  document.title = `${enemyName(enemy)} · ${t("arc.title")} · ARC Raiders Crafting Atlas`;
  scrollSide();
  bindTable(enemy, highlight);
  if (hasModel(enemy.id)) bindModel(enemy, highlight, redraw);
}
