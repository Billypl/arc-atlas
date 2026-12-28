// Marker shapes: the canvas markers and the SVG signs in the sidebar share the geometry.
import type { Shape } from "../../../game/loot-map/families";

type Corner = [x: number, y: number];

function polygon(corners: number, rotation: number, radius: number): Corner[] {
  return Array.from({ length: corners }, (_, i) => {
    const angle = rotation + (i * 2 * Math.PI) / corners;
    return [Math.cos(angle) * radius, Math.sin(angle) * radius];
  });
}

const moved = (corners: Corner[], y: number): Corner[] => corners.map(([cx, cy]) => [cx, cy + y]);

function plus(radius: number): Corner[] {
  const a = radius * 1.15;
  const b = radius * 0.45;
  return [[-b, -a], [b, -a], [b, -b], [a, -b], [a, b], [b, b], [b, a], [-b, a], [-b, b], [-a, b], [-a, -b], [-b, -b]];
}

/** Corners around 0, 0; null: a circle. */
export function cornersOf(shape: Shape, radius: number): Corner[] | null {
  switch (shape) {
    case "diamond":
      return polygon(4, -Math.PI / 2, radius * 1.3);
    case "square":
      return polygon(4, Math.PI / 4, radius * 1.2);
    case "triangle":
      return moved(polygon(3, -Math.PI / 2, radius * 1.4), radius * 0.15);
    case "triangle-down":
      return moved(polygon(3, Math.PI / 2, radius * 1.4), -radius * 0.15);
    case "plus":
      return plus(radius);
    default:
      return null;
  }
}
