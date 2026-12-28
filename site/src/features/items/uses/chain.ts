// Sekcja „Łańcuch craftingu”: drzewo zastosowań z filtrem i ustawieniami.
import { baseToggle, bindBaseToggle } from "../../../shared/base-toggle";
import { pendingUps } from "../../../shared/badges";
import { CAP, capBar, capped, help, moreOpts } from "../../../shared/disclosure";
import { $, $opt, esc } from "../../../shared/dom";
import { desc, vis } from "../../../shared/items";
import { renderPanel, type PanelMode } from "../../../shared/page";
import { BASE } from "../../../shared/settings/base";
import { opt, saveOpt } from "../../../shared/settings/options";
import { V, idx } from "../../../shared/view";
import { ampNeeds } from "../amp/research";
import { t, tn } from "../texts";
import { USUAL_ROWS, UsesTree, directCount, hasMatch, isNowOnly } from "./tree";

/** „Rozwiń wszystko” może narysować więcej. */
const ALL_ROWS = 4000;
/** Przy tylu zastosowaniach razem pierwszy poziom jest od razu rozwinięty. */
const SMALL_CHAIN = 40;

/** Nic z niego nie powstaje: mówi, czy warto go trzymać z innego powodu. */
function nothing(item: string): string {
  const needs = pendingUps(item).length + (idx.projs.get(item)?.length ?? 0) + (idx.quests.get(item)?.length ?? 0) + ampNeeds(item);
  let advice = t("uses.noRecipe.sell");
  if (needs) advice = t("uses.noRecipe.needed");
  else if (idx.recFrom.has(item)) advice = t("uses.noRecipe.sellRecycle");
  const text = t("uses.noRecipe", { item: `<b>${esc(item)}</b>` });
  return `<div class="sec"><h3>${t("uses.chain")}</h3><p class="empty">${text} ${advice}</p></div>`;
}

/** Które gałęzie są od razu rozwinięte. */
function openRule(mode: PanelMode, filter: string, total: number): (name: string, depth: number) => boolean {
  if (mode === "all") return () => true;
  // z filtrem: do miejsca, w którym coś pasuje
  if (filter) return name => !name.toLowerCase().includes(filter) || hasMatch(name, filter);
  return (_name, depth) => depth === 1 && total <= SMALL_CHAIN;
}

function noMatch(item: string, filter: string): string {
  if (!isNowOnly()) return t("uses.none.filter", { q: esc(V.treeFilter) });
  return filter ? t("uses.none.filterNow", { q: esc(V.treeFilter) }) : t("uses.none.now", { item: `<b>${esc(item)}</b>` });
}

/** Nagłówki kolumn raz nad drzewem; wiersze to nie tabela, więc dla czytników ekranu opis jest w komórkach. */
function columnHeads(item: string): string {
  const quantity = `<span class="uc-m" title="${esc(t("uses.col.qty.title"))}">${t("th.qty")}</span>`;
  const total = `<span class="uc-t" title="${esc(t("uses.col.total.title", { item }))}">${t("uses.col.total")}</span>`;
  const rest = `<span class="uc-s">${t("th.station")}</span><span class="uc-g">${t("uses.col.notes")}</span>`;
  return `<div class="row ur uhead" aria-hidden="true"><span class="uc-i">${t("th.item")}</span>${quantity}${total}`
    + `<span class="uc-x">${rest}</span></div>`;
}

function more(): string {
  const nowOnly = `<label class="ctl" for="nowonly" title="${esc(t("uses.nowOnly.title"))}">`
    + `<input type="checkbox" id="nowonly" ${opt.nowOnly ? "checked" : ""}> ${t("uses.nowOnly")}</label>`;
  const active = [BASE.on, isNowOnly()].filter(Boolean).length;
  return moreOpts("uses", active, `${baseToggle()} ${BASE.on ? nowOnly : ""}`);
}

function controls(): string {
  const filter = `<input id="tf" type="search" placeholder="${esc(t("uses.filter.ph"))}" value="${esc(V.treeFilter)}">`;
  return `<div class="controls">
    <label class="ctl" for="tf">${t("uses.filter")} ${filter}</label>
    <span class="grp"><button class="btn sm" id="expand">${t("uses.expand")}</button>`
    + `<button class="btn sm" id="collapse">${t("uses.collapse")}</button></span>
    ${more()}
  </div>`;
}

export function chainSection(mode: PanelMode): string {
  const item = V.cur;
  const direct = new Set((idx.byIn.get(item) || []).map(({ out }) => out).filter(vis));
  if (!direct.size) return nothing(item);
  const total = desc(item).size;
  const filter = V.treeFilter.trim().toLowerCase();
  const tree = new UsesTree(filter, openRule(mode, filter, total), mode === "all" ? ALL_ROWS : USUAL_ROWS);
  // pierwszy poziom: najwyżej CAP wierszy, chyba że filtr albo „Rozwiń wszystko” (ono też zdejmuje limit)
  const count = directCount(item, filter);
  const isCapped = !filter && capped("uses", count);
  const list = tree.list(item, { factors: [], depth: 1, path: new Set([item]) }, isCapped ? CAP : Infinity);
  const name = `<b>${esc(item)}</b>`;
  const line = t("uses.line", {
    item: name,
    direct: tn("uses.sub.direct", direct.size),
    all: tn("uses.sub.all", total),
  });
  return `<div class="sec">
    <h3>${t("uses.chain")}</h3>
    ${help("uses", line, `<p>${t("uses.how", { item: name })}</p>`)}
    <div class="blk uses-chain">
      ${controls()}
      <div class="tree utree">${list ? columnHeads(item) + list : `<p class="empty">${noMatch(item, filter)}</p>`}</div>
      ${filter ? "" : capBar("uses", count)}
    </div>
  </div>`;
}

/** Pisanie w filtrze rysuje panel od nowa; kursor zostaje w tym samym miejscu. */
function bindFilter(field: HTMLInputElement): void {
  field.addEventListener("input", () => {
    const position = field.selectionStart;
    V.treeFilter = field.value;
    renderPanel();
    const next = $<HTMLInputElement>("#tf");
    next.focus();
    next.setSelectionRange(position, position);
  });
}

export function bindChain(): void {
  const field = $opt<HTMLInputElement>("#tf");
  if (!field) return;
  bindFilter(field);
  $("#expand").onclick = () => {
    V.uncap.add("uses");
    renderPanel("all");
  };
  $("#collapse").onclick = () => {
    V.treeFilter = "";
    renderPanel("none");
  };
  bindBaseToggle();
  const nowOnly = $opt<HTMLInputElement>("#nowonly");
  if (!nowOnly) return;
  nowOnly.onchange = () => {
    opt.nowOnly = nowOnly.checked;
    saveOpt();
    renderPanel();
  };
}
