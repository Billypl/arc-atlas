// Materiały do zdobycia: album z polami „mam”, wagą i zamiennikami.
import type { Raw } from "../../../game/crafting";
import { albumSlots, missingWorth, type Slot } from "../../../game/list-progress";
import { needBadges } from "../../../shared/badges";
import { esc } from "../../../shared/dom";
import { fmt } from "../../../shared/format";
import { link } from "../../../shared/links";
import { CALC } from "../../../shared/settings/list";
import { idx } from "../../../shared/view";
import { albumLegend, missingLine, ownedField, slotMark } from "../album";
import { t } from "../texts";
import { alternatives } from "./alternatives";

function mainCell({ full }: Slot, line: Raw, isReadyMade: boolean): string {
  const name = link(line.n, "", true) + (isReadyMade ? `<span class="kept">${t("calc.kept")}</span>` : "");
  const more = line.own && !full ? `<span class="surplus">${t("list.nextMore", { n: fmt(line.rest) })}</span>` : "";
  return `<div class="main-c"><div>${name} ${needBadges(line.n)}</div>${more}${full ? "" : alternatives(line, true)}</div>`;
}

function slotRow(slot: Slot, line: Raw): string {
  const { n: name, need, full } = slot;
  const weight = idx.ITEMS[name]?.weight;
  const isReadyMade = CALC.keep.includes(name);
  const back = `<button class="btn sm" data-unkeep="${esc(name)}" title="${esc(t("calc.unkeep.title"))}">${t("calc.unkeep")}</button>`;
  return `<li class="slot${full ? " full" : ""}">${slotMark(name, full)}${mainCell(slot, line, isReadyMade)}`
    + `<span class="h">${ownedField(name, need, "have")}</span><span class="nd">${fmt(need)}</span>`
    + `<span class="kg">${weight == null ? "—" : `${fmt(weight * line.rest)} kg`}</span>`
    + `<span class="act">${isReadyMade ? back : ""}</span></li>`;
}

/** Waga i wartość tego, czego brakuje; „≥”, gdy przy którymś materiale ich nie znamy. */
function totalLine(raw: Raw[]): string {
  const { weight, value } = missingWorth(idx, raw);
  const atLeast = (total: { sum: number; isComplete: boolean }): string => (total.isComplete ? "" : "≥ ") + fmt(total.sum);
  return t("calc.raw.total", { w: `<b>${atLeast(weight)} kg</b>`, v: `<b>${atLeast(value)}</b>` });
}

export function materialsAlbum(raw: Raw[]): string {
  const lines = new Map(raw.map(line => [line.n, line]));
  const columns = [t("th.item"), t("th.have"), t("th.need"), t("th.weight")].map(name => `<span>${name}</span>`).join("");
  return `<section class="album" aria-labelledby="album-h">
    <div class="ah"><h2 id="album-h">${t("calc.raw")}</h2>${missingLine(raw)}</div>
    <div class="cols cap" aria-hidden="true"><span></span>${columns}<span></span></div>
    <ul class="slots">${albumSlots(raw).map(slot => slotRow(slot, lines.get(slot.n)!)).join("")}</ul>
    <div class="afoot">${totalLine(raw)}</div>
    ${albumLegend()}</section>`;
}
