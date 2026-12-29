// Details of an item.
import { guessedContainers, tableName } from "../../../game/encyclopedia/drops";
import type { Container, Item, TableHit } from "../../../game/encyclopedia/types";
import { el } from "../../../shared/el";
import { nameOf } from "../../../shared/i18n/name-of";
import { rarityTag } from "../../../shared/rarity-tag";
import { encyclopedia } from "../data";
import { containerPicture, itemPicture, plate } from "../pictures";
import { selectItem } from "../selection";
import { t } from "../texts";
import { otherName, stack, valueName } from "../wording";
import { facts, heading, openPanel, section } from "./panel";

function itemFacts(item: Item): HTMLElement {
  const { category, subcategory, type, weight, maxStack, maps, tags, source } = item;
  return facts([
    [t("enc.rarity"), rarityTag(item.rarity)],
    [t("enc.category"), category && valueName(category)],
    [t("enc.subcategory"), subcategory && valueName(subcategory)],
    [t("enc.type"), type && valueName(type)],
    [t("enc.weight"), weight !== null && `${weight} kg`],
    [t("enc.stackSize"), maxStack !== null && String(maxStack)],
    [t("enc.maps"), maps.join(", ")],
    [t("enc.id"), el("code", {}, item.id)],
    [t("enc.tags"), tags.length > 0 && el("div", { class: "detail-tags" }, tags.join(", "))],
    [t("enc.data"), source === "basic" && el("span", { class: "server-only" }, t("enc.data.partial"))],
  ]);
}

const tableRow = (hit: TableHit): HTMLElement =>
  el("li", {}, el("strong", {}, tableName(hit.table)), " ", el("span", { class: "stack-range" }, `× ${stack(hit)}`));

const containerRow = ({ thumb, name }: Container): HTMLElement =>
  el("div", { class: "container-mini" },
    containerPicture(thumb, nameOf(name), { class: "container-mini-thumb" }),
    el("span", {}, nameOf(name)));

export function openItem(item: Item): void {
  const { name, foundIn } = item;
  const guessed = guessedContainers(item, encyclopedia.containers);
  selectItem(item.id);
  openPanel(
    itemPicture(item, { class: `detail-icon ${plate(item)}` }),
    heading(nameOf(name), otherName(name)),
    itemFacts(item),
    foundIn.length > 0 && section(t("enc.found"), el("ul", { class: "found-in-list" }, foundIn.map(tableRow))),
    guessed.length > 0 && section(t("enc.guessed"),
      guessed.map(containerRow),
      el("div", { class: "server-only" }, t("enc.guessed.note"))));
}
