// Parts that every card has.
import { FAMILY } from "../../../game/loot-map/families";
import type { Group, Position } from "../../../game/loot-map/types";
import { el, type Children } from "../../../shared/el";
import { glyph } from "../glyph";
import { t } from "../texts";
import { thumbImage, thumbOf } from "../thumbs";
import { fullName, levelName } from "../wording";

/** The object's picture (the game model alone; the render below shows the spot), its name, family and level. */
export function heading(group: Group, note: string, level: number): HTMLElement {
  const src = thumbOf(group);
  const sign = src ? thumbImage(src, "thumb") : glyph(FAMILY[group.family].shape, group.color);
  const text = [note, levelName(level)].filter(Boolean).join(" · ");
  return el("div", { class: "card-name" }, sign,
    el("div", {}, el("h2", { id: "info-title" }, fullName(group)), el("p", { class: "muted" }, text)));
}

/** The answer in one line: a big number or word, and what it means. */
export const verdict = (answer: string, meaning: string): HTMLElement =>
  el("p", { class: "verdict" }, el("b", {}, answer), " ", el("span", {}, meaning));

export const block = (title: string, ...content: Children[]): HTMLElement =>
  el("section", { class: "card-block" }, el("h3", {}, title), content);

export const muted = (...text: Children[]): HTMLElement => el("p", { class: "muted" }, text);

/** Rows of a list of facts, copied from the game's data. One without a value is left out. */
export const facts = (rows: [name: string, value: string | null][]): HTMLElement =>
  el("dl", { class: "card-facts" }, rows.filter(([, value]) => value).map(([name, value]) => [el("dt", {}, name), el("dd", {}, value)]));

/** A number, what it is about and a bar; a full bar is a chance of 1. */
export const bars = (rows: [name: string, chance: number, text: string][]): HTMLElement =>
  el("ul", { class: "bars" }, rows.map(([name, chance, text]) => el("li", { class: chance ? "" : "none" },
    el("b", {}, text),
    el("span", {}, name),
    el("i", { style: `--part:${(chance * 100).toFixed(1)}%`, "aria-hidden": "true" }))));

export const metres = (place: Position): string => `${place.map(value => (value / 100).toFixed(0)).join(", ")} m`;

let isOpen = false;

/** How the game picks the spot; stays open while the player switches cards. */
export function details(...content: Children[]): HTMLElement {
  const box = el("details", { class: "rolls", open: isOpen }, el("summary", {}, t("roll.title")), content);
  box.addEventListener("toggle", () => {
    isOpen = box.open;
  });
  return box;
}
