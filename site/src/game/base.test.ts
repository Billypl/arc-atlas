// Najbliższe ulepszenia stołów.
import assert from "node:assert/strict";
import { test } from "vitest";
import { nextUpgrades } from "./base";
import { buildIndex } from "./data-index";
import type { Data } from "./types";

test("nextUpgrades: następny poziom stołów poniżej maksimum, z materiałami", () => {
  const idx = buildIndex({
    source: "", fetched: "", items: {}, recycle: [], projects: [], quests: [],
    recipes: [{ out: "Gun", qty: 1, in: [["Metal", 2]], stations: ["Gunsmith 3"], blueprint: null, skill: null },
      { out: "Rope", qty: 1, in: [["Fabric", 2]], stations: ["Refiner 2"], blueprint: null, skill: null }],
    upgrades: [
      { station: "Gunsmith", level: 1, item: "Metal", qty: 5 }, { station: "Gunsmith", level: 2, item: "Metal", qty: 8 },
      { station: "Gunsmith", level: 2, item: "Springs", qty: 2 }, { station: "Gunsmith", level: 3, item: "Gears", qty: 4 },
      { station: "Refiner", level: 2, item: "Oil", qty: 3 },
    ],
  } as Data);
  const up = nextUpgrades(idx, { on: true, st: { Gunsmith: 1, Refiner: 2 }, bp: [] });
  assert.deepEqual(up, [{ station: "Gunsmith", from: 1, to: 2, max: 3, cost: [["Metal", 8], ["Springs", 2]] }]);
  assert.deepEqual(nextUpgrades(idx, { on: true, st: {}, bp: [] }).map(u => [u.station, u.to, u.cost]),
    [["Gunsmith", 1, [["Metal", 5]]], ["Refiner", 1, []]]);
});
