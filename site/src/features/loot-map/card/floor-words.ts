// Which floor a spot is on (scripts/floors.py, measured from the level geometry), in words.
import type { FloorSpot, Storey } from "../../../game/loot-map/types";
import { t } from "../texts";

function list(values: (string | number)[]): string {
  if (values.length < 2) return values.join("");
  return `${values.slice(0, -1).join(", ")} ${t("floor.and")} ${values.at(-1)}`;
}

const lowerFirst = (text: string): string => text[0].toLowerCase() + text.slice(1);

/** The storeys the spot is on; several when it spans them. */
const storeysOf = ({ levels }: FloorSpot): Storey[] => (levels ?? []).filter(([, , isHere]) => isHere);

function basement(floors: string[]): string {
  const isPlain = floors.length === 1 && floors[0] === "B1";
  return isPlain ? t("floor.basement") : t("floor.basement.n", { list: list(floors.map(floor => floor.slice(1))) });
}

function numbered(numbers: number[], of: number): string {
  return t(numbers.length > 1 ? "floor.many" : "floor.one", { list: list(numbers), of });
}

/** "Floor 2 of 3", "Basement", "On the roof or outdoors" */
export function floorWords(spot: FloorSpot): string {
  const here = storeysOf(spot).map(([, floor]) => floor);
  const numbers = here.filter(floor => typeof floor === "number");
  const cellars = here.filter(floor => typeof floor === "string").filter(floor => floor.startsWith("B"));
  const isOneLevel = spot.of === 1 && !cellars.length;
  const words = [
    cellars.length && basement(cellars),
    numbers.length && (isOneLevel ? t("floor.single") : numbered(numbers, spot.of)),
    here.includes("roof") && t("floor.roof"),
    spot.cov && t("floor.covered"),
    spot.out && t("floor.outdoors"),
  ].filter(part => typeof part === "string");
  return words.map((part, i) => i ? lowerFirst(part) : part).join(` ${t("floor.or")} `);
}

/** How far the storey is from the lowest one; nothing for the lowest itself. */
function heightNote(height: number, isGround: boolean): string | false {
  const n = Math.abs(height);
  if (!n) return false;
  if (height > 0) return t(isGround ? "floor.above.ground" : "floor.above.lowest", { n });
  return t(isGround ? "floor.below.ground" : "floor.below.lowest", { n });
}

/** Lines under it: how high it is and where the spot's other points are. */
export function floorNotes(spot: FloorSpot, others: FloorSpot[]): string[] {
  const here = storeysOf(spot);
  const only = here.length === 1 ? here[0] : null;
  const elsewhere = [...new Set(others.map(floorWords))].filter(words => words !== floorWords(spot));
  const notes = [
    only && heightNote(Math.round(only[0]), spot.gr),
    only?.[1] === 1 && spot.of > 1 && t(spot.gr ? "floor.is.ground" : "floor.is.lowest"),
    elsewhere.length > 0 && t("floor.others", { list: elsewhere.map(lowerFirst).join("; ") }),
  ];
  return notes.filter(note => typeof note === "string");
}
