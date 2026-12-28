// Testy werdyktu „sprzedać / przetworzyć” i stanu Listy (co zbierać najpierw, album materiałów).   npm test
import { test } from "vitest";
import assert from "node:assert/strict";
import type { Raw } from "./crafting";
import { albumSlots, missingKinds, missingWorth, nextToGather } from "./list-progress";
import { verdict, worth } from "./verdict";
import { buildIndex, type Index } from "./data-index";
import type { Data } from "./types";

const idx = buildIndex({
  source: "", fetched: "", recipes: [], upgrades: [], projects: [], quests: [],
  items: {
    Gear: { value: 640 }, Metal: { value: 75 }, Rubber: { value: 50 },
    Driver: { value: 640 }, Wires: { value: 280 },
    Junk: { value: 100 }, Mystery: {}, Odd: { value: 300 },
  },
  recycle: [
    { type: "recycling", in: "Gear", out: [["Metal", 3], ["Rubber", 2]] },
    { type: "salvaging", in: "Gear", out: [["Metal", 1]] },
    { type: "recycling", in: "Driver", out: [["Wires", 3]] },
    { type: "recycling", in: "Mystery", out: [["Metal", 2]] },
    { type: "recycling", in: "Odd", out: [["Mystery", 1]] },
  ],
} as Data);

test("worth: suma wartości, null gdy czegoś nie wyceniono", () => {
  assert.equal(worth(idx, [["Metal", 3], ["Rubber", 2]]), 325);
  assert.equal(worth(idx, [["Metal", 1], ["Mystery", 1]]), null);
});

test("verdict: sprzedaż, gdy recykling daje mniej", () => {
  assert.deepEqual(verdict(idx, "Gear"), { kind: "sell", surplus: "sell", keep: 0, sell: 640, recycle: 325, canRecycle: true });
});

test("verdict: recykling, gdy daje więcej (salvage się nie liczy)", () => {
  assert.deepEqual(verdict(idx, "Driver"), { kind: "recycle", surplus: "recycle", keep: 0, sell: 640, recycle: 840, canRecycle: true });
});

test("verdict: bez recyklingu, bez wartości, nieznana wartość recyklingu", () => {
  assert.deepEqual(verdict(idx, "Junk"), { kind: "sell", surplus: "sell", keep: 0, sell: 100, recycle: null, canRecycle: false });
  assert.deepEqual(verdict(idx, "Mystery"), { kind: "none", surplus: "none", keep: 0, sell: null, recycle: 150, canRecycle: true });
  assert.deepEqual(verdict(idx, "Odd"), { kind: "sell", surplus: "sell", keep: 0, sell: 300, recycle: null, canRecycle: true });
  assert.deepEqual(verdict(idx, "Nope"), { kind: "none", surplus: "none", keep: 0, sell: null, recycle: null, canRecycle: false });
});

test("verdict: potrzebny gdzie indziej to „zachowaj”, a sprzedaż albo recykling zostaje radą na nadmiar", () => {
  assert.deepEqual(verdict(idx, "Gear", 3), { kind: "keep", surplus: "sell", keep: 3, sell: 640, recycle: 325, canRecycle: true });
  assert.deepEqual(verdict(idx, "Driver", 1), { kind: "keep", surplus: "recycle", keep: 1, sell: 640, recycle: 840, canRecycle: true });
  assert.deepEqual(verdict(idx, "Nope", 2), { kind: "keep", surplus: "none", keep: 2, sell: null, recycle: null, canRecycle: false });
  assert.equal(verdict(idx, "Gear", 0).kind, "sell");
});

const raw = (n: string, need: number, own: number): Raw => ({ n, need, own, rest: need - own, alts: [] });

test("nextToGather: najwięcej brakujących sztuk, remis według potrzeby i nazwy; null gdy wszystko jest", () => {
  const list = [raw("Metal", 56, 20), raw("Rubber", 24, 24), raw("Spring", 8, 2), raw("Drill", 40, 4)];
  assert.equal(nextToGather(list)!.n, "Metal");
  assert.equal(nextToGather([raw("B", 10, 4), raw("A", 10, 4), raw("C", 12, 6)])!.n, "C");
  assert.equal(nextToGather([raw("B", 10, 4), raw("A", 10, 4)])!.n, "A");
  assert.equal(nextToGather([raw("Rubber", 24, 24)]), null);
  assert.equal(nextToGather([]), null);
});

test("albumSlots: stała kolejność według potrzeby, wklejony znaczek gdy mam dość", () => {
  const before = albumSlots([raw("Metal", 56, 20), raw("Rubber", 24, 0), raw("Spring", 8, 2)]);
  const after = albumSlots([raw("Metal", 56, 20), raw("Spring", 8, 2), raw("Rubber", 24, 24)]);
  assert.deepEqual(before.map(s => s.n), ["Metal", "Rubber", "Spring"]);
  assert.deepEqual(after.map(s => s.n), ["Metal", "Rubber", "Spring"]);
  assert.deepEqual(after[1], { n: "Rubber", have: 24, need: 24, full: true });
  assert.equal(after[0].full, false);
});

test("missingKinds: ile rodzajów brakuje", () => {
  assert.deepEqual(missingKinds([raw("Metal", 56, 20), raw("Rubber", 24, 24), raw("Spring", 8, 2)]), { missing: 2, total: 3 });
  assert.deepEqual(missingKinds([]), { missing: 0, total: 0 });
});

test("missingWorth: waga i wartość brakujących sztuk; bez wagi albo wartości suma jest „co najmniej”", () => {
  const items = { ITEMS: { Metal: { weight: .5, value: 100 }, Rubber: { weight: null, value: 40 } } } as unknown as Pick<Index, "ITEMS">;
  assert.deepEqual(missingWorth(items, [raw("Metal", 10, 4), raw("Rubber", 5, 5)]), {
    weight: { sum: 3, isComplete: false },
    value: { sum: 600, isComplete: true },
  });
  assert.deepEqual(missingWorth(items, [raw("Metal", 10, 4), raw("Unknown", 5, 0)]).value, { sum: 600, isComplete: false });
});
