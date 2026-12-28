// Details of a container that the server fills.
import type { Container, Slot } from "../../../game/encyclopedia/types";
import { el } from "../../../shared/el";
import { containerPicture } from "../pictures";
import { percent } from "../wording";
import { facts, heading, openPanel } from "./panel";

const slotRow = ({ count, probability }: Slot): HTMLElement =>
  el("div", {}, `${count} items — ${percent(probability)} chance`);

const lootData = (isKnown: boolean): HTMLElement => isKnown
  ? el("span", { class: "rarity-badge Uncommon" }, "Known")
  : el("span", { class: "server-only" }, "Server-side only — exact drops unknown");

export function openContainer({ name, thumb, dynamicLootType, containerTags, slots, lootTableKnown }: Container): void {
  openPanel(
    containerPicture(thumb, name.en, { class: "detail-icon large" }),
    heading(name.en, name.pl),
    facts([
      ["Loot Type", dynamicLootType],
      ["Tags", containerTags.join(", ")],
      ["Item Slots", slots.length > 0 && el("div", {}, slots.map(slotRow))],
      ["Loot Data", lootData(lootTableKnown)],
    ]));
}
