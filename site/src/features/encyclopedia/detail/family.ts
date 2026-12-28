// Details of a family of containers in the environment: its loot tables and the items in them.
import { itemsInTables, tableName } from "../../../game/encyclopedia/drops";
import type { ContainerFamily, Item, TableEntry } from "../../../game/encyclopedia/types";
import { el, type Children } from "../../../shared/el";
import { encyclopedia } from "../data";
import { containerPicture, itemPicture, rarityBar } from "../pictures";
import { entryName, stack } from "../wording";
import { openItem } from "./item";
import { heading, openPanel, section } from "./panel";

const SHOWN_ITEMS = 40;
const SHOWN_EXAMPLES = 8;

const entryRow = (entry: TableEntry): HTMLElement =>
  el("li", {}, el("span", {}, entryName(entry)), " ", el("span", { class: "stack-range" }, `${stack(entry)} szt.`));

function table(id: string): Children[] {
  const entries = encyclopedia.lootTables.find(known => known.id === id)?.entries;
  return [
    el("div", { class: "detail-table" }, tableName(id)),
    entries && el("ul", { class: "found-in-list" }, entries.map(entryRow)),
  ];
}

const itemTile = (item: Item): HTMLElement =>
  el("div", { class: "detail-item-tile", title: item.name.en, onclick: () => openItem(item) },
    itemPicture(item, { loading: "lazy" }),
    rarityBar(item));

function drops(tables: string[]): HTMLElement | null {
  const items = itemsInTables(encyclopedia.items, tables);
  if (!items.length) return null;
  const rest = items.length - SHOWN_ITEMS;
  return section(`Possible drops (${items.length} items)`,
    el("div", { class: "detail-item-grid" },
      items.slice(0, SHOWN_ITEMS).map(itemTile),
      rest > 0 && el("div", { class: "detail-more" }, `+${rest} more`)));
}

export function openFamily({ family, thumb, instanceCount, associatedTables, exampleContainers }: ContainerFamily): void {
  const examples = exampleContainers.slice(0, SHOWN_EXAMPLES).join(", ");
  openPanel(
    containerPicture(thumb, family, { class: "detail-icon large" }),
    heading(`${family} Containers`, `${instanceCount} instances`),
    associatedTables.length > 0 && section("Loot tables", associatedTables.map(table)),
    drops(associatedTables),
    examples && section("Example containers", el("div", { class: "detail-examples" }, examples)));
}
