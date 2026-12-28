/*
 * The Leaflet map. Its units are those of the in-game map square: 0, 0 to 1000, 1000 is what the game's own map shows
 * (DA_*_MapWidgetMetaData: WorldPosition, WorldSize).
 */
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { Layer } from "../../../game/loot-map/types";
import { lootMap } from "../state";

const SIDE = 1000;

/** The sidebar is a sheet at the bottom of the map. */
export const phone = matchMedia("(max-width: 760px)");

export const stage = L.map("map", {
  crs: L.CRS.Simple,
  minZoom: -1.5,
  maxZoom: 4,
  zoomSnap: 0.25,
  zoomDelta: 0.5,
  attributionControl: false,
  zoomControl: false,
  maxBoundsViscosity: 0.9,
});

// on touch screens the area around a marker that takes a tap is about 44 px wide (the drawn marker stays small)
const TOLERANCE = matchMedia("(pointer: coarse)").matches ? 16 : 5;
export const renderer = L.canvas({ padding: 0.5, tolerance: TOLERANCE });

export const imageLayer = L.layerGroup().addTo(stage);
export const lineLayer = L.layerGroup().addTo(stage);
export const pointLayer = L.layerGroup().addTo(stage);

type Place = readonly [x: number, y: number, ...rest: unknown[]];

/** A place in the game's units on the map. */
export function onMap([x, y]: Place): [lat: number, lng: number] {
  const { pos, size } = lootMap.widget;
  return [-((y - pos[1]) / size[1]) * SIDE, ((x - pos[0]) / size[0]) * SIDE];
}

/** The other way round: a place on the map in the game's units. */
export function inGame({ lat, lng }: L.LatLng): { x: number; y: number } {
  const { pos, size } = lootMap.widget;
  return { x: pos[0] + (lng / SIDE) * size[0], y: pos[1] - (lat / SIDE) * size[1] };
}

export function layerBounds({ rect: [x, y, width, height] }: Layer): [[number, number], [number, number]] {
  return [[-(y + height) * SIDE, x * SIDE], [-y * SIDE, (x + width) * SIDE]];
}
