// Ramka rysunku: przyciski powiększenia, które podpina shared/pan-zoom, i podpowiedź o klawiaturze.
import { esc } from "../../shared/dom";
import { icon, type IconName } from "../../shared/icons";
import { t } from "./texts";

function button(id: string, label: string, picture: IconName): string {
  const name = esc(label);
  return `<button class="btn ico" id="${id}" aria-label="${name}" title="${name}">${icon(picture, 16)}</button>`;
}

export const zoomTools = (): string =>
  `<div class="gtools" role="group" aria-label="${esc(t("zoom.aria"))}">${button("gzi", t("zoom.in"), "plus")}`
  + `${button("gzo", t("zoom.out"), "minus")}${button("gfit", t("zoom.fit"), "fit")}</div>`;

export const zoomKeys = (): string => `<p class="gkeys" id="gkeys">${t("zoom.keys")}</p>`;
