// The containers page: the ones the server fills, then families of containers in the environment.
import { tableName } from "../../game/encyclopedia/drops";
import type { Container, ContainerFamily, Slot } from "../../game/encyclopedia/types";
import { $ } from "../../shared/dom";
import { el, nodes, type Children } from "../../shared/el";
import { nameOf } from "../../shared/i18n/name-of";
import { encyclopedia } from "./data";
import { openContainer } from "./detail/container";
import { openFamily } from "./detail/family";
import { containerPicture } from "./pictures";
import { t, tn } from "./texts";
import { otherName, percent, valueName } from "./wording";

const EXAMPLES = 3;

const thumb = (file: string | undefined, name: string): HTMLElement | false =>
  containerPicture(file, name, { class: "container-thumb", loading: "lazy" });

/** Wider segments for likelier counts. */
const slotBar = (slots: Slot[]): HTMLElement =>
  el("div", { class: "slot-bar" }, slots.map(({ count, probability }) =>
    el("div", { class: "slot-seg", style: `flex: ${probability}` }, `${count}× ${percent(probability)}`)));

function containerCard(container: Container): HTMLElement {
  const { name, dynamicLootType, slots, lootTableKnown } = container;
  return el("button", { class: "container-card", onclick: () => openContainer(container) },
    thumb(container.thumb, nameOf(name)),
    el("b", {}, nameOf(name)),
    el("small", {}, otherName(name)),
    el("code", {}, dynamicLootType),
    slots.length > 0 && slotBar(slots),
    !lootTableKnown && el("div", { class: "server-only" }, t("enc.server")));
}

function familyCard(group: ContainerFamily): HTMLElement {
  const { family, instanceCount, associatedTables, exampleContainers } = group;
  return el("button", { class: "container-card", onclick: () => openFamily(group) },
    thumb(group.thumb, valueName(family)),
    el("b", {}, valueName(family)),
    el("small", {}, tn("enc.count.containers", instanceCount)),
    associatedTables.length > 0 && el("small", {}, t("enc.family.tables", { names: associatedTables.map(tableName).join(", ") })),
    exampleContainers.length > 0 && el("small", {}, exampleContainers.slice(0, EXAMPLES).join(", ")));
}

function families(groups: ContainerFamily[]): Children[] {
  if (!groups.length) return [];
  return [
    el("h2", { class: "section-title" }, tn("enc.families", groups.length)),
    el("div", { class: "container-grid" }, groups.map(familyCard)),
  ];
}

export function drawContainers(): void {
  const { containers, staticContainers } = encyclopedia;
  const page = $("#p-containers");
  if (!containers.length) {
    page.replaceChildren(el("p", { class: "empty" }, t("enc.containers.none")));
    return;
  }
  page.replaceChildren(...nodes(el("div", { class: "container-grid" }, containers.map(containerCard)), families(staticContainers)));
}
