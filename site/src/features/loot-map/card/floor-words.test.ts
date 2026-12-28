import { expect, test } from "vitest";
import type { FloorSpot, Storey } from "../../../game/loot-map/types";
import { floorNotes, floorWords } from "./floor-words";

const spot = (levels: Storey[], more: Partial<FloorSpot> = {}): FloorSpot =>
  ({ levels, of: levels.filter(([, floor]) => typeof floor === "number").length, gr: true, cov: 0, out: 0, ...more });

test("the floor, the basement and the roof", () => {
  expect(floorWords(spot([[0, 1, 0], [6, 2, 1], [9, 3, 0]]))).toBe("Floor 2 of 3");
  expect(floorWords(spot([[0, 1, 1], [6, 2, 1]]))).toBe("Floors 1 and 2 of 2");
  expect(floorWords(spot([[0, 1, 1]]))).toBe("Under a roof, one level");
  expect(floorWords(spot([[-4, "B1", 1], [0, 1, 0]]))).toBe("Basement");
  expect(floorWords(spot([[-8, "B2", 1], [-4, "B1", 1]]))).toBe("Basement 2 and 1");
  expect(floorWords(spot([[0, 1, 0], [5, "roof", 1]], { out: 1 }))).toBe("On the roof or outdoors");
  expect(floorWords(spot([], { cov: 1 }))).toBe("On the ground, under cover");
});

test("notes: the height, and the spot's other points", () => {
  const second = spot([[0, 1, 0], [6.2, 2, 1]]);
  expect(floorNotes(second, [])).toEqual(["6 m above the ground floor"]);
  expect(floorNotes(second, [second, spot([], { out: 1 })])).toEqual(["6 m above the ground floor", "Other points of this spot: outdoors"]);
  expect(floorNotes(spot([[0, 1, 1], [4, 2, 0]], { gr: false }), [])).toEqual(["This is the lowest floor"]);
});
