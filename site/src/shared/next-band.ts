// Pas „Zbierz najpierw”: materiał, którego brakuje najwięcej, albo informacja, że wszystko jest.
import type { Raw } from "../game/crafting";
import { nextToGather } from "../game/list-progress";
import { slug } from "../game/names";
import { esc } from "./dom";
import { fmt } from "./format";
import { t } from "./i18n";
import { icon } from "./icons";
import "./next-band.css";

export function nextBand(raw: Raw[]): string {
  const next = nextToGather(raw);
  const body = next
    ? `<a href="#${slug(next.n)}"><b>${esc(next.n)}</b><span>· ${t("list.nextMore", { n: fmt(next.rest) })}</span></a>`
    : `${icon("check", 16)}<b>${t("list.done")}</b><span>· ${t("list.doneSub")}</span>`;
  return `<div class="next"><small>${t("list.next")}</small><span class="sep" aria-hidden="true"></span>${body}</div>`;
}
