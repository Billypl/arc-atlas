// „Do odblokowania”: stoły i blueprinty, których brakuje Mojej bazie do całej Listy.
import { calcLacks, upgradeCost, type StationLack } from "../../../game/base";
import type { Craft } from "../../../game/crafting";
import { calcAdd } from "../../../game/list";
import type { Qty } from "../../../game/types";
import { esc } from "../../../shared/dom";
import { fmt } from "../../../shared/format";
import { icon } from "../../../shared/icons";
import { link } from "../../../shared/links";
import { renderDrawers } from "../../../shared/page";
import { BASE, BASE_BP, saveBase } from "../../../shared/settings/base";
import { CALC } from "../../../shared/settings/list";
import { idx } from "../../../shared/view";
import { t } from "../texts";
import { saveList } from "../undo";

const links = (names: string[]): string => names.map(name => link(name)).join(", ");

const material = ([name, qty]: Qty): string => `<span class="nw"><b>${fmt(qty)}×</b> ${link(name)}</span>`;

function stationRow([station, { lv: level, items }]: [string, StationLack]): string {
  const cost = upgradeCost(idx, BASE, station, level);
  const owned = BASE.st[station];
  const have = owned ? t("calc.unlock.haveLevel", { n: owned }) : t("calc.unlock.noStation");
  const target = `data-lv="${level}"`;
  const materials = cost.length
    ? `<div>${cost.map(material).join(" ")}</div>`
    : `<span class="note">${t("calc.unlock.noData")}</span>`;
  const add = `<button class="btn sm" data-upg="${esc(station)}" ${target} title="${esc(t("calc.unlock.addMats.title"))}">`
    + `${t("calc.unlock.addMats")}</button>`;
  const own = `<button class="btn sm" data-setst="${esc(station)}" ${target}>`
    + `${t("calc.unlock.haveSt", { st: `${esc(station)} ${level}` })}</button>`;
  return `<tr><td><span class="st miss">${esc(station)} ${level}</span><div class="surplus">${have}</div></td><td>${links(items)}</td>
      <td>${materials}
      <div class="acts">${cost.length ? add : ""}${own}</div></td></tr>`;
}

function blueprintRow([blueprint, items]: [string, string[]]): string {
  const own = `<button class="btn sm" data-hasbp="${esc(blueprint)}">${t("calc.unlock.haveBp")}</button>`;
  return `<tr><td><span class="bp miss">${esc(blueprint)}</span></td><td>${links(items)}</td><td><div class="acts">${own}</div></td></tr>`;
}

export function unlockBlock(crafts: Craft[]): string {
  if (!BASE.on) return "";
  const { st: stations, bps: blueprints } = calcLacks(crafts, BASE, BASE_BP);
  const rows = [...[...stations].map(stationRow), ...[...blueprints].map(blueprintRow)];
  if (!rows.length) return `<div class="cnote ok">${icon("check", 16)}${t("calc.unlock.ok")}</div>`;
  const head = `<tr><th>${t("th.missing")}</th><th>${t("th.neededFor")}</th><th>${t("th.upgrade")}</th></tr>`;
  const table = `<table><thead>${head}</thead><tbody>${rows.join("")}</tbody></table>`;
  return `<section class="blk unl"><h2>${t("calc.unlock.title")} <span class="note">${t("calc.unlock.note")}</span></h2>`
    + `<div class="tblwrap">${table}</div></section>`;
}

/** Baza się zmieniła: szuflada i Lista rysują się od nowa. */
function saveOwned(): void {
  saveBase();
  renderDrawers();
  saveList();
}

export function bindUnlock(panel: HTMLElement): void {
  for (const button of panel.querySelectorAll<HTMLElement>("[data-upg]")) {
    const { upg: station, lv: level } = button.dataset;
    button.onclick = () => {
      for (const [name, qty] of upgradeCost(idx, BASE, station!, Number(level))) calcAdd(CALC, name, qty);
      saveList();
    };
  }
  for (const button of panel.querySelectorAll<HTMLElement>("[data-setst]")) {
    const { setst: station, lv: level } = button.dataset;
    button.onclick = () => {
      BASE.st[station!] = Number(level);
      saveOwned();
    };
  }
  for (const button of panel.querySelectorAll<HTMLElement>("[data-hasbp]")) {
    button.onclick = () => {
      BASE_BP.add(button.dataset.hasbp!);
      saveOwned();
    };
  }
}
