// Which floor a spot is on (scripts/floors.py, measured from the level geometry), in words.
import type { FloorSpot, Storey } from "../../../game/loot-map/types";

function list(values: (string | number)[]): string {
  if (values.length < 2) return values.join("");
  return `${values.slice(0, -1).join(", ")} and ${values.at(-1)}`;
}

const lowerFirst = (text: string): string => text[0].toLowerCase() + text.slice(1);

/** The storeys the spot is on; several when it spans them. */
const storeysOf = ({ levels }: FloorSpot): Storey[] => (levels ?? []).filter(([, , isHere]) => isHere);

function basement(floors: string[]): string {
  const isPlain = floors.length === 1 && floors[0] === "B1";
  return isPlain ? "Basement" : `Basement ${list(floors.map(floor => floor.slice(1)))}`;
}

/** "Floor 2 of 3", "Basement", "On the roof or outdoors" */
export function floorWords(spot: FloorSpot): string {
  const here = storeysOf(spot).map(([, floor]) => floor);
  const numbers = here.filter(floor => typeof floor === "number");
  const cellars = here.filter(floor => typeof floor === "string").filter(floor => floor.startsWith("B"));
  const isOneLevel = spot.of === 1 && !cellars.length;
  const floors = isOneLevel ? "Under a roof, one level" : `Floor${numbers.length > 1 ? "s" : ""} ${list(numbers)} of ${spot.of}`;
  const words = [
    cellars.length && basement(cellars),
    numbers.length && floors,
    here.includes("roof") && "On the roof",
    spot.cov && "On the ground, under cover",
    spot.out && "Outdoors",
  ].filter(part => typeof part === "string");
  return words.map((part, i) => i ? lowerFirst(part) : part).join(" or ");
}

/** Lines under it: how high it is and where the spot's other points are. */
export function floorNotes(spot: FloorSpot, others: FloorSpot[]): string[] {
  const lowest = spot.gr ? "ground" : "lowest";
  const here = storeysOf(spot);
  const only = here.length === 1 ? here[0] : null;
  const height = only ? Math.round(only[0]) : 0;
  const elsewhere = [...new Set(others.map(floorWords))].filter(words => words !== floorWords(spot));
  const notes = [
    height !== 0 && `${Math.abs(height)} m ${height > 0 ? "above" : "below"} the ${lowest} floor`,
    only?.[1] === 1 && spot.of > 1 && `This is the ${lowest} floor`,
    elsewhere.length > 0 && `Other points of this spot: ${elsewhere.map(lowerFirst).join("; ")}`,
  ];
  return notes.filter(note => typeof note === "string");
}
