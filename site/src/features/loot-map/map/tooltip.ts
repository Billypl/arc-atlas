import type { CircleMarker, Tooltip } from "leaflet";
import type { Group } from "../../../game/loot-map/types";
import { esc } from "../../../shared/dom";
import { state } from "../state";
import { thumbOf } from "../thumbs";
import { levelName } from "../wording";
import { stage } from "./stage";

/** What the pointer shows over a marker: the parts that are there, joined with dots. */
export const tipText = (...parts: (string | null)[]): string => parts.filter(Boolean).join(" · ");

/** The level of a spot, when it isn't the one on the screen. */
export const otherLevel = (level: number): string | null => level === state.level ? null : levelName(level);

/**
 * The object's picture above the text when there is one. Its size is fixed, so that Leaflet places the tooltip right
 * before the image has loaded; the image is only fetched when the tooltip opens.
 */
export function bindTip(marker: CircleMarker, group: Group, text: string, above: number): void {
  const src = thumbOf(group);
  const picture = src ? `<img src="${src}" alt="" width="128" height="128"><span>${esc(text)}</span>` : esc(text);
  marker.bindTooltip(picture, { direction: "top", offset: [0, above], className: src ? "thumb-tt" : "" });
}

/** Room for the arrow between the marker and the tooltip. */
const ARROW = 8;

/** How far to move something `width` wide, centred on `x`, so that it stays within the map. */
function shiftInside(x: number, width: number): number {
  const room = stage.getSize().x;
  const left = x - width / 2;
  return Math.max(0, -left) - Math.max(0, left + width - room);
}

/** Above the marker, or below it where the map's edge would cut the tooltip off. */
function place(tooltip: Tooltip): void {
  const at = tooltip.getLatLng();
  const box = tooltip.getElement();
  if (!at || !box) return;
  const { x, y } = stage.latLngToContainerPoint(at);
  const distance = Math.abs((tooltip.options.offset as [number, number])[1]);
  const isAbove = y >= box.offsetHeight + distance + ARROW;
  tooltip.options.direction = isAbove ? "top" : "bottom";
  tooltip.options.offset = [shiftInside(x, box.offsetWidth), isAbove ? -distance : distance];
  tooltip.update();
}

export function bindTips(): void {
  stage.on("tooltipopen", ({ tooltip }) => place(tooltip));
}
