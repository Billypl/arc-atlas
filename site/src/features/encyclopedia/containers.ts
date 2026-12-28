// The containers page: the ones the server fills, then families of containers in the environment.
import { tableName } from "../../game/encyclopedia/drops";
import type { Container, ContainerFamily, Slot } from "../../game/encyclopedia/types";
import { $ } from "../../shared/dom";
import { el, nodes, type Children } from "../../shared/el";
import { encyclopedia } from "./data";
import { openContainer } from "./detail/container";
import { openFamily } from "./detail/family";
import { containerPicture } from "./pictures";
import { percent } from "./wording";

const EXAMPLES = 3;

const thumb = (file: string | undefined, name: string): HTMLElement | false =>
  containerPicture(file, name, { class: "container-thumb", loading: "lazy" });

/** Wider segments for likelier counts. */
const slotBar = (slots: Slot[]): HTMLElement =>
  el("div", { class: "slot-bar" }, slots.map(({ count, probability }) =>
    el("div", { class: "slot-seg", style: `flex: ${probability}` }, `${count}× ${percent(probability)}`)));

function containerCard(container: Container): HTMLElement {
  const { name, dynamicLootType, slots, notes, lootTableKnown } = container;
  return el("div", { class: "container-card", onclick: () => openContainer(container) },
    thumb(container.thumb, name.en),
    el("h3", {}, name.en),
    name.pl && el("div", { class: "container-name-pl" }, name.pl),
    el("div", { class: "tag" }, dynamicLootType),
    slots.length > 0 && slotBar(slots),
    notes && el("div", { class: "note" }, notes),
    !lootTableKnown && el("div", { class: "server-only" }, "Loot table: server-side only"));
}

function familyCard(group: ContainerFamily): HTMLElement {
  const { family, instanceCount, associatedTables, exampleContainers } = group;
  return el("div", { class: "container-card static", onclick: () => openFamily(group) },
    thumb(group.thumb, family),
    el("h3", {}, family),
    el("div", { class: "tag" }, `${instanceCount} containers`),
    associatedTables.length > 0 && el("div", { class: "sc-tables" },
      el("span", { class: "sc-label" }, "Loot tables:"), ` ${associatedTables.map(tableName).join(", ")}`),
    exampleContainers.length > 0 && el("div", { class: "note" }, exampleContainers.slice(0, EXAMPLES).join(", ")));
}

function families(groups: ContainerFamily[]): Children[] {
  if (!groups.length) return [];
  return [
    el("h2", { class: "section-title" }, `Static containers (${groups.length} families)`),
    el("div", { class: "container-grid" }, groups.map(familyCard)),
  ];
}

export function drawContainers(): void {
  const { containers, staticContainers } = encyclopedia;
  const page = $("#p-containers");
  if (!containers.length) {
    page.replaceChildren(el("p", { class: "empty" }, "No container data loaded. Build encyclopedia.json for enriched data."));
    return;
  }
  page.replaceChildren(...nodes(el("div", { class: "container-grid" }, containers.map(containerCard)), families(staticContainers)));
}
