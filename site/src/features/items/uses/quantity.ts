/*
 * Kolumna „Ile” drzewa zastosowań: czynniki od wiersza do otwartego przedmiotu (własny pierwszy), np. Combat Mk. 3
 * pod Advanced Electrical Components na stronie Electrical Components: „2 × 2”. Ogon to rachunek wiersza wyżej, więc
 * przy wyrównaniu do prawej stoi dokładnie pod nim, a nowy czynnik dochodzi z lewej.
 */
import { esc } from "../../../shared/dom";
import { fmt } from "../../../shared/format";
import { V } from "../../../shared/view";
import { t } from "../texts";

/** Ile sztuk `of` bierze jedna sztuka wyniku; po kolei od otwartego przedmiotu na zewnątrz. */
export type Factor = [per: number, of: string];

/** Rachunek słowami, dla czytników ekranu i w podpowiedzi. */
function inWords(factors: Factor[], total: number, made: number): string {
  const yields = made > 1 ? ` ${t("uses.recipeYields", { n: made })}` : "";
  const [[first, of], ...rest] = factors;
  if (!rest.length) return t("uses.math.one", { q: fmt(first), item: V.cur }) + yields;
  const steps = [
    t("uses.math.first", { q: fmt(first), item: of }),
    ...rest.map(([per, item]) => t("uses.math.step", { q: fmt(per), item })),
    t("uses.math.total", { q: fmt(total), item: V.cur }),
  ];
  return steps.join(" ") + yields;
}

/** made: ile sztuk daje przepis naraz. */
export function quantityCells(factors: Factor[], made: number): string {
  const total = factors.reduce((product, [per]) => product * per, 1);
  const outward = [...factors].reverse();
  const numbers = outward.map(([per], index) => `<span class="${index ? "f" : "f own"}">${fmt(per)}</span>`);
  const said = esc(inWords(outward, total, made));
  const isProduct = factors.length > 1;
  return `<span class="uc-m" title="${said}"><span class="sr">${said}</span>`
    + `<span aria-hidden="true">${numbers.join('<span class="op">×</span>')}</span></span>`
    + `<span class="uc-t" aria-hidden="true">${isProduct ? '<span class="op">=</span>' : ""}<b>${fmt(total)}</b></span>`;
}
