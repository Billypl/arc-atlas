// Details of a container that the server fills.
import type { Container, Slot } from "../../../game/encyclopedia/types";
import { el } from "../../../shared/el";
import { nameOf } from "../../../shared/i18n/name-of";
import { containerPicture } from "../pictures";
import { t, tn } from "../texts";
import { otherName, percent } from "../wording";
import { facts, heading, openPanel } from "./panel";

const slotRow = ({ count, probability }: Slot): HTMLElement =>
  el("div", {}, tn("enc.slot", count, { p: percent(probability) }));

const lootData = (isKnown: boolean): HTMLElement => isKnown
  ? el("span", {}, t("enc.lootData.known"))
  : el("span", { class: "server-only" }, t("enc.lootData.server"));

export function openContainer({ name, thumb, dynamicLootType, containerTags, slots, lootTableKnown }: Container): void {
  openPanel(
    containerPicture(thumb, nameOf(name), { class: "detail-icon" }),
    heading(nameOf(name), otherName(name)),
    facts([
      [t("enc.lootType"), dynamicLootType],
      [t("enc.tags"), containerTags.join(", ")],
      [t("enc.slots"), slots.length > 0 && el("div", {}, slots.map(slotRow))],
      [t("enc.lootData"), lootData(lootTableKnown)],
    ]));
}
