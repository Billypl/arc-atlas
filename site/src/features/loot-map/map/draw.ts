// All markers of the open map.
import type L from "leaflet";
import { highlightOf } from "../../../game/loot-map/pools";
import { redraw, select } from "../page";
import { lootMap, state } from "../state";
import { drawMessage } from "./message";
import { drawPoints } from "./points";
import { FADED, areFansOutdated, drawSpots } from "./spots";
import { lineLayer, pointLayer, stage } from "./stage";

export function drawMarkers(): void {
  lineLayer.clearLayers();
  pointLayer.clearLayers();
  const highlight = highlightOf(lootMap, state.selected);
  // spots of the current level go above the other levels' outlines, and win the click where they overlap
  const top: L.Layer[] = [];
  drawPoints(highlight ? FADED : 1, top);
  drawSpots(highlight, top);
  for (const layer of top) layer.addTo(pointLayer);
  drawMessage(pointLayer.getLayers().length === 0);
}

export function bindMarkers(): void {
  stage.on("click", () => select(null));
  stage.on("zoomend", () => {
    if (lootMap && areFansOutdated()) redraw();
  });
}
