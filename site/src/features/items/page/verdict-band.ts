/*
 * Pas werdyktu: sprzedać, rozłożyć czy zachować (decyzja z game/verdict). „Zachowaj”, gdy przedmiot jest do czegoś
 * potrzebny; wtedy sprzedaż albo recykling to druga, cichsza rada na nadmiar. Prawy koniec pasa schodzi w nagłówek
 * listy „Nie sprzedawaj”.
 */
import { verdict, type Verdict } from "../../../game/verdict";
import { esc } from "../../../shared/dom";
import { fmt } from "../../../shared/format";
import { icon } from "../../../shared/icons";
import { idx } from "../../../shared/view";
import { t, tn } from "../texts";

interface Advice {
  verb: string;
  why: string;
}

const bold = (value: number | null): string => `<b>${fmt(value)}</b>`;
const recycleGives = ({ recycle }: Verdict): string => t("verdict.recycleGives", { v: bold(recycle) });
const sellGives = ({ sell }: Verdict): string => t("verdict.sellGives", { v: bold(sell) });

/** Co zrobić z nadmiarem przedmiotu, który warto trzymać. */
function surplus(result: Verdict): string {
  if (result.surplus === "recycle") return `${t("verdict.surplus.recycle", { v: bold(result.recycle) })}, ${sellGives(result)}`;
  if (result.surplus !== "sell") return t("verdict.surplus.none");
  const sell = t("verdict.surplus.sell", { v: bold(result.sell) });
  return result.recycle == null ? sell : `${sell}, ${recycleGives(result)}`;
}

function recycleNote(result: Verdict): string {
  if (result.recycle != null) return recycleGives(result);
  return result.canRecycle ? t("verdict.recycleUnknown") : t("verdict.cantRecycle");
}

function advice(result: Verdict, needCount: number): Advice {
  switch (result.kind) {
    case "keep":
      return { verb: t("verdict.keep"), why: `${tn("verdict.keepFor", needCount)} <span class="m">· ${surplus(result)}</span>` };
    case "recycle":
      return { verb: t("verdict.recycle", { v: fmt(result.recycle) }), why: sellGives(result) };
    case "sell":
      return { verb: t("verdict.sell", { v: fmt(result.sell) }), why: recycleNote(result) };
    default:
      return { verb: t("verdict.none"), why: result.recycle == null ? t("verdict.noValue") : recycleGives(result) };
  }
}

export function verdictBand(item: string, needCount: number): string {
  const result = verdict(idx, item, needCount);
  const { verb, why } = advice(result, needCount);
  const keep = needCount
    ? `<h2 class="go" id="keep-h">${icon("bend", 20)}<span>${tn("head.keep", needCount)}</span></h2>`
    : "";
  const classes = `sign iv${result.kind === "none" ? " quiet" : ""}${needCount ? " has-keep" : ""}`;
  return `<section class="${classes}" aria-label="${esc(t("verdict.aria"))}"><p class="say"><span class="verb">${verb}</span>`
    + `<span class="sep" aria-hidden="true"></span><span class="why">${why}</span></p>${keep}</section>`;
}
