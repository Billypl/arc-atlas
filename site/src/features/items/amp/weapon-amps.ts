// Sekcja „Amplifikacje” na stronie przedmiotu: które go zużywają, a przy broni V które na nią pasują.
import { groupBy } from "../../../game/collections";
import type { Amp, Research } from "../../../game/types";
import { CAP, capBar, capped } from "../../../shared/disclosure";
import { esc } from "../../../shared/dom";
import { fmt } from "../../../shared/format";
import { ampLink, link } from "../../../shared/links";
import { V, idx } from "../../../shared/view";
import { t } from "../texts";
import { costLine, researchFor, researchUsing } from "./research";

interface Table {
  title: string;
  note: string;
  heads: string[];
  rows: string[];
  /** klucz „Pokaż wszystkie”; bez niego widać od razu wszystko */
  cap?: string;
}

function table({ title, note, heads, rows, cap }: Table): string {
  if (!rows.length) return "";
  const shown = cap && capped(cap, rows.length) ? rows.slice(0, CAP) : rows;
  const body = `<table><thead><tr>${heads.join("")}</tr></thead><tbody>${shown.join("")}</tbody></table>`;
  return `<section class="blk"><h4>${title} <span class="note">${note}</span></h4><div class="tblwrap">${body}</div>`
    + `${cap ? capBar(cap, rows.length) : ""}</section>`;
}

const head = (label: string): string => `<th>${label}</th>`;
const quantityHead = (): string => `<th class="num">${t("th.qty")}</th>`;
const row = (cells: string[]): string => `<tr>${cells.join("")}</tr>`;
const cell = (html: string): string => `<td>${html}</td>`;
const quantity = (text: string): string => `<td class="num"><b>${text}×</b></td>`;
const linkOrDash = (amp: string | null): string => amp ? ampLink(amp) : "—";

function researchCell(amp: Amp): string {
  const [first, ...rest] = researchFor(amp);
  if (first) return `${esc(first.project)}<div class="by">${costLine([first, ...rest])}</div>`;
  return amp.research ? esc(amp.research) : `<span class="note">${t("amp.noResearch")}</span>`;
}

/** Amplifikacje broni, które zużywają ten materiał. */
const usedBy = (uses: Amp[]): string => table({
  title: t("amp.weapons"),
  note: t("amp.weapons.note"),
  heads: [quantityHead(), head(t("th.weapon")), head(t("th.amp")), head(t("th.researchFirst")), head(t("th.requires"))],
  rows: uses.map(amp => row([
    quantity(String(amp.qty)),
    cell(link(amp.weapon)),
    cell(ampLink(amp.amp)),
    cell(researchCell(amp)),
    cell(linkOrDash(amp.requires)),
  ])),
  cap: "ampw",
});

/** Badania, które zużywają ten materiał. */
const usedInResearch = (uses: Research[]): string => table({
  title: t("amp.research"),
  note: t("amp.research.note"),
  heads: [quantityHead(), head(t("th.project")), head(t("th.unlocks")), head(t("th.fullCost"))],
  rows: uses.map(({ qty, project, unlocks }) => row([
    quantity(fmt(qty)),
    cell(esc(project)),
    cell(linkOrDash(unlocks)),
    cell(costLine(idx.resBy.get(project) || [])),
  ])),
  cap: "ampr",
});

/** Amplifikacje, które można założyć na tę broń. */
const fitting = (own: Amp[]): string => table({
  title: t("amp.own"),
  note: t("amp.own.note"),
  heads: [head(t("th.amp")), head(t("th.materials")), head(t("th.researchFirst")), head(t("th.requires"))],
  rows: [...groupBy(own, ({ amp }) => amp)].map(([name, materials]) => row([
    cell(ampLink(name)),
    cell(costLine(materials)),
    cell(researchCell(materials[0])),
    cell(linkOrDash(materials[0].requires)),
  ])),
});

export function ampSection(): string {
  const item = V.cur;
  const cards = usedBy(idx.ampUse.get(item) || []) + usedInResearch(researchUsing(item)) + fitting(idx.ampOf.get(item) || []);
  if (!cards) return "";
  return `<div class="sec"><h3>${t("amp.title")}</h3><p class="sub">${t("amp.sub")}</p><div class="recipes">${cards}</div></div>`;
}
