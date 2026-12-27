// Testy kalkulatora (src/calc): pełne crafty, zapas, „nie craftuj”, wspólne półprodukty, alternatywy,
// moja baza i link do listy.   npm test
// Moduły są importowane wprost; load() składa stan jak na stronie (CALC, opt.raid, BASE, BASE_BP) i daje
// te same funkcje, co dawny haczyk __arcTest, z tym stanem podpiętym.
import { test } from "vitest";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { calcLacks, lack, upgradeCost, type BaseState } from "../src/calc/base";
import { calcRun, type CalcState, type Craft } from "../src/calc/calc";
import { calcDecode, calcEncode } from "../src/calc/link";
import { buildIndex } from "../src/data/index";
import type { Data, Qty, Recipe } from "../src/data/types";

// Świeży indeks z podanymi danymi i świeży stan; zwraca funkcje kalkulatora.
function load(data: Partial<Data>, calc: Partial<CalcState> = {}) {
  const idx = buildIndex({ source: "", fetched: "", items: {}, recipes: [], recycle: [], upgrades: [], projects: [], quests: [], ...data });
  const CALC: CalcState = Object.assign({ list: [], keep: [], have: {} }, calc);
  const opt = { raid: false };
  const BASE: BaseState = { on: false, st: {}, bp: [] };
  const BASE_BP = new Set<string>();
  return {
    idx, CALC, opt, BASE, BASE_BP,
    calcRun: () => calcRun(idx, CALC, opt.raid),
    lack: (r: Recipe) => lack(r, BASE, BASE_BP),
    calcLacks: (crafts: Craft[]) => calcLacks(crafts, BASE, BASE_BP),
    upgradeCost: (n: string, lv: number) => upgradeCost(idx, BASE, n, lv),
    calcEncode,
    calcDecode: (code: string) => calcDecode(idx, code),
  };
}
type Api = ReturnType<typeof load>;

const r = (out: string, ins: Qty[], qty = 1, stations = ["Workbench 1"]): Recipe => ({ out, qty, in: ins, stations, blueprint: null, skill: null });
const byN = <T extends { n: string }>(rows: T[]): Record<string, T> => Object.fromEntries(rows.map(x => [x.n, x]));

test("niepełny craft zaokrągla w górę i mnoży składniki", () => {
  const { calcRun } = load({ recipes: [r("Ammo", [["Metal", 2]], 3)] }, { list: [["Ammo", 4]] });
  const { crafts, raw } = calcRun();
  assert.equal(crafts.length, 1);
  assert.deepEqual([crafts[0].k, crafts[0].made, crafts[0].need], [2, 6, 4]);
  assert.deepEqual(raw.map(x => [x.n, x.need]), [["Metal", 4]]);
});

test("wspólny półprodukt liczony łącznie, zanim zaokrąglimy", () => {
  // Dwa cele potrzebują po 1 Gear; jeden craft daje 2 Gear, więc wystarczy jeden, nie dwa.
  const { calcRun } = load({
    recipes: [r("A", [["Gear", 1]]), r("B", [["Gear", 1]]), r("Gear", [["Metal", 5]], 2)],
  }, { list: [["A", 1], ["B", 1]] });
  const c = byN(calcRun().crafts);
  assert.equal(c.Gear.k, 1);
  assert.equal(c.Gear.lvl, 1);
  assert.deepEqual(calcRun().raw.map(x => [x.n, x.need]), [["Metal", 5]]);
});

test("zapas odejmuje się od zapotrzebowania na każdym poziomie", () => {
  const recipes = [r("Gun", [["Part", 2], ["Metal", 1]]), r("Part", [["Metal", 3]])];
  // 1 Part w zapasie: craftujemy 1 Part (3 Metal) + 1 Metal na broń, z czego 2 Metal mamy.
  const { calcRun } = load({ recipes }, { list: [["Gun", 1]], have: { Part: 1, Metal: 2 } });
  const { crafts, raw } = calcRun();
  const c = byN(crafts);
  assert.deepEqual([c.Part.need, c.Part.own, c.Part.k], [2, 1, 1]);
  assert.deepEqual(raw.map(x => [x.n, x.need, x.own, x.rest]), [["Metal", 4, 2, 2]]);
});

