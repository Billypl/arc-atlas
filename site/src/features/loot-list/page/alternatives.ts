// Linia „albo …” pod przedmiotem: półprodukty wyżej (klik: zdobędę gotowe) i recykling.
import type { Craft, Raw } from "../../../game/crafting";
import { bestRecycle } from "../../../game/sources";
import { esc } from "../../../shared/dom";
import { fmt } from "../../../shared/format";
import { shown } from "../../../shared/items";
import { link } from "../../../shared/links";
import { idx } from "../../../shared/view";
import { t } from "../texts";

const label = (text: string): string => `<span class="lbl">${text}</span>`;

const readyMade = ({ n: name, rest }: Craft): string =>
  `<button class="alt" data-keep="${esc(name)}" title="${esc(t("calc.alt.title", { item: name }))}">`
  + `<b>${fmt(rest)}×</b> ${esc(name)}</button>`;

/** Z czego najlepiej odzyskać brakujące sztuki. */
function recycling({ n: name, rest }: Raw): string {
  const best = rest > 0 ? bestRecycle(idx, name, shown) : null;
  if (!best) return "";
  const perOne = `<span class="part">${t("calc.alt.perOne", { n: best.qty })}</span>`;
  return `<span class="rc"><b>${fmt(Math.ceil(rest / best.qty))}×</b> ${link(best.src)} ${perOne}</span>`;
}

export function alternatives(line: Craft | Raw, hasRecycling: boolean): string {
  const crafts = line.alts.map(readyMade);
  const recycle = hasRecycling ? recycling(line) : "";
  if (!crafts.length && !recycle) return "";
  const recycleLabel = crafts.length ? t("calc.alt.orRecycle") : t("calc.alt.orRecycleFirst");
  return `<div class="alts">${crafts.length ? label(t("calc.alt.or")) + crafts.join("") : ""}`
    + `${recycle ? label(recycleLabel) + recycle : ""}</div>`;
}
