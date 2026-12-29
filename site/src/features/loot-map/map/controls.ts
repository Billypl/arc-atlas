// The buttons in the bottom right corner: levels, zoom, the whole map.
import L from "leaflet";
import { el } from "../../../shared/el";
import { svg } from "../glyph";
import { levelBanner } from "./levels";
import { mapMessage } from "./message";
import { stage } from "./stage";
import { showWhole } from "./view";

const CORNERS = "M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4";

function wholeButton(): HTMLElement {
  const sign = svg("path", { d: CORNERS, fill: "none", stroke: "currentColor", "stroke-width": 1.6 });
  const button = el("a", {
    class: "whole",
    href: "#",
    role: "button",
    "data-i18n-title": "whole.show",
    "data-i18n-aria-label": "whole.show",
    onclick: event => {
      event.preventDefault();
      showWhole();
    },
  }, svg("svg", { viewBox: "0 0 16 16", "aria-hidden": "true" }, sign));
  return el("div", { class: "leaflet-bar" }, button);
}

/** A vertical stack in physical order: the top level on top. */
const levelSwitch = (): HTMLElement =>
  el("div", { id: "levels", class: "leaflet-bar levels", role: "radiogroup", "data-i18n-aria-label": "level.switch", hidden: true });

function addControl(element: HTMLElement): void {
  L.DomEvent.disableClickPropagation(element);
  const control = new L.Control({ position: "bottomright" });
  control.onAdd = () => element;
  control.addTo(stage);
}

/** Each next one stands above the last. */
export function addControls(): void {
  addControl(wholeButton());
  L.control.zoom({ position: "bottomright" }).addTo(stage);
  addControl(levelSwitch());
  L.DomEvent.disableClickPropagation(mapMessage);
  L.DomEvent.disableScrollPropagation(mapMessage);
  stage.getContainer().append(levelBanner, mapMessage);
}
