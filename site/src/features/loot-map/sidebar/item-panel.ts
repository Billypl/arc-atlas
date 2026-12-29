// Search by item: what the query finds, and the containers that can hold the picked one.
import { containersOf, spotCount, type ContainerKind, type FoundItem } from "../../../game/loot-map/containers";
import { FAMILY } from "../../../game/loot-map/families";
import type { LootItem } from "../../../game/loot-map/types";
import { el } from "../../../shared/el";
import { getLang } from "../../../shared/i18n";
import { rarityLabel, rarityTag } from "../../../shared/rarity-tag";
import { homePath } from "../../../shared/site-path";
import { clearItem, pickItem } from "../actions";
import { glyph } from "../glyph";
import { itemIcon } from "../item-view";
import { lootMap } from "../state";
import { t, tn } from "../texts";
import { fullName, nameOf } from "../wording";
import { itemSpots } from "./results";

/* ---------- suggestions ---------- */

const SUGGESTED = 6;

function suggestion({ item, index }: FoundItem): HTMLElement {
  const count = spotCount(containersOf(lootMap, index));
  const name = nameOf(item.name);
  const where = count ? tn("find.item.where", count) : t("find.item.nowhere");
  const rarity = item.rarity && rarityLabel(item.rarity);
  const button = el("button", {
    class: "res item",
    "data-key": `loot:${index}`,
    onclick: () => pickItem(index),
    "aria-label": [name, t("find.item"), rarity, where].filter(Boolean).join(", "),
  });
  const spots = el("span", { class: "ct" }, count ? tn("find.item.spots", count) : t("find.item.none"));
  button.append(itemIcon(item), el("span", { class: "nm" }, name), spots);
  return el("li", {}, button);
}

/** Items whose name matches the search: picking one shows the containers that can hold it. */
export function suggestions(found: FoundItem[]): HTMLElement {
  const rest = found.length - SUGGESTED;
  return el("section", { class: "results", "aria-label": t("find.items.aria") },
    el("h3", {}, t("find.items")),
    el("ul", {}, found.slice(0, SUGGESTED).map(suggestion)),
    rest > 0 && el("p", { class: "more-res" }, tn("find.items.more", rest)));
}

/* ---------- the picked item ---------- */

function kindItem({ group, row, count }: ContainerKind): HTMLElement {
  const name = el("span", { class: "nm" }, fullName(row ?? group), el("small", {}, ` ${nameOf(group.category)}`));
  return el("li", {}, glyph(FAMILY[group.family].shape, row?.color ?? group.color), name, el("span", { class: "ct" }, String(count)));
}

let isListOpen = false;

/** Folded: on the map the spots are the point; one by one they are for the keyboard and the screen reader. */
function spotList(total: number): HTMLElement {
  const list = el("details", { class: "loot-spots", open: isListOpen }, el("summary", {}, tn("item.list", total)), itemSpots());
  list.addEventListener("toggle", () => {
    isListOpen = list.open;
  });
  return list;
}

/** The other language's name too: guides and the wiki use the English one. */
const otherName = ({ name }: LootItem): string => getLang() === "pl" ? name.en : "";

function heading(item: LootItem, kinds: ContainerKind[], total: number): HTMLElement {
  const where = kinds.length ? `${tn("item.kinds", kinds.length)} · ${tn("find.item.where", total)}` : t("find.item.nowhere");
  const facts = [otherName(item), where].filter(Boolean).join(" · ");
  const close = t("item.back");
  return el("div", { class: "loot-head" }, itemIcon(item, 44),
    el("div", {}, el("h3", {}, nameOf(item.name)), item.rarity && rarityTag(item.rarity)),
    el("button", { class: "btn ico", "aria-label": close, title: close, onclick: clearItem }, "×"),
    el("p", { class: "muted" }, facts));
}

const atlasLink = (page: string): HTMLElement =>
  el("p", { class: "to-atlas" }, el("a", { href: `${homePath()}#${page}` }, t("item.atlas")));

const oddsNote = (): HTMLElement => el("details", { class: "odds-note" },
  el("summary", {}, `${t("item.odds")} `, el("span", { class: "why" }, t("item.odds.why"))),
  el("p", {}, t("item.odds.text")));

/** The kinds of container that can hold the item on this map, then their spots. */
export function itemPanel(item: LootItem, index: number): HTMLElement {
  const kinds = containersOf(lootMap, index);
  const total = spotCount(kinds);
  return el("section", { class: "loot", "aria-label": t("item.aria", { name: nameOf(item.name) }) },
    heading(item, kinds, total),
    item.atlas && atlasLink(item.atlas),
    oddsNote(),
    kinds.length > 0 && el("ul", { class: "loot-kinds" }, kinds.map(kindItem)),
    kinds.length > 0 && spotList(total));
}
