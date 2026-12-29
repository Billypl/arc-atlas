// The encyclopedia (loot/items.html): items, containers and loot tables from the game files.
import { $, all } from "../../shared/dom";
import { paintTexts } from "../../shared/i18n/paint";
import { drawContainers } from "./containers";
import { encyclopedia, loadEncyclopedia } from "./data";
import { closePanel } from "./detail/panel";
import { bindItems, drawItems, fillFilters } from "./items";
import { drawTables } from "./tables";
import { t, tn } from "./texts";
import "./items.css";

const TABS = { items: drawItems, containers: drawContainers, tables: drawTables };
type Tab = keyof typeof TABS;

let tab: Tab = "items";

const draw = (): void => TABS[tab]();

function openTab(name: Tab): void {
  tab = name;
  for (const button of all(".tab")) button.setAttribute("aria-selected", String(button.dataset.tab === name));
  for (const page of all(".enc-page")) page.hidden = page.id !== `p-${name}`;
  $(".enc-tools").hidden = name !== "items";
  closePanel();
  draw();
}

function paintOwn(): void {
  document.title = t("enc.pageTitle");
  paintTexts(key => t(key as "enc.title"));
}

function showData(): void {
  const { items, containers } = encyclopedia;
  $("#meta").textContent = `${tn("enc.count.items", items.length)} · ${tn("enc.count.containers", containers.length)}`;
  fillFilters();
  draw();
}

/** For a new language: the open panel closes, its text would stay in the old one. */
export function repaint(): void {
  paintOwn();
  closePanel();
  if (encyclopedia.items.length) showData();
}

function showError({ message }: Error): void {
  $("#meta").textContent = t("enc.noData", { error: message });
}

export function start(): void {
  paintOwn();
  for (const button of all(".tab")) button.addEventListener("click", () => openTab(button.dataset.tab as Tab));
  bindItems(draw);
  $("#detail-close").addEventListener("click", closePanel);
  document.addEventListener("keydown", ({ key }) => {
    if (key === "Escape") closePanel();
  });
  openTab("items");
  loadEncyclopedia().then(showData).catch(showError);
}
