// Co daje rozłożenie przedmiotu (gałąź w dół w grafie): recykling i rozbiórka, łączenie, filtry.   npm test
import { test } from "vitest";
import assert from "node:assert/strict";
import { breakdownOutputs } from "../src/calc/sources";
import { buildIndex } from "../src/data/index";
import type { Data } from "../src/data/types";

const idx = buildIndex({
  source: "", fetched: "", items: {}, recipes: [], upgrades: [], projects: [], quests: [],
  recycle: [
    { type: "recycling", in: "Fossilized Lightning", out: [["Explosive Compound", 3]] },
    { type: "salvaging", in: "Fossilized Lightning", out: [["Explosive Compound", 2]] },
    { type: "recycling", in: "Mechanical Components", out: [["Rubber Parts", 2], ["Metal Parts", 3]] },
    { type: "salvaging", in: "Mechanical Components", out: [["Metal Parts", 3]] },
    // ten sam przedmiot dwa razy w jednym wpisie: ilości się sumują
    { type: "recycling", in: "Odd Thing", out: [["Metal Parts", 1], ["Metal Parts", 2], ["Odd Thing", 1]] },
  ],
} as Data);
const all = () => true, both = { recycling: true, salvaging: true };

test("recykling i rozbiórka tego samego przedmiotu łączą się w jeden wpis", () => {
  assert.deepEqual(breakdownOutputs(idx, "Fossilized Lightning", both, all), [{ item: "Explosive Compound", recycling: 3, salvaging: 2 }]);
});

test("kilka wyjść, po nazwie; przedmiot tylko z recyklingu nie ma ilości z rajdu", () => {
  assert.deepEqual(breakdownOutputs(idx, "Mechanical Components", both, all), [
    { item: "Metal Parts", recycling: 3, salvaging: 3 },
    { item: "Rubber Parts", recycling: 2 },
  ]);
});

test("wyłączony rodzaj rozkładania jest pomijany", () => {
  assert.deepEqual(breakdownOutputs(idx, "Mechanical Components", { recycling: false, salvaging: true }, all), [{ item: "Metal Parts", salvaging: 3 }]);
  assert.deepEqual(breakdownOutputs(idx, "Fossilized Lightning", { recycling: true, salvaging: false }, all), [{ item: "Explosive Compound", recycling: 3 }]);
  assert.deepEqual(breakdownOutputs(idx, "Fossilized Lightning", { recycling: false, salvaging: false }, all), []);
});

test("ukryte przedmioty (filtry) znikają", () => {
  assert.deepEqual(breakdownOutputs(idx, "Mechanical Components", both, n => n !== "Metal Parts"), [{ item: "Rubber Parts", recycling: 2 }]);
});

test("powtórzenia w jednym wpisie się sumują, przedmiot nie daje sam siebie, brak recyklingu to pusta lista", () => {
  assert.deepEqual(breakdownOutputs(idx, "Odd Thing", both, all), [{ item: "Metal Parts", recycling: 3 }]);
  assert.deepEqual(breakdownOutputs(idx, "Nothing", both, all), []);
});
