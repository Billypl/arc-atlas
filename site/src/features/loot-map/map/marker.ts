// A circle marker drawn as one of the families' shapes.
import L from "leaflet";
import type { Shape } from "../../../game/loot-map/families";
import { cornersOf } from "./shapes";
import { renderer } from "./stage";

export type MarkerStyle = L.CircleMarkerOptions & { shape: Shape };

/** The parts of Leaflet's canvas markers that its types leave out. */
interface CanvasInternals {
  _drawing: boolean;
  _ctx: CanvasRenderingContext2D;
  _fillStroke(context: CanvasRenderingContext2D, layer: L.Path): void;
}

interface MarkerInternals {
  options: MarkerStyle;
  _point: L.Point;
  _radius: number;
  _pxBounds: L.Bounds;
  _renderer: CanvasInternals;
  _empty(): boolean;
  _clickTolerance(): number;
  _updatePath(): void;
}

const drawCircle = (L.CircleMarker.prototype as unknown as MarkerInternals)._updatePath;

function drawShape(marker: MarkerInternals): void {
  const { _renderer: canvas, _point: center } = marker;
  const corners = cornersOf(marker.options.shape, Math.max(marker._radius, 1));
  if (!corners) {
    drawCircle.call(marker);
    return;
  }
  if (!canvas._drawing || marker._empty()) return;
  const context = canvas._ctx;
  const [first, ...rest] = corners;
  context.beginPath();
  context.moveTo(center.x + first[0], center.y + first[1]);
  for (const [x, y] of rest) context.lineTo(center.x + x, center.y + y);
  context.closePath();
  canvas._fillStroke(context, marker as unknown as L.Path);
}

class ShapeMarker extends L.CircleMarker {
  _updateBounds(): void {
    const marker = this as unknown as MarkerInternals;
    const reach = marker._radius * 1.5 + marker._clickTolerance();
    const corner: L.PointTuple = [reach, reach];
    marker._pxBounds = new L.Bounds(marker._point.subtract(corner), marker._point.add(corner));
  }

  _updatePath(): void {
    drawShape(this as unknown as MarkerInternals);
  }
}

export const shapeMarker = (at: L.LatLngExpression, style: MarkerStyle): L.CircleMarker =>
  new ShapeMarker(at, { renderer, ...style });

/**
 * A spot that exists only under a map condition gets a thin light ring around it. Dashed outlines mean one thing only: a
 * spot on another level.
 */
export const eventRing = (at: L.LatLngExpression, radius: number, opacity: number): L.CircleMarker =>
  L.circleMarker(at, { renderer, radius, weight: 1, color: "#e8ecf1", opacity: 0.85 * opacity, fill: false, interactive: false });
