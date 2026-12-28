/*
 * Pełna Lista (#list): cele z ilościami, „mam” na każdym poziomie, „zdobędę gotowe”, zamienniki, przepisy w rajdzie,
 * czego brakuje Mojej bazie i link do udostępnienia.
 */
import { calcRun } from "../../../game/crafting";
import { baseToggle, bindBaseToggle } from "../../../shared/base-toggle";
import { help } from "../../../shared/disclosure";
import { $opt, esc } from "../../../shared/dom";
import { icon } from "../../../shared/icons";
import { nextBand } from "../../../shared/next-band";
import { bindRaid, raidToggle } from "../../../shared/raid-toggle";
import { CALC } from "../../../shared/settings/list";
import { opt } from "../../../shared/settings/options";
import { shareLink } from "../../../shared/share";
import { V, idx } from "../../../shared/view";
import { bindOwned } from "../album";
import { t, tn } from "../texts";
import { clearList, resetOwned, saveList } from "../undo";
import { addField, addTarget, bindAddField } from "./add-field";
import { craftsTable } from "./crafts";
import { materialsAlbum } from "./materials";
import { bindImportNotice, importNotice } from "./shared-list";
import { bindTargets, targetsTable } from "./targets";
import { bindUnlock, unlockBlock } from "./unlock";

function actions(): string {
  const { list, keep, have } = CALC;
  const hasOwned = Object.keys(have).length > 0;
  const shareLabel = `${icon("link", 14)}<span>${t("list.share")}</span>`;
  const share = `<button class="btn" id="clinkb" title="${esc(t("calc.link.title"))}">${shareLabel}</button>`;
  const reset = `<button class="btn" id="chave">${t("calc.resetHave")}</button>`;
  const clear = `<button class="btn" id="cclear">${t("list.clear")}</button>`;
  return `<div class="acts">${list.length ? share : ""}${hasOwned ? reset : ""}`
    + `${list.length || keep.length || hasOwned ? clear : ""}</div>`;
}

function head(): string {
  const count = CALC.list.length;
  const title = t("list.title") + (count ? `<span>· ${tn("list.targets", count)}</span>` : "");
  return `<div class="lhead"><h1>${title}</h1>${actions()}</div>`;
}

function controls(): string {
  const item = V.cur;
  const canAdd = !!item && idx.byOut.has(item) && !CALC.list.some(([name]) => name === item);
  return `<div class="controls">
      ${addField()}
      ${canAdd ? `<button class="btn" id="ccur">${icon("plus", 14)}${esc(item)}</button>` : ""}
      ${raidToggle(CALC.list.map(([name]) => name))}
      ${baseToggle()}
    </div>`;
}

function results(): string {
  const { crafts, raw } = calcRun(idx, CALC, opt.raid);
  return `${nextBand(raw)}
    <div class="lgrid"><div class="lcol">${targetsTable()}${unlockBlock(crafts)}${craftsTable(crafts)}</div>`
    + `<div class="lcol">${materialsAlbum(raw)}</div></div>`;
}

export function renderListPage(): string {
  const how = help("list", t("calc.sub.short"), `<p>${t("calc.sub")}</p>`);
  const body = CALC.list.length ? results() : `<p class="empty">${t("calc.empty")}</p>`;
  return `<div class="lpage">${head()}${how}${importNotice()}${controls()}${body}</div>`;
}

/** Po akcji z nagłówka fokus zostaje przy nim: na tym samym przycisku, a gdy znikł, na następnym istniejącym. */
function focusFirst(...selectors: string[]): void {
  const target = selectors.map(selector => $opt(selector)).find(Boolean);
  target?.focus();
}

function bindActions(): void {
  const share = $opt("#clinkb");
  if (share) share.onclick = () => shareLink(share);
  const reset = $opt("#chave");
  if (reset) {
    reset.onclick = () => {
      resetOwned();
      focusFirst("#chave", "#cclear", "#cq");
    };
  }
  const clear = $opt("#cclear");
  if (clear) {
    clear.onclick = () => {
      clearList();
      focusFirst("#cclear", "#cq");
    };
  }
}

/** „Zdobędę gotowe” i „zrobię sam”. */
function bindReadyMade(panel: HTMLElement): void {
  for (const button of panel.querySelectorAll<HTMLElement>("[data-keep]")) {
    button.onclick = () => {
      CALC.keep.push(button.dataset.keep!);
      saveList();
    };
  }
  for (const button of panel.querySelectorAll<HTMLElement>("[data-unkeep]")) {
    button.onclick = () => {
      CALC.keep = CALC.keep.filter(name => name !== button.dataset.unkeep);
      saveList();
    };
  }
}

export function bindListPage(panel: HTMLElement): void {
  const item = V.cur;
  const add = $opt("#ccur");
  if (add) add.onclick = () => addTarget(item);
  bindActions();
  bindImportNotice();
  bindAddField();
  bindRaid();
  bindBaseToggle();
  bindTargets(panel);
  bindUnlock(panel);
  bindReadyMade(panel);
  bindOwned(panel, "have", ["keep", "unkeep"]);
}
