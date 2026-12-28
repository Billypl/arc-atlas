// Parts that every card has.
import { FAMILY } from "../../../game/loot-map/families";
import { fullName } from "../../../game/loot-map/names";
import type { Group, Position } from "../../../game/loot-map/types";
import { el, type Children } from "../../../shared/el";
import { glyph } from "../glyph";
import { thumbImage, thumbOf } from "../thumbs";
import { levelName } from "../wording";

/** The object's picture (the game model alone; the render further down shows the spot), its name, family and level. */
export function heading(group: Group, note: string, level: number): HTMLElement {
  const src = thumbOf(group);
  const sign = src ? thumbImage(src, "thumb sm") : glyph(FAMILY[group.family].shape, group.color);
  const text = [note, levelName(level)].filter(Boolean).join(" · ");
  return el("header", { class: "card-head" }, sign,
    el("div", {}, el("h2", { id: "info-title" }, fullName(group)), el("p", { class: "muted" }, text)));
}

export const note = (...text: Children[]): HTMLElement => el("p", { class: "note" }, text);

/** Rows of a list of facts, copied from the game's data. One without a value is left out. */
export const facts = (rows: [name: string, value: string | null][]): Children[] =>
  rows.filter(([, value]) => value).map(([name, value]) => [el("dt", {}, name), el("dd", { class: "mono" }, value)]);

export const metres = (place: Position): string => `${place.map(value => (value / 100).toFixed(0)).join(", ")} m`;

let isOpen = false;

/** How the game picks the spot; stays open while the player switches cards. */
export function details(...content: Children[]): HTMLElement {
  const box = el("details", { class: "more", open: isOpen }, el("summary", {}, "Details: how the game rolls it"), content);
  box.addEventListener("toggle", () => {
    isOpen = box.open;
  });
  return box;
}
