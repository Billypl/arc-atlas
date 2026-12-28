// The spot's floor: words, and a section of the building with the marker on the right floor.
import type { FloorSpot, Storey } from "../../../game/loot-map/types";
import { el } from "../../../shared/el";
import { svg } from "../glyph";
import { lootMap } from "../state";
import { floorNotes, floorWords } from "./floor-words";
import { fileName } from "./shots";

// the drawing, in pixels: the walls stand at LEFT and RIGHT, the floor numbers and heights beside them
const WIDTH = 132;
const LEFT = 34;
const RIGHT = 92;
/** The least distance between floors that leaves room for the labels. */
const GAP = 17;
/** The height of the highest storey. */
const TALLEST = 30;
const BOTTOM = 8;
const ROOM_ABOVE = 18;

/** Heights of the floors in the drawing: to scale, but never closer than the labels need. */
function heights(storeys: Storey[]): number[] {
  const steps = storeys.slice(1).map(([height], i) => height - storeys[i][0]);
  const tallest = Math.max(...steps, 1);
  const drawn = [0];
  for (const step of steps) drawn.push(drawn.at(-1)! + Math.max(GAP, step / tallest * TALLEST));
  return drawn;
}

const line = (className: string, d: string): SVGElement => svg("path", { class: className, d });

function text(content: string | number, attributes: Record<string, string | number>): SVGElement {
  const element = svg("text", attributes);
  element.textContent = String(content);
  return element;
}

function storeyLines([height, floor, isHere]: Storey, y: number): SVGElement[] {
  const kind = floor === "roof" ? "roof" : "slab";
  const metres = Math.abs(Math.round(height));
  const lines = [
    line(isHere ? `${kind} on` : kind, `M${LEFT} ${y}H${RIGHT}`),
    text(floor === "roof" ? "Roof" : floor, { class: isHere ? "on" : "", x: LEFT - 5, y: y - 3, "text-anchor": "end" }),
  ];
  if (isHere) lines.push(svg("circle", { cx: (LEFT + RIGHT) / 2, cy: y - 6, r: 4 }));
  if (height) lines.push(text(`${height > 0 ? "+" : "−"}${metres} m`, { class: "m", x: RIGHT + 5, y: y - 3 }));
  return lines;
}

function drawing(spot: FloorSpot, storeys: Storey[]): SVGElement {
  // no roof found above the last floor: the section stays open
  const openTop = storeys.at(-1)![1] === "roof" ? 0 : GAP;
  const drawn = heights(storeys);
  const height = drawn.at(-1)! + openTop + ROOM_ABOVE + BOTTOM;
  const yOf = (i: number): number => height - BOTTOM - drawn[i];
  const top = yOf(storeys.length - 1) - openTop;
  const ground = yOf(Math.max(0, storeys.findIndex(([, floor]) => floor === 1)));
  const soil = spot.gr ? [line("soil", `M0 ${ground}H${LEFT}M${RIGHT} ${ground}H${WIDTH}`)] : [];
  const walls = line("wall", `M${LEFT} ${yOf(0)}V${top}M${RIGHT} ${yOf(0)}V${top}`);
  const floors = `${spot.of} floor${spot.of > 1 ? "s" : ""}`;
  return svg("svg", {
    viewBox: `0 0 ${WIDTH} ${height}`,
    width: WIDTH,
    height,
    role: "img",
    "aria-label": `Section of the building, ${floors}; the spot is marked: ${floorWords(spot)}`,
  }, ...soil, walls, ...storeys.flatMap((storey, i) => storeyLines(storey, yOf(i))));
}

/** Nothing for spots that are not measured. */
export function floorBox(spot: string): HTMLElement | null {
  const [first, ...others] = lootMap.floors[fileName(spot)] ?? [];
  if (!first) return null;
  const notes = floorNotes(first, others).map(note => el("p", { class: "muted" }, note));
  const { levels = [] } = first;
  return el("div", { class: "floors" },
    el("div", {}, el("b", {}, floorWords(first)), notes),
    levels.length > 1 && drawing(first, levels));
}
