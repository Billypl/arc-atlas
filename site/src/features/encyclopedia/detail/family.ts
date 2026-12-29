// Details of a family of containers in the environment: its loot tables and the items in them.
import { itemsInTables, tableName } from "../../../game/encyclopedia/drops";
import type { ContainerFamily, Item, TableEntry } from "../../../game/encyclopedia/types";
import { el, type Children } from "../../../shared/el";
import { nameOf } from "../../../shared/i18n/name-of";
import { encyclopedia } from "../data";
import { containerPicture, itemPicture, plate } from "../pictures";
import { t, tn } from "../texts";
import { entryName, stack, valueName } from "../wording";
import { openItem } from "./item";
import { heading, openPanel, section } from "./panel";

const SHOWN_ITEMS = 40;
const SHOWN_EXAMPLES = 8;

const entryRow = (entry: TableEntry): HTMLElement =>
  el("li", {}, el("span", {}, entryName(entry)), " ", el("span", { class: "stack-range" }, `× ${stack(entry)}`));

function table(id: string): Children[] {
  const entries = encyclopedia.lootTables.find(known => known.id === id)?.entries;
  return [
    el("div", { class: "detail-table" }, tableName(id)),
    entries && el("ul", { class: "found-in-list" }, entries.map(entryRow)),
  ];
}

const itemTile = (item: Item): HTMLElement =>
  el("button", { class: `detail-item-tile ${plate(item)}`, title: nameOf(item.name), onclick: () => openItem(item) },
    itemPicture(item, { loading: "lazy" }));

function drops(tables: string[]): HTMLElement | null {
  const items = itemsInTables(encyclopedia.items, tables);
  if (!items.length) return null;
  const rest = items.length - SHOWN_ITEMS;
  return section(tn("enc.drops", items.length),
    el("div", { class: "detail-item-grid" },
      items.slice(0, SHOWN_ITEMS).map(itemTile),
      rest > 0 && el("div", { class: "detail-more" }, t("enc.more", { n: rest }))));
}

export function openFamily({ family, thumb, instanceCount, associatedTables, exampleContainers }: ContainerFamily): void {
  const name = valueName(family);
  const examples = exampleContainers.slice(0, SHOWN_EXAMPLES).join(", ");
  openPanel(
    containerPicture(thumb, name, { class: "detail-icon" }),
    heading(t("enc.family", { name }), tn("enc.count.containers", instanceCount)),
    associatedTables.length > 0 && section(t("enc.tab.tables"), associatedTables.map(table)),
    drops(associatedTables),
    examples && section(t("enc.examples"), el("div", { class: "detail-examples" }, examples)));
}
