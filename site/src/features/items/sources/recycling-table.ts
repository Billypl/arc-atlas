// Tabela recyklingu: co rozłożyć, żeby dostać otwarty przedmiot, od najlepszego.
import { SORT_KEYS, type SortKey, type SourcePath, type SourceStep } from "../../../game/sources";
import type { RecycleType } from "../../../game/types";
import { esc } from "../../../shared/dom";
import { fmt } from "../../../shared/format";
import { icon } from "../../../shared/icons";
import { vis } from "../../../shared/items";
import { link } from "../../../shared/links";
import { rarityText } from "../../../shared/rarity";
import { V, idx } from "../../../shared/view";
import { t } from "../texts";

/** „BASE” (recykling) albo „RAID” (rozbiórka). */
function kindTag(type: RecycleType): string {
  const isBase = type === "recycling";
  const title = isBase ? t("tag.base.title") : t("tag.raid.title");
  return `<span class="tg ${type}" title="${esc(title)}">${isBase ? t("tag.base") : t("tag.raid")}</span>`;
}

/** Co jeszcze wypada przy pierwszym kroku. */
function byproducts({ src, steps: [first] }: SourcePath): string {
  const entry = (idx.recFrom.get(src) || []).find(({ type }) => type === first.type);
  const others = entry?.out.filter(([name]) => name !== first.to && vis(name)) ?? [];
  if (!others.length) return "";
  const items = others.map(([name, qty]) => `${qty}×&nbsp;${esc(name)}`).join(", ");
  return ` <span class="byx">${t("src.byproduct", { items })}</span>`;
}

/** Ostrzeżenie, że przedmiot sam jest robiony z tego, którego szukamy: przy nazwie i (na telefonie) pod nią. */
function loopWarnings({ loop }: SourcePath): { mark: string; line: string } {
  if (!loop) return { mark: "", line: "" };
  const text = t("src.loop", { item: esc(V.cur) });
  const title = esc(t("src.loop", { item: V.cur }));
  return {
    mark: `<span class="c-loop" title="${title}">${icon("warn", 12)}<span class="sr">${text}</span></span>`,
    line: `<div class="warn">${text}</div>`,
  };
}

function nameCell(path: SourcePath): string {
  const { mark, line } = loopWarnings(path);
  const name = `<span class="c-tag">${kindTag(path.steps[0].type)}</span>${link(path.src)}${mark}${byproducts(path)}`;
  return `<td class="c-nm"><div class="nmrow">${name}</div>${line}</td>`;
}

const step = ({ type, qty, to }: SourceStep): string =>
  `<span class="arrow">${kindTag(type)}×${qty}${icon("arrow", 12)}</span>`
  + (to === V.cur ? `<b>${esc(to)}</b>` : link(to, "", true));

/** Ścieżka (kroki, ilości, przedmioty po drodze) dopiero na żądanie: dymek przy wierszu, który obsługuje path-popover.ts. */
function pathCell({ src, steps }: SourcePath, id: string): string {
  const label = esc(t("src.path.show", { item: src }));
  return `<td class="c-pb"><button type="button" class="pbtn" aria-expanded="false" aria-controls="${id}" aria-label="${label}">`
    + `${icon("route", 16)}</button><div class="ppop" id="${id}" popover="manual" role="group" aria-label="${esc(t("th.path"))}">`
    + `<span class="ppop-h">${t("th.path")}</span><div class="chain">${link(src, "", true)}${steps.map(step).join("")}</div></div></td>`;
}

/** Miara; ta, według której sortujemy, ma pasek względem najlepszej. */
function metricCell(value: number | null, isSorted: boolean, best: number): string {
  const text = value == null ? "—" : fmt(value);
  const bar = value == null || !isSorted
    ? text
    : `<span class="metric"><i style="width:${Math.max(4, value / best * 100)}%"></i><span>${text}</span></span>`;
  return `<td class="num mc${isSorted ? " on" : ""}">${bar}</td>`;
}

/** paths: pokazane wiersze po kolei; best: największa wartość miary, według której są posortowane. */
export function recyclingTable(paths: SourcePath[], sort: SortKey, best: number): string {
  const rows = paths.map((path, index) => {
    const metrics = SORT_KEYS.map(key => metricCell(path[key], key === sort, best)).join("");
    return `<tr class="${index === 0 ? "top1" : ""}"><td class="rank">${index + 1}</td>${nameCell(path)}`
      + `${pathCell(path, `pp-${index}`)}<td class="c-rar">${rarityText(path.src)}</td>${metrics}</tr>`;
  });
  const metricHeads = SORT_KEYS.map(key => `<th class="num mc${key === sort ? " sorted on" : ""}">${t(`th.${key}`)}</th>`);
  const head = `<th>#</th><th>${t("th.recycle")}</th><th class="c-pb"><span class="sr">${t("th.path")}</span></th>`
    + `<th class="c-rar">${t("th.rarity")}</th>${metricHeads.join("")}`;
  return `<div class="tblwrap"><table class="rtab"><thead><tr>${head}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
}
