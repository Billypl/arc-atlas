// Cofanie zmian na Liście (migawka i przywrócenie), ostatnio oglądane, najbliższe ulepszenia stołów.   npm test
import { test } from "vitest";
import assert from "node:assert/strict";
import { nextUpgrades } from "../src/calc/base";
import type { CalcState } from "../src/calc/calc";
import { clearCalc, removeTarget, resetHave, restoreCalc, snapCalc } from "../src/calc/undo";
import { buildIndex } from "../src/data/index";
import type { Data } from "../src/data/types";
import { pushRecent } from "../src/state/recent";

const state = (): CalcState => ({ list: [["Anvil I", 1], ["Wires", 3], ["Gear", 2]], keep: ["Wires"], have: { Metal: 5, Rubber: 2 } });

test("snapCalc: kopia niezależna od oryginału (także wiersze listy)", () => {
  const c = state(), s = snapCalc(c);
  c.list[0][1] = 99; c.keep.push("X"); c.have.Metal = 0;
  assert.deepEqual(s, state());
});

test("wyczyść listę, potem cofnij: ten sam stan i ten sam obiekt", () => {
  const c = state(), s = snapCalc(c);
  clearCalc(c);
  assert.deepEqual(c, { list: [], keep: [], have: {} });
  const ref = c;
  restoreCalc(c, s);
  assert.equal(c, ref);
  assert.deepEqual(c, state());
});

test("wyzeruj „mam”, potem cofnij", () => {
  const c = state(), s = snapCalc(c);
  resetHave(c);
  assert.deepEqual(c.have, {});
  assert.deepEqual(c.list, state().list);
  restoreCalc(c, s);
  assert.deepEqual(c, state());
});

test("usuń cel, potem cofnij: wraca na to samo miejsce", () => {
  const c = state(), s = snapCalc(c);
  assert.equal(removeTarget(c, 1), "Wires");
  assert.deepEqual(c.list.map(x => x[0]), ["Anvil I", "Gear"]);
  assert.equal(removeTarget(c, 7), null);
  restoreCalc(c, s);
  assert.deepEqual(c.list, state().list);
});

test("przywrócona migawka nie dzieli tablic z migawką (druga zmiana jej nie psuje)", () => {
  const c = state(), s = snapCalc(c);
  clearCalc(c); restoreCalc(c, s);
  c.list[0][1] = 7; c.have.Metal = 1;
  restoreCalc(c, s);
  assert.deepEqual(c, state());
});

test("pushRecent: najnowszy pierwszy, bez powtórzeń, limit", () => {
  assert.deepEqual(pushRecent([], "A"), ["A"]);
  assert.deepEqual(pushRecent(["A", "B", "C"], "B"), ["B", "A", "C"]);
  assert.deepEqual(pushRecent(["A", "B", "C"], "D", 3), ["D", "A", "B"]);
});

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
