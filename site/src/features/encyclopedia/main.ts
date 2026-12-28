// The encyclopedia (loot/items.html): items, containers and loot tables from the game files.
import { $, all } from "../../shared/dom";
import { drawContainers } from "./containers";
import { encyclopedia, loadEncyclopedia } from "./data";
import { closePanel } from "./detail/panel";
import { bindItems, drawItems, fillFilters } from "./items";
import { drawTables } from "./tables";

const TABS = { items: drawItems, containers: drawContainers, tables: drawTables };
type Tab = keyof typeof TABS;

let tab: Tab = "items";

const draw = (): void => TABS[tab]();

function openTab(name: Tab): void {
  tab = name;
  for (const button of all(".tab")) button.classList.toggle("on", button.dataset.tab === name);
  for (const page of all(".page")) page.classList.toggle("active", page.id === `p-${name}`);
  closePanel();
  draw();
}

async function start(): Promise<void> {
  await loadEncyclopedia();
  const { items, containers } = encyclopedia;
  $("#meta").textContent = `${items.length} items · ${containers.length} containers`;
  fillFilters();
  draw();
}

for (const button of all(".tab")) button.addEventListener("click", () => openTab(button.dataset.tab as Tab));
bindItems(draw);
$("#detail-close").addEventListener("click", closePanel);
document.addEventListener("keydown", ({ key }) => {
  if (key === "Escape") closePanel();
});
openTab("items");
void start();
