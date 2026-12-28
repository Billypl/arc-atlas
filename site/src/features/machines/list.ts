// Spis maszyn (#arcs): HP kadłuba i liczba słabych punktów.
import type { Enemy } from "../../game/machine-types";
import { esc } from "../../shared/dom";
import { enemies, enemyName, hpText, loadEnemies, sortedEnemies } from "../../shared/encounters/enemies";
import { loadFailed, loading } from "../../shared/load-state";
import { V } from "../../shared/view";
import { t, tn } from "./texts";
import { weakParts } from "./weak-parts";

function machineRow(enemy: Enemy): string {
  const weakCount = [...weakParts(enemy)].reduce((sum, index) => sum + enemy.parts[index].n, 0);
  const weak = weakCount ? tn("arc.over.weak", weakCount) : t("arc.over.none");
  const unit = enemy.hp === undefined ? "" : " <small>HP</small>";
  return `<li><a class="srow" href="#arc-${enemy.id}"><span class="sn">${esc(enemyName(enemy))}</span>`
    + `<span class="ss">${weak}</span><span class="st-q">${hpText(enemy)}${unit}</span></a></li>`;
}

export function renderMachines(): string {
  if (!enemies) return loading();
  const rows = sortedEnemies().map(machineRow).join("");
  return `<header class="arc-h"><h1>${t("arc.title")}</h1></header><ul class="srows cat-l">${rows}</ul>`;
}

export function bindMachines(redraw: () => void): void {
  if (enemies) return;
  loadEnemies().then(() => {
    if (V.view === "machines") redraw();
  }).catch(loadFailed);
}