test("zapas pokrywający półprodukt w całości: zero craftów i brak jego składników", () => {
  const { calcRun } = load({ recipes: [r("Gun", [["Part", 2]]), r("Part", [["Metal", 3]])] },
    { list: [["Gun", 1]], have: { Part: 5 } });
  const c = byN(calcRun().crafts);
  assert.equal(c.Part.k, 0);
  assert.deepEqual(calcRun().raw, []);
});

test("„nie craftuj” zamienia półprodukt w surowiec", () => {
  const { calcRun } = load({ recipes: [r("Gun", [["Part", 2]]), r("Part", [["Metal", 3]])] },
    { list: [["Gun", 1]], keep: ["Part"] });
  const { crafts, raw } = calcRun();
  assert.deepEqual(crafts.map(x => x.n), ["Gun"]);
  assert.deepEqual(raw.map(x => [x.n, x.need]), [["Part", 2]]);
});

test("cele idą na koniec listy craftów, najgłębsze półprodukty na początek", () => {
  const { calcRun } = load({ recipes: [r("Gun", [["Part", 1]]), r("Part", [["Bolt", 1]]), r("Bolt", [["Metal", 1]])] },
    { list: [["Gun", 1]] });
  assert.deepEqual(calcRun().crafts.map(x => [x.n, x.lvl]), [["Bolt", 2], ["Part", 1], ["Gun", 0]]);
});

test("alternatywy: surowiec, który w całości idzie przez półprodukt", () => {
  // Cały Metal idzie przez Part, a Part przez Bolt: „albo 1× Bolt, albo 2× Part”, najbliższy surowcowi pierwszy.
  const { calcRun } = load({ recipes: [r("Gun", [["Part", 2]]), r("Part", [["Bolt", 1]]), r("Bolt", [["Metal", 3]])] },
    { list: [["Gun", 1]] });
  const raw = byN(calcRun().raw);
  assert.deepEqual(raw.Metal.alts.map(a => a.c.n), ["Bolt", "Part"]);
  // Cel nie jest alternatywą (jego i tak trzeba zrobić).
  assert.ok(!raw.Metal.alts.some(a => a.c.n === "Gun"));
});

test("alternatywy: brak, gdy surowiec idzie dwiema drogami", () => {
  const { calcRun } = load({ recipes: [r("Gun", [["Part", 1], ["Metal", 1]]), r("Part", [["Metal", 3]])] },
    { list: [["Gun", 1]] });
  assert.deepEqual(byN(calcRun().raw).Metal.alts, []);
});

test("alternatywy przy częściowym zapasie półproduktu liczą resztę", () => {
  // 2 Bolt potrzebne, 1 w zapasie: craft 1 Bolt (3 Metal); Metal dalej w całości idzie przez Bolt i Part.
  const { calcRun } = load({ recipes: [r("Gun", [["Part", 2]]), r("Part", [["Bolt", 1]]), r("Bolt", [["Metal", 3]])] },
    { list: [["Gun", 1]], have: { Bolt: 1 } });
  const { crafts, raw } = calcRun();
  assert.deepEqual([byN(crafts).Bolt.own, byN(crafts).Bolt.k], [1, 1]);
  assert.equal(byN(raw).Metal.need, 3);
  assert.deepEqual(byN(raw).Metal.alts.map(a => a.c.n), ["Bolt", "Part"]);
});

test("przepis w rajdzie wybierany przełącznikiem", () => {
  const recipes = [
    r("Bandage", [["Cloth", 2]], 1, ["Medical Lab 1"]),
    r("Bandage", [["Fabric", 14]], 1, ["Inventory"]),
    r("Cloth", [["Fabric", 5]]),
  ];
  const a = load({ recipes }, { list: [["Bandage", 1]] });
  assert.deepEqual(a.calcRun().raw.map(x => [x.n, x.need]), [["Fabric", 10]]);
  a.opt.raid = true;
  assert.deepEqual(a.calcRun().raw.map(x => [x.n, x.need]), [["Fabric", 14]]);
});

test("na prawdziwym data.json: każdy przepis daje spójny wynik", () => {
  const data = JSON.parse(readFileSync(new URL("../../data/data.json", import.meta.url), "utf8")) as Data;
  const outs = [...new Set(data.recipes.map(x => x.out))];
  const api = load(data);
  for (const n of outs) {
    Object.assign(api.CALC, { list: [[n, 3]], keep: [], have: {} });
    const { crafts, raw } = api.calcRun();
    for (const c of crafts) {
      assert.ok(c.made >= c.rest, `${n}: ${c.n} zrobione ${c.made} < potrzebne ${c.rest}`);
      assert.equal(c.made, c.k * c.r.qty);
    }
    for (const x of raw) assert.ok(x.need > 0 && x.rest === x.need, `${n}: ${x.n}`);
    assert.equal(crafts.at(-1)!.n, n);
  }
});

