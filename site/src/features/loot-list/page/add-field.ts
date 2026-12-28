// Pole „Dodaj przedmiot…”: wyszukiwarka wśród przedmiotów, które da się wytworzyć.
import { calcAdd } from "../../../game/list";
import { score } from "../../../game/name-score";
import { Combobox, type Suggestions } from "../../../shared/combobox";
import { $, $opt, esc } from "../../../shared/dom";
import { icon } from "../../../shared/icons";
import { rarity, typeOf } from "../../../shared/items";
import { markText } from "../../../shared/match";
import { CALC } from "../../../shared/settings/list";
import { stamp } from "../../../shared/stamp";
import { idx } from "../../../shared/view";
import { t } from "../texts";
import { saveList } from "../undo";

const SHOWN = 12;

export const addField = (): string => `<div class="search csearch">${icon("search", 16)}
        <input id="cq" type="text" role="combobox" aria-expanded="false" aria-controls="csugg" aria-autocomplete="list" autocomplete="off"`
  + ` spellcheck="false" placeholder="${esc(t("calc.search.ph"))}" aria-label="${esc(t("calc.search.aria"))}">
        <ul id="csugg" class="sugg" role="listbox" aria-label="${esc(t("search.results"))}" hidden></ul></div>`;

const rowHtml = (name: string, query: string): string =>
  `${stamp(name, "row")}<span class="nm">${markText(name, query)}</span><span class="t">${esc(typeOf(name))}</span>`
  + `<span class="sr"> ${esc(rarity(name))}</span>`;

function suggest(query: string, typed: string): Suggestions {
  const scored = [...idx.byOut.keys()].map((name): [string, number] => [name, score(name, query)]);
  const found = scored.filter(([, points]) => points >= 0).sort(([a, x], [b, y]) => x - y || a.localeCompare(b));
  const rows = found.slice(0, SHOWN).map(([name]) => ({ key: name, html: rowHtml(name, query) }));
  return { rows, none: rows.length ? undefined : t("calc.search.none", { q: esc(typed) }) };
}

export function addTarget(name: string): void {
  calcAdd(CALC, name, 1);
  saveList();
}

export function bindAddField(): void {
  new Combobox({
    input: $<HTMLInputElement>("#cq"),
    list: $("#csugg"),
    prefix: "co",
    suggest,
    pick: name => {
      addTarget(name);
      $opt("#cq")?.focus();
    },
  });
}
