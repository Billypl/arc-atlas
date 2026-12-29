// The whole map: every level image plus every spot (on Stella Montis the lower level reaches past the upper image).
import L from "leaflet";
import type { Position, Selection } from "../../../game/loot-map/types";
import { $ } from "../../../shared/dom";
import { lootMap, state } from "../state";
import { layerBounds, onMap, phone, stage } from "./stage";

let whole: L.LatLngBounds | null = null;

/** On a phone the bottom sheet covers the lower part of the map: the map fits into the part above it. */
const coveredBottom = (): number => phone.matches ? $("#side").offsetHeight : 0;

export function showWhole(): void {
  if (whole) stage.fitBounds(whole, { animate: false, paddingBottomRight: [0, coveredBottom()] });
}

/** Zooming out stops where the map fills the view. */
function limitZoom(): void {
  if (!whole) return;
  stage.setMinZoom(-3); // getBoundsZoom doesn't go below the smallest zoom
  const zoom = Math.floor(stage.getBoundsZoom(whole, false, L.point(0, coveredBottom())) / 0.25) * 0.25;
  stage.setMinZoom(Math.min(zoom, stage.getMaxZoom()));
}

/** Panning stops a little past the map's edge. */
function limitView(): void {
  if (!whole) return;
  limitZoom();
  // room below the map for the sheet (one unit of the map is 2^zoom px)
  const bounds = whole.pad(0.2);
  stage.setMaxBounds(bounds.extend([bounds.getSouth() - coveredBottom() / 2 ** stage.getMinZoom(), bounds.getWest()]));
}

/** For a map that opens. */
export function fitMap(): void {
  const { layers, spawners, groups } = lootMap;
  const bounds = L.latLngBounds(layers.flatMap(layerBounds));
  for (const { center } of spawners) bounds.extend(onMap(center));
  for (const { points } of groups.filter(({ kind }) => kind !== "socket")) {
    for (const point of points) bounds.extend(onMap(point));
  }
  whole = bounds.pad(0.04);
  limitView();
  showWhole();
}

export function placeOf(selected: Selection): Position | undefined {
  if (selected.type === "spawner") return lootMap.spotById.get(selected.id)?.center;
  const point = lootMap.groupById.get(selected.group)?.points[selected.i];
  return point && [point[0], point[1], point[2]];
}

const MARGIN = 24;

/** The docked card takes a part of the map's width, and gives it back. */
function resizeStage(): void {
  // with the old limits Leaflet would start sliding the map back into them, over what onResize does
  stage.setMaxBounds(undefined);
  stage.invalidateSize({ pan: false });
  limitView();
}

/** Keeps the selected spot in sight, beside the docked card or above the one that covers the lower part on a phone. */
export function revealSelected(): void {
  resizeStage();
  const place = state.selected && placeOf(state.selected);
  if (!place) return;
  const covered = phone.matches ? $("#info").offsetHeight : 0;
  stage.panInside(onMap(place), { paddingTopLeft: [MARGIN, MARGIN], paddingBottomRight: [MARGIN, covered + MARGIN] });
}

/** Brings the place to the middle of what the card leaves of the map. */
export function flyTo(place: Position): void {
  const zoom = Math.max(stage.getZoom(), 1.5);
  const covered = phone.matches ? $("#info").offsetHeight : 0;
  const center = stage.unproject(stage.project(onMap(place), zoom).add([0, covered / 2]), zoom);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) stage.setView(center, zoom);
  else stage.flyTo(center, zoom, { duration: 0.5 });
}

/** A map shown whole stays whole in its new size. */
function onResize(): void {
  const wasWhole = stage.getZoom() <= stage.getMinZoom();
  stage.setMaxBounds(undefined);
  limitZoom();
  if (wasWhole) showWhole();
  limitView();
}

export function bindView(): void {
  stage.on("resize", onResize);
}