// ---------- moja baza: stoły i blueprinty ----------
const withBase = (api: Api, st: Record<string, number> = {}, bps: string[] = []) => {
  Object.assign(api.BASE, { on: true, st });
  api.BASE_BP.clear(); for (const b of bps) api.BASE_BP.add(b);
  return api;
};

test("lack: brakujący stół, blueprint, Workbench i Inventory zawsze dostępne", () => {
  const gun = { ...r("Gun", [["Metal", 1]], 1, ["Gunsmith 3"]), blueprint: "Gun Blueprint" };
  const api = withBase(load({ recipes: [gun] }), { Gunsmith: 2 });
  assert.deepEqual({ ...api.lack(gun) }, { st: "Gunsmith 3", bp: "Gun Blueprint" });
  api.BASE.st.Gunsmith = 3; api.BASE_BP.add("Gun Blueprint");
  assert.equal(api.lack(gun), null);
  assert.equal(api.lack(r("Bandage", [["Fabric", 5]], 1, ["Inventory", "Medical Lab 1"])), null);
  assert.equal(api.lack(r("Wires", [["Fabric", 5]], 1, ["Workbench 1"])), null);
  api.BASE.on = false;
  assert.equal(api.lack(r("X", [], 1, ["Refiner 3"])), null, "wyłączona baza niczego nie blokuje");
});

test("lack: przy kilku stołach wskazuje ten, do którego najbliżej", () => {
  const api = withBase(load({}), { Refiner: 2 });
  assert.equal(api.lack(r("X", [], 1, ["Gunsmith 2", "Refiner 3"]))!.st, "Refiner 3");
});

test("calcLacks zbiera brakujące stoły (najwyższy poziom) i blueprinty; upgradeCost od posiadanego poziomu", () => {
  const recipes = [
    { ...r("Gun", [["Part", 1]], 1, ["Gunsmith 3"]), blueprint: "Gun Blueprint" },
    r("Part", [["Metal", 1]], 1, ["Gunsmith 2"]),
  ];
  const upgrades = [1, 2, 3].map(level => ({ station: "Gunsmith", level, item: "Metal", qty: level * 10 }));
  const api = withBase(load({ recipes, upgrades }, { list: [["Gun", 1]] }), { Gunsmith: 1 });
  const { st, bps } = api.calcLacks(api.calcRun().crafts);
  assert.deepEqual([...st].map(([n, e]) => [n, e.lv, [...e.items].sort()]), [["Gunsmith", 3, ["Gun", "Part"]]]);
  assert.deepEqual([...bps.keys()], ["Gun Blueprint"]);
  assert.deepEqual(structuredClone(api.upgradeCost("Gunsmith", 3)), [["Metal", 50]]);
});

// ---------- link do listy ----------
test("calcEncode/calcDecode: lista, zdobędę gotowe i mam wracają z linku", () => {
  const recipes = [r("Anvil I", [["Gun Parts", 2]]), r("Gun Parts", [["Metal Parts", 3]])];
  const calc: CalcState = { list: [["Anvil I", 2]], keep: ["Gun Parts"], have: { "Metal Parts": 5 } };
  const api = load({ recipes }, calc);
  const code = api.calcEncode(api.CALC);
  assert.equal(code, "anvil-i:2;keep=gun-parts;have=metal-parts:5");
  const { calc: back, bad } = api.calcDecode(code);
  assert.equal(bad, 0);
  assert.deepEqual(structuredClone(back), calc);
});

test("calcDecode pomija nieznane przedmioty i scala powtórzenia", () => {
  const api = load({ recipes: [r("Ammo", [["Metal", 1]])] });
  const { calc, bad } = api.calcDecode("ammo,nie-ma-takiego:3,ammo:2;have=metal:x");
  assert.equal(bad, 1);
  assert.deepEqual(structuredClone(calc), { list: [["Ammo", 3]], keep: [], have: { Metal: 1 } });
});
