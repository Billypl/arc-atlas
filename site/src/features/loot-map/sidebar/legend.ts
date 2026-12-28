// The "?" window: how to read the map.
import { FAMILIES } from "../../../game/loot-map/families";
import { $ } from "../../../shared/dom";
import { el } from "../../../shared/el";
import { glyph } from "../glyph";

const accent = (): SVGElement => glyph("circle", "var(--accent)");
const row = (sign: Element, text: string): HTMLElement => el("li", {}, sign, el("span", {}, text));

const shapes = (): HTMLElement[] => FAMILIES.filter(({ id }) => id !== "socket")
  .map(({ shape, title }) => row(glyph(shape, "var(--text)"), title));

const markers = (): HTMLElement[] => [
  row(el("span", { class: "lg-fade" }, accent(), accent()), "Brighter = higher chance it spawns in a normal round"),
  row(el("span", { class: "lg-event" }, accent()), "Light ring = only during a map condition (hover for which)"),
  row(el("span", { class: "lg-hollow" }, accent()), "Hollow = spawned by a script or quest, not by the loot roll"),
  row(el("span", { class: "lg-level" }, accent()),
    "Dashed outline = on another level (maps with levels); click it to go there"),
  row(el("span", { class: "lg-fan" }), "Zoom in to see the fan of points a spawner picks one from"),
  row(glyph("dot", "#7bd389"), "Small dots = containers in furniture and equipment (possible spots, off by default)"),
];

export function drawLegend(): void {
  $("#legend").replaceChildren(
    el("h3", {}, "Shape = what it is"),
    el("ul", {}, shapes()),
    el("h3", {}, "Reading the markers"),
    el("ul", {}, markers()),
    el("p", {}, "Click a marker to highlight its whole pool. Press / to search, Esc to close."));
  const help = $<HTMLDetailsElement>("#help");
  document.addEventListener("click", ({ target }) => {
    if (!help.contains(target as Node)) help.open = false;
  });
}
