// The "?" window: how to read the map.
import { FAMILIES } from "../../../game/loot-map/families";
import { $ } from "../../../shared/dom";
import { el } from "../../../shared/el";
import { glyph } from "../glyph";
import { t } from "../texts";
import { familyName } from "../wording";

const accent = (): SVGElement => glyph("circle", "var(--accent)");
const row = (sign: Element, text: string): HTMLElement => el("li", {}, sign, el("span", {}, text));

const shapes = (): HTMLElement[] => FAMILIES.filter(({ id }) => id !== "socket")
  .map(({ id, shape }) => row(glyph(shape, "var(--ink)"), familyName(id)));

const markers = (): HTMLElement[] => [
  row(el("span", { class: "lg-fade" }, accent(), accent()), t("legend.bright")),
  row(el("span", { class: "lg-event" }, accent()), t("legend.ring")),
  row(el("span", { class: "lg-hollow" }, accent()), t("legend.hollow")),
  row(el("span", { class: "lg-level" }, accent()), t("legend.dashed")),
  row(el("span", { class: "lg-fan" }), t("legend.fan")),
  row(glyph("dot", "#7bd389"), t("legend.dots")),
];

export function drawLegend(): void {
  $("#legend").replaceChildren(
    el("h3", {}, t("legend.shapes")),
    el("ul", {}, shapes()),
    el("h3", {}, t("legend.markers")),
    el("ul", {}, markers()),
    el("p", {}, t("legend.keys")));
}

/** A click outside closes the window. */
export function bindLegend(): void {
  const help = $<HTMLDetailsElement>("#help");
  document.addEventListener("click", ({ target }) => {
    if (!help.contains(target as Node)) help.open = false;
  });
}
