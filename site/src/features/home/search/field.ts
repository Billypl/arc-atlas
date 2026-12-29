// Wyszukiwarka: ta sama w pasku u góry i w dużym polu na stronie głównej i stronie błędu.
import { BASE_DRAWER } from "../../../shared/base-toggle";
import { isAllHidden, showAllCategories } from "../../../shared/categories";
import { Combobox, type Suggestion, type Suggestions } from "../../../shared/combobox";
import { $, $opt, esc } from "../../../shared/dom";
import { openDrawer } from "../../../shared/drawer";
import { icon } from "../../../shared/icons";
import { markText } from "../../../shared/match";
import { go } from "../../../shared/page";
import { showIcons } from "../../../shared/settings/display";
import { homePath } from "../../../shared/site-path";
import { stamp } from "../../../shared/stamp";
import { idx } from "../../../shared/view";
import { t, tn } from "../texts";
import { isLootSection, sectionHref } from "../sections";
import { addressOf, findHits, type Hit } from "./hits";

/** Pozycja na końcu wyników: „Wszystkie kategorie ukryte · Pokaż wszystko”. */
const SHOW_ALL = "!showall";

/* ---------- podpowiedzi ---------- */

/** Przedmiot ma znaczek, reszta ikonę: strzałka do działu, cel do maszyny i miejsca. */
function mark({ key, kind }: Hit): string {
  if (!kind) return stamp(key, "row");
  let name: "arrow" | "target" | "bend" = "bend";
  if (key.startsWith("go:")) name = "arrow";
  else if (/^(arc|place):/.test(key)) name = "target";
  return `<span class="${showIcons() ? "itile row amp" : "ampmark"}" aria-hidden="true">${icon(name, 16)}</span>`;
}

function kindOf({ key, kind }: Hit): string {
  const craftable = idx.byOut.has(key) ? t("search.kind.craftable") : "";
  return kind || idx.ITEMS[key]?.type || craftable;
}

const suggestion = (hit: Hit, query: string): Suggestion => ({
  key: hit.key,
  html: `${mark(hit)}<span class="nm">${markText(hit.label, query)}</span><span class="t">${esc(kindOf(hit))}</span>`,
});

/** Ukryte kategorie nie mogą po cichu opróżnić wyników: ostatnia pozycja przywraca wszystkie. */
function hiddenNote(count: number): Suggestion {
  const label = isAllHidden() ? t("search.allHidden") : tn("search.someHidden", count);
  const html = `${icon("warn", 14)}<span>${esc(label)}</span><span class="sep" aria-hidden="true">·</span>`
    + `<span class="act">${t("filters.showAll")}</span>`;
  return { key: SHOW_ALL, html, className: "rec" };
}

function suggest(query: string, typed: string): Suggestions {
  if (!idx) return { rows: [] };
  const { hits, hiddenCount } = findHits(query);
  const rows = hits.map(hit => suggestion(hit, query));
  const none = `<b>${t("search.none", { q: esc(typed) })}</b> ${t("search.none.hint")}`;
  return {
    rows: hiddenCount ? [...rows, hiddenNote(hiddenCount)] : rows,
    none: rows.length ? undefined : none,
  };
}

/* ---------- pole ---------- */

function open(key: string): void {
  if (key === "go:base") openDrawer(BASE_DRAWER, $("#bbtn"));
  else if (isLootSection(key)) location.href = homePath() + sectionHref(key);
  else go(addressOf(key));
}

function bindField(input: HTMLInputElement, list: HTMLElement, prefix: string): void {
  const pick = (key: string, box: Combobox): void => {
    if (key === SHOW_ALL) {
      showAllCategories();
      box.show();
      input.focus();
      return;
    }
    input.value = "";
    box.close();
    input.blur();
    open(key);
  };
  /** Esc przy zamkniętej liście czyści pole, a w pustym z niego wychodzi. */
  const onEscape = (): void => {
    if (input.value) input.value = "";
    else input.blur();
  };
  new Combobox({ input, list, prefix, suggest, pick, onEscape, opensOnFocus: true });
}

/** Duże pole; rysuje się od nowa z każdym widokiem. */
export const searchBox = (): string => `<div class="search big" id="hsearch">
        ${icon("search", 20)}
        <input id="hq" type="search" role="combobox" aria-expanded="false" aria-controls="hsugg" aria-autocomplete="list"`
  + ` autocomplete="off" spellcheck="false" placeholder="${esc(t("home.search.ph"))}" aria-label="${esc(t("search.aria"))}">
        <ul id="hsugg" class="sugg" role="listbox" aria-label="${esc(t("search.results"))}" hidden></ul>
      </div>`;

export function bindSearchBox(): void {
  bindField($<HTMLInputElement>("#hq"), $("#hsugg"), "h");
}

const EDITABLE = "input, textarea, select, [contenteditable]";

/** Klawisz „/” przechodzi do wyszukiwarki: do pola samej strony, gdy je ma (data-slash i duże pole atlasu). */
function onSlash(event: KeyboardEvent): void {
  if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
  const isBusy = document.activeElement?.matches(EDITABLE) || document.querySelector("dialog[open]");
  if (isBusy) return;
  event.preventDefault();
  const field = $opt("#hq, [data-slash]") || $("#q");
  field.focus();
}

export function bindHeaderSearch(): void {
  bindField($<HTMLInputElement>("#q"), $("#sugg"), "o");
  document.addEventListener("keydown", onSlash);
}
