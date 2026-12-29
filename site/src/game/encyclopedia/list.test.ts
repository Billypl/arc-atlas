import { expect, test } from "vitest";
import { choicesIn, filterItems, sortItems, type Filters } from "./list";
import type { Item } from "./types";

const item = (id: string, en: string, more: Partial<Item> = {}): Item => ({
  id, name: { en, pl: "" }, rarity: "Common", icon: null, weight: null, maxStack: null, category: null, subcategory: null,
  type: null, maps: [], tags: [], source: "export", foundIn: [], ...more,
});

const ITEMS = [
  item("DA_Bat", "Battery", { name: { en: "Battery", pl: "Bateria" }, rarity: "Rare", category: "Parts", weight: 2 }),
  item("DA_Oil", "oil", { rarity: "Common", category: "Fluids", type: "Salvage" }),
  item("DA_Axe", "Axe", { rarity: null, weight: 1 }),
];
const NONE: Filters = { query: "", category: "", rarity: "", type: "" };
const ids = (items: Item[]): string[] => items.map(({ id }) => id);

test("search in both languages and in the id", () => {
  expect(ids(filterItems(ITEMS, { ...NONE, query: " BATERIA " }))).toEqual(["DA_Bat"]);
  expect(ids(filterItems(ITEMS, { ...NONE, query: "da_o" }))).toEqual(["DA_Oil"]);
  expect(filterItems(ITEMS, NONE)).toHaveLength(3);
});

test("filters add up", () => {
  expect(ids(filterItems(ITEMS, { ...NONE, rarity: "Common" }))).toEqual(["DA_Oil"]);
  expect(filterItems(ITEMS, { ...NONE, rarity: "Common", category: "Parts" })).toEqual([]);
});

test("order: without case, unknown values last, ties by name both ways", () => {
  expect(ids(sortItems(ITEMS, "name", true))).toEqual(["DA_Axe", "DA_Bat", "DA_Oil"]);
  expect(ids(sortItems(ITEMS, "rarity", true))).toEqual(["DA_Oil", "DA_Bat", "DA_Axe"]);
  expect(ids(sortItems(ITEMS, "weight", true))).toEqual(["DA_Axe", "DA_Bat", "DA_Oil"]);
  const same = [item("b", "B"), item("a", "A")];
  expect(ids(sortItems(same, "rarity", false))).toEqual(["a", "b"]);
});

test("the choices: rarities by rank, the rest by name, without empty ones", () => {
  expect(choicesIn(ITEMS)).toEqual({ category: ["Fluids", "Parts"], rarity: ["Common", "Rare"], type: ["Salvage"] });
});

test("Amplified is a known rarity, above Legendary", () => {
  const items = [item("a", "A", { rarity: "Amplified" }), item("b", "B", { rarity: "Mythic" }), item("c", "C", { rarity: "Legendary" })];
  expect(ids(sortItems(items, "rarity", true))).toEqual(["c", "a", "b"]);
});
