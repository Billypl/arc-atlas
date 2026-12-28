/* ---------- rysowanie strony: ramka, nagłówek, panel i dok ---------- */
import type { PanelMode } from "../shared/page";
import { $ } from "../shared/dom";
import { renderDock } from "../features/loot-list/dock/dock";
import { CALC } from "../shared/settings/list";
import { renderHead } from "../features/items/page/head";
import { sectionOf, type Route } from "../shared/route";
import { V } from "../shared/view";
import { PAGES } from "./pages";
import { paintTabs } from "./tabs";

const SITE = "ARC Raiders Crafting Atlas";

let current: Route = { view: "home", id: "" };

export function renderPanel(mode?: PanelMode): void {
  PAGES[V.view].draw($("#panel"), mode);
}

export function renderItemHead(): void {
  if (V.view === "item") renderHead();
}

/** Panel jest zakładką tylko na stronie przedmiotu. */
function paintPanelRole(isItem: boolean): void {
  const panel = $("#panel");
  panel.removeAttribute("aria-busy");
  if (isItem) {
    panel.setAttribute("role", "tabpanel");
  } else {
    panel.removeAttribute("role");
    panel.removeAttribute("aria-labelledby");
  }
}

function paintTitle(title: string): void {
  document.title = title ? `${title} · ${SITE}` : SITE;
}

/** Zaznacza dział w nagłówku: „page”, gdy to dokładnie ta strona, „true”, gdy strona w tym dziale. */
function markSection(): void {
  const section = sectionOf(current);
  const address = "#" + location.hash.slice(1);
  for (const link of document.querySelectorAll<HTMLElement>("#top [data-sec]")) {
    const isHere = link.getAttribute("href") === address;
    if (link.dataset.sec === section) link.setAttribute("aria-current", isHere ? "page" : "true");
    else link.removeAttribute("aria-current");
  }
}

/** Liczba celów Listy w obu wejściach do niej: przycisku w pasku (< 1100 px) i linku w nawigacji (≥ 1100 px). */
function paintListCount(): void {
  const { length } = CALC.list;
  for (const id of ["#lcount", "#ncount"]) $(id).textContent = length ? String(length) : "";
}

export function render(): void {
  const page = PAGES[V.view];
  const isItem = V.view === "item";
  document.body.dataset.view = V.view;
  document.body.dataset.dock = page.hasDock ? "on" : "off";
  $("#tabs").hidden = !isItem;
  $("#head").hidden = !page.hasHead;
  paintPanelRole(isItem);
  if (page.title) paintTitle(page.title());
  markSection();
  if (isItem) {
    renderHead();
    paintTabs();
  }
  renderPanel();
  renderDock();
  paintListCount();
}

/** Po każdej zmianie Listy: dok, licznik i strona, która ją pokazuje (pełna Lista, strona główna). */
export function refreshList(): void {
  renderDock();
  paintListCount();
  if (V.view === "list" || V.view === "home") renderPanel();
}

/** Rysuje stronę spod nowego adresu. */
export function show(route: Route): void {
  current = route;
  render();
}
