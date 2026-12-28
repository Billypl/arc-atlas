import { expect, test } from "vitest";
import { bestScore, score, wholeWordScore } from "./name-score";

test("score: cała nazwa, początek, początek słowa, środek, nic", () => {
  expect(score("Metal Parts", "metal parts")).toBe(0);
  expect(score("Metal Parts", "met")).toBe(1);
  expect(score("Metal Parts", "par")).toBe(2);
  expect(score("Snap-Hook", "hook")).toBe(2);
  expect(score("Metal Parts", "eta")).toBe(3);
  expect(score("Metal Parts", "xyz")).toBe(-1);
});

test("bestScore: najlepsza z nazw, null gdy żadna nie pasuje", () => {
  expect(bestScore(["Upadły cesarz", "Fallen Emperor"], "emp")).toBe(2);
  expect(bestScore(["Upadły cesarz", "Fallen Emperor"], "fal")).toBe(1);
  expect(bestScore(["Upadły cesarz"], "xyz")).toBeNull();
  expect(bestScore([], "a")).toBeNull();
});

test("wholeWordScore: całe słowo z nazwy, a nie jego początek", () => {
  expect(wholeWordScore(["Fallen Emperor"], "fallen emperor", .5)).toBe(0);
  expect(wholeWordScore(["Fallen Emperor"], "emperor", .5)).toBe(.5);
  expect(wholeWordScore(["Fallen Emperor"], "emper", .5)).toBeNull();
});
