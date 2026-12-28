// Spis miejsc (#places) z mapami, na których stoją.
import type { Place } from "../../game/place-types";
import { esc } from "../../shared/dom";
import { getLang } from "../../shared/i18n";
import { loadFailed, loading } from "../../shared/load-state";
import { V } from "../../shared/view";
import { loadPlaces, mapNames, places } from "./data";
import { plain } from "./rich-text";
import { t, type Key } from "./texts";

function placeRow(place: Place): string {
  const lead = plain(t(`place.${place.id}.lead` as Key));
  return `<li><a href="#place-${place.id}"><b>${esc(place.name[getLang()])}</b>`
    + `<span class="hp">${mapNames(place).map(esc).join(", ")}</span><span class="d">${lead}</span></a></li>`;
}

export function renderPlaces(): string {
  if (!places) return loading();
  return `<header class="arc-h"><h1>${t("place.title")}</h1></header>`
    + `<ul class="pl-all">${places.places.map(placeRow).join("")}</ul>`;
}

export function bindPlaces(redraw: () => void): void {
  if (places) return;
  loadPlaces().then(() => {
    if (V.view === "places") redraw();
  }).catch(loadFailed);
}
