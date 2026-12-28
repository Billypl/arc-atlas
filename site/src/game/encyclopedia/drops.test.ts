import { expect, test } from "vitest";
import { guessedContainers, itemsInTables, tableName } from "./drops";
import type { Container, Item } from "./types";

const item = (more: Partial<Item>): Item => ({ tags: [], foundIn: [], ...more }) as unknown as Item;
const container = (dynamicLootType: string): Container => ({ dynamicLootType }) as Container;

test("the readable name of a table", () => {
  expect(tableName("StaticValueLootTable_Medical")).toBe("Medical");
  expect(tableName("Other")).toBe("Other");
});

test("items of the given tables", () => {
  const found = item({ foundIn: [{ table: "a", stackMin: 1, stackMax: 2 }] });
  expect(itemsInTables([found, item({})], ["a", "b"])).toEqual([found]);
  expect(itemsInTables([found], ["b"])).toEqual([]);
});

test("containers guessed from the tags", () => {
  const [ammo, weapons, medical] = ["AmmoBoxHigh", "WeaponCase", "MedicalBag"].map(name => container(`Loot.Container.${name}`));
  const all = [ammo, weapons, medical];
  expect(guessedContainers(item({ tags: ["Item.Equipment.Weapon.Firearm.Rifle"] }), all)).toEqual([ammo, weapons]);
  expect(guessedContainers(item({ tags: ["Item.Equipment.Weapon.Melee"] }), all)).toEqual([ammo]);
  expect(guessedContainers(item({ tags: ["Item.Healing"] }), all)).toEqual([medical]);
  expect(guessedContainers(item({}), all)).toEqual([]);
});
