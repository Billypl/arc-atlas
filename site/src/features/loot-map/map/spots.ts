// Markers of the spawners: the brighter, the higher the chance in a normal round.
import L from "leaflet";
import { FAMILY } from "../../../game/loot-map/families";
import { fullName } from "../../../game/loot-map/names";
import type { Highlight } from "../../../game/loot-map/pools";
import { isEventOnly } from "../../../game/loot-map/rounds";
import type { Group, Spot } from "../../../game/loot-map/types";
import { select } from "../page";
import { isShown, lootMap, state } from "../state";
import { percent, whenText } from "../wording";
import { spotLevel } from "./levels";
import { eventRing, shapeMarker, type MarkerStyle } from "./marker";
import { lineLayer, onMap, pointLayer, renderer, stage } from "./stage";
import { bindTip, otherLevel, tipText } from "./tooltip";

/** Spawners with several possible points draw their fan of points only from this zoom (or when highlighted). */
const FAN_ZOOM = 1;
/** The highlighted pool stands out by size and its light outline; the rest only steps back a little. */
export const FADED = 0.6;

/* ---------- the spot's part in the highlight ---------- */

type Role = "selected" | "member" | "rival" | "plain" | "faded";

const LOOK: Record<Role, { radius: number; weight: number; color: string; opacity: number }> = {
  selected: { radius: 10, weight: 3, color: "#fff", opacity: 1 },
  member: { radius: 8, weight: 2.5, color: "#ffe9a8", opacity: 1 },
  rival: { radius: 6.5, weight: 2, color: "#ffe9a8", opacity: 1 },
  plain: { radius: 6.5, weight: 1.5, color: "#0b0d10", opacity: 1 },
  faded: { radius: 6.5, weight: 1.5, color: "#0b0d10", opacity: FADED },
};

function roleOf({ id }: Spot, highlight: Highlight | null): Role {
  if (!highlight) return "plain";
  if (state.selected?.type === "spawner" && state.selected.id === id) return "selected";
  if (highlight.members.has(id)) return "member";
  return highlight.rivals.has(id) ? "rival" : "faded";
}

const isStrong = (role: Role): boolean => role === "selected" || role === "member";

/* ---------- drawing ---------- */

/** On another level: an outline in the item's colour, dashed; a member of the pool keeps its highlight. */
function outlineStyle({ family, color }: Group, role: Role): MarkerStyle {
  const isMember = role === "member";
  return {
    shape: FAMILY[family].shape,
    radius: isMember ? 7 : 5.5,
    weight: isMember ? 2 : 1.5,
    color,
    opacity: 0.75 * LOOK[role].opacity,
    fillColor: color,
    fillOpacity: 0,
    dashArray: "3 3",
  };
}

function styleOf({ family, color }: Group, { p }: Spot, role: Role): MarkerStyle {
  const look = LOOK[role];
  const style = { shape: FAMILY[family].shape, ...look, fillColor: color };
  // hollow: placed by a script, not by the loot roll
  if (p === null) return { ...style, fillOpacity: 0, color, weight: 2 };
  return { ...style, fillOpacity: (0.3 + 0.7 * p) * look.opacity };
}

/** The points a spawner picks one from. */
function drawFan({ center, points }: Spot, { color }: Group, opacity: number): void {
  const from = onMap(center);
  for (const point of points) {
    const to = onMap(point);
    const line = { renderer, color, weight: 1, opacity: 0.35 * opacity, dashArray: "2 4", interactive: false };
    L.polyline([from, to], line).addTo(lineLayer);
    const dot = { renderer, radius: 1.8, weight: 0, fillColor: color, fillOpacity: 0.75 * opacity, interactive: false };
    L.circleMarker(to, dot).addTo(lineLayer);
  }
}

function drawSpot(spot: Spot, group: Group, role: Role, top: L.Layer[]): void {
  const level = spotLevel(spot);
  const isHere = level === state.level;
  const isOnTop = isHere || role === "selected";
  const at = onMap(spot.center);
  const { opacity } = LOOK[role];
  if (spot.points.length > 1 && isHere && (hasFans() || isStrong(role))) drawFan(spot, group, opacity);

  const marker = shapeMarker(at, isOnTop ? styleOf(group, spot, role) : outlineStyle(group, role));
  const isEvent = spot.p !== null && isEventOnly(spot.whenAll, lootMap.rounds);
  if (isEvent && isOnTop && !isStrong(role)) top.push(eventRing(at, 10, opacity));
  const chance = spot.p === null ? "script" : percent(spot.p);
  bindTip(marker, group, tipText(fullName(group), chance, whenText(spot.whenAll), otherLevel(level)), -6);
  marker.on("click", event => {
    L.DomEvent.stop(event);
    select({ type: "spawner", id: spot.id, pool: spot.activities[0]?.pool ?? null });
  });
  if (isOnTop) top.push(marker);
  else marker.addTo(pointLayer);
}

const hasFans = (): boolean => stage.getZoom() >= FAN_ZOOM;
/** Whether the markers on the screen were drawn with the fans. */
let isWithFans = false;

/** Does the new zoom show or hide the fans? */
export const areFansOutdated = (): boolean => hasFans() !== isWithFans;

/** The best chances last, on top. `top` collects what goes above the outlines of the other levels. */
export function drawSpots(highlight: Highlight | null, top: L.Layer[]): void {
  isWithFans = hasFans();
  for (const spot of lootMap.spots.toSorted((a, b) => (a.p ?? 0) - (b.p ?? 0))) {
    const group = lootMap.groupById.get(spot.group);
    if (isShown(group)) drawSpot(spot, group, roleOf(spot, highlight), top);
  }
}
