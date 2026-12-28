// Details of an item.
import { guessedContainers, tableName } from "../../../game/encyclopedia/drops";
import type { Container, Item, TableHit } from "../../../game/encyclopedia/types";
import { el } from "../../../shared/el";
import { encyclopedia } from "../data";
import { containerPicture, itemPicture } from "../pictures";
import { selectItem } from "../selection";
import { stack } from "../wording";
import { facts, heading, openPanel, section } from "./panel";

function itemFacts(item: Item): HTMLElement {
  const { category, subcategory, type, weight, maxStack, maps, tags, source } = item;
  const rarity = item.rarity || "Common";
  return facts([
    ["Rarity", el("span", { class: `rarity-badge ${rarity}` }, rarity)],
    ["Category", category],
    ["Subcategory", subcategory],
    ["Type", type],
    ["Weight", weight !== null && `${weight} kg`],
    ["Max Stack", maxStack !== null && String(maxStack)],
    ["Maps", maps.join(", ")],
    ["Internal ID", el("code", {}, item.id)],
    ["Tags", tags.length > 0 && el("div", { class: "detail-tags" }, tags.join(", "))],
    ["Data", source === "basic" && el("span", { class: "server-only" }, "Partial — run export script for full data")],
  ]);
}

const tableRow = (hit: TableHit): HTMLElement =>
  el("li", {}, el("strong", {}, tableName(hit.table)), " ", el("span", { class: "stack-range" }, `${stack(hit)} szt.`));

const containerRow = ({ thumb, name }: Container): HTMLElement =>
  el("div", { class: "container-mini" },
    containerPicture(thumb, name.en, { class: "container-mini-thumb" }),
    el("span", {}, name.en));

export function openItem(item: Item): void {
  const { name, foundIn } = item;
  const guessed = guessedContainers(item, encyclopedia.containers);
  selectItem(item.id);
  openPanel(
    itemPicture(item, { class: "detail-icon" }),
    heading(name.en, name.pl),
    itemFacts(item),
    foundIn.length > 0 && section("Found in loot tables", el("ul", { class: "found-in-list" }, foundIn.map(tableRow))),
    guessed.length > 0 && section("Possibly found in (server-side)",
      el("div", { class: "container-mini-list" }, guessed.map(containerRow)),
      el("div", { class: "server-only" }, "Exact drop rates are server-side only")));
}
