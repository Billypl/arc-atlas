import type { CircleMarker } from "leaflet";
import type { Group } from "../../../game/loot-map/types";
import { esc } from "../../../shared/dom";
import { state } from "../state";
import { thumbOf } from "../thumbs";
import { levelName } from "../wording";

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
