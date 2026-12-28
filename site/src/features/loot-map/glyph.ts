// The sign of a family next to a name: the same shape as its marker on the map.
import type { Shape } from "../../game/loot-map/families";
import { cornersOf } from "./map/shapes";

const SVG = "http://www.w3.org/2000/svg";

/** An SVG element with attributes. */
export function svg<Tag extends keyof SVGElementTagNameMap>(
  tag: Tag, attributes: Record<string, string | number>, ...children: SVGElement[]
): SVGElementTagNameMap[Tag] {
  const element = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
  element.append(...children);
  return element;
}

function outline(shape: Shape): SVGElement {
  const corners = cornersOf(shape, 5);
  if (!corners) return svg("circle", { cx: 8, cy: 8, r: shape === "dot" ? 3 : 5.5 });
  return svg("polygon", { points: corners.map(([x, y]) => `${8 + x},${8 + y}`).join(" ") });
}

export function glyph(shape: Shape, color: string): SVGSVGElement {
  const sign = svg("svg", { viewBox: "0 0 16 16", class: "glyph", "aria-hidden": "true" }, outline(shape));
  sign.style.setProperty("--c", color);
  return sign;
}
