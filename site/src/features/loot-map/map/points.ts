// Markers of what is there every round and of the possible loot spots in the environment.
import L from "leaflet";
import { FAMILY } from "../../../game/loot-map/families";
import { fullName } from "../../../game/loot-map/names";
import { isReal } from "../../../game/loot-map/rounds";
import type { Group, GroupPoint } from "../../../game/loot-map/types";
import { select } from "../page";
import { isShown, lootMap, state } from "../state";
import { onlyIn } from "../wording";
import { pointLevel } from "./levels";
import { eventRing, shapeMarker, type MarkerStyle } from "./marker";
import { onMap, pointLayer } from "./stage";
import { bindTip, otherLevel, tipText } from "./tooltip";

const DARK = "#0b0d10";

/** While an item is picked its containers are the point of the map: bigger and outlined. */
function sizeOf(isPlaced: boolean): { radius: number; weight: number } {
  if (isPlaced) return { radius: 5.5, weight: 1.5 };
  return state.item === null ? { radius: 2.6, weight: 0 } : { radius: 4.5, weight: 1.5 };
}

function styleOf({ kind, family, color }: Group, isSelected: boolean, isHere: boolean, opacity: number): MarkerStyle {
  const isPlaced = kind === "placed";
  const style: MarkerStyle = {
    shape: FAMILY[family].shape,
    ...sizeOf(isPlaced),
    color: DARK,
    fillColor: color,
    fillOpacity: (isPlaced ? 0.95 : 0.8) * opacity,
    opacity,
  };
  if (isSelected) return { ...style, color: "#fff", weight: 3, radius: 9 };
  if (isHere) return style;
  return { ...style, fillOpacity: 0, color, weight: 1, opacity: 0.6 * opacity, dashArray: isPlaced ? "2 2" : undefined };
}

function drawPoint(group: Group, point: GroupPoint, i: number, opacity: number, top: L.Layer[]): void {
  const { selected } = state;
  const isSelected = selected?.type === "point" && selected.group === group.id && selected.i === i;
  const level = pointLevel(group, i);
  const isHere = level === state.level;
  const at = onMap(point);
  const marker = shapeMarker(at, styleOf(group, isSelected, isHere, opacity));
  const when = onlyIn(point[3]);
  if (when && isHere && !isSelected) top.push(eventRing(at, group.kind === "placed" ? 9 : 5, opacity));
  bindTip(marker, group, tipText(fullName(group), when, otherLevel(level)), -4);
  marker.on("click", event => {
    L.DomEvent.stop(event);
    select({ type: "point", group: group.id, i });
  });
  if (isHere || isSelected) top.push(marker);
  else marker.addTo(pointLayer);
}

/** `top` collects what goes above the outlines of the other levels. */
export function drawPoints(opacity: number, top: L.Layer[]): void {
  for (const kind of ["socket", "placed"]) {
    for (const group of lootMap.groups) {
      if (group.kind !== kind || !isShown(group)) continue;
      group.points.forEach((point, i) => {
        if (isReal(point)) drawPoint(group, point, i, opacity, top);
      });
    }
  }
}
