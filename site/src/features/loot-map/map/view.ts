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

/** Zooming out stops where the map fills the view; panning stops a little past its edge. */
function limitView(): void {
  if (!whole) return;
  const covered = coveredBottom();
  stage.setMinZoom(-3); // getBoundsZoom doesn't go below the smallest zoom
  const zoom = Math.floor(stage.getBoundsZoom(whole, false, L.point(0, covered)) / 0.25) * 0.25;
  stage.setMinZoom(Math.min(zoom, stage.getMaxZoom()));
  // room below the map for the sheet (one unit of the map is 2^zoom px)
  const bounds = whole.pad(0.2);
  stage.setMaxBounds(bounds.extend([bounds.getSouth() - covered / 2 ** zoom, bounds.getWest()]));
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

/** A card on a phone covers the lower part of the map: keeps the selected spot in the visible part. */
export function revealSelected(): void {
  const place = phone.matches && state.selected && placeOf(state.selected);
  if (!place) return;
  const covered = $("#info").offsetHeight + 24;
  stage.panInside(onMap(place), { paddingTopLeft: [24, 24], paddingBottomRight: [24, covered] });
}

export function flyTo(place: Position): void {
  const zoom = Math.max(stage.getZoom(), 1.5);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) stage.setView(onMap(place), zoom);
  else stage.flyTo(onMap(place), zoom, { duration: 0.5 });
}

export function bindView(): void {
  stage.on("resize", limitView);
}
