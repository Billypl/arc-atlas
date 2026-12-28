import { expect, test } from "vitest";
import { distance, fold, isMatch, isWordHit, wordsOf } from "./search";

const finds = (query: string, name: string): boolean => isMatch(wordsOf(query), wordsOf(name));

test("fold and wordsOf: no accents, no capitals, each word once", () => {
  expect(fold("Łódź Café")).toBe("lodz cafe");
  expect(wordsOf("Ammo Box", null, "box (high tier)")).toEqual(["ammo", "box", "high", "tier"]);
});

test("distance: swapped neighbours are one edit", () => {
  expect(distance("ammo", "ammo")).toBe(0);
  expect(distance("amo", "ammo")).toBe(1);
  expect(distance("amom", "ammo")).toBe(1);
  expect(distance("box", "cap")).toBe(3);
});

test("a small typo is fine, but never in the first letter", () => {
  expect(finds("amo box", "Ammo Box")).toBe(true);
  expect(finds("weapn ca", "Weapon Case")).toBe(true);
  expect(finds("trash", "Crashed ARC Probe")).toBe(false);
  expect(isWordHit("ax", "box")).toBe(false);
});

test("every word has to hit, in any order", () => {
  expect(finds("box ammo", "Ammo Box")).toBe(true);
  expect(finds("ammo crate", "Ammo Box")).toBe(false);
});
