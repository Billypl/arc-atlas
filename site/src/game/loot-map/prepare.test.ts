import { expect, test } from "vitest";
import { containersOf, findItems, spotCount } from "./containers";
import { highlightOf } from "./pools";
import { prepareItems, prepareMap } from "./prepare";
import type { Activity, GroupData, GroupKind, GroupPoint, MapData, SpawnerData } from "./types";

const group = (id: string, en: string, kind: GroupKind, points: GroupPoint[] = [], more: Partial<GroupData> = {}): GroupData =>
  ({ id, kind, name: { en, pl: en }, tag: null, category: null, points, ...more });

const activity = (pool: string, rounds: string[], p: number, node?: string): Activity => {
  const choice = { node: node!, title: "", branch: null, min: 1, max: 1, of: 2, p: .5, weighted: false };
  return { activity: "", rounds, min: 1, max: 1, of: 2, pool, p, choices: node ? [choice] : [] };
};

const spawner = (id: string, groupId: string, x: number, activities: Activity[], more: Partial<SpawnerData> = {}): SpawnerData =>
  ({ id, pos: [x, 0, 0], points: [], types: [{ group: groupId, w: 1 }], layer: null, source: null, activities, ...more });

const category = { en: "Commercial" };
const data: MapData = {
  map: "Test",
  name: { en: "Test" },
  widget: { pos: [0, 0], size: [100, 100] },
  layers: [],
  rounds: ["Standard", "Coldsnap", "NightRaid", "FTUE"],
  groups: [
    group("BP_Raider_Cache", "Raider Cache", "spawn"),
    group("BP_Raider_Cache_Winter", "Raider Cache", "spawn"),
    group("BP_AmmoBox", "Ammo Box", "spawn"),
    group("BP_AmmoBox_HighTier", "Ammo Box", "spawn"),
    group("BP_Snowpile", "Snow Pile", "placed", [[1, 1, 0, "Coldsnap"], [2, 2, 0, "FTUE"]]),
    group("S_Lid_A", "Counter", "socket", [[1, 0, 0], [2, 0, 0]], { category, can: [0] }),
    group("S_Lid_B", "Counter", "socket", [[3, 0, 0]], { category, can: [0, 1] }),
  ],
  spawners: [
    spawner("winter", "BP_Raider_Cache_Winter", 100, [activity("w", ["Coldsnap"], .8)]),
    spawner("cache", "BP_Raider_Cache", 100, [activity("a", ["Standard", "NightRaid"], .25, "n1")]),
    spawner("twice", "BP_AmmoBox", 500, [activity("a", ["Standard"], .5), activity("b", ["Standard"], .5)]),
    spawner("rival", "BP_AmmoBox_HighTier", 900, [activity("c", ["Standard"], .1, "n1")]),
    spawner("script", "BP_AmmoBox", 1300, []),
    spawner("tutorial", "BP_AmmoBox", 1700, [], { layer: "FTUE" }),
  ],
  pools: [{ id: "a", spawners: ["cache", "twice"] }],
};
const map = prepareMap(data);
const row = (id: string) => map.rows.find(({ ids }) => ids.includes(id))!;

test("versions of one item that never meet in a round share a row; others keep their own", () => {
  expect(row("BP_Raider_Cache").ids).toEqual(["BP_Raider_Cache", "BP_Raider_Cache_Winter"]);
  expect(row("BP_Raider_Cache").versions!.map(({ variant }) => variant)).toEqual([null, "winter"]);
  expect(row("S_Lid_A").versions).toBeNull();
  expect(row("BP_AmmoBox").ids).toEqual(["BP_AmmoBox"]);
  expect(row("BP_AmmoBox_HighTier").variant).toBe("high tier");
  expect(row("S_Lid_A").ids).toEqual(["S_Lid_A", "S_Lid_B"]);
});

test("versions on one place are one spot, and the normal round's version leads", () => {
  const spot = map.spotById.get("cache")!;
  expect(spot.alts.map(({ id }) => id)).toEqual(["winter"]);
  expect(spot.whenAll).toEqual(["Standard", "Coldsnap", "NightRaid"]);
  expect(spot.p).toBeCloseTo(.25);
  expect(spot.byRoundAll!.get("Coldsnap")).toBeCloseTo(.8);
  expect(map.spotById.has("winter")).toBe(false);
});

test("chances of several rolls add up; a script has none; the tutorial is left out", () => {
  expect(map.spotById.get("twice")!.p).toBeCloseTo(.75);
  expect(map.spotById.get("script")!.p).toBeNull();
  expect(map.spotById.has("tutorial")).toBe(false);
  expect(map.rounds).toEqual(["Standard", "Coldsnap", "NightRaid"]);
});

test("rows count their spots and know the conditions they need", () => {
  expect(row("BP_AmmoBox").stats).toEqual({ count: 2, expected: .75, scripted: 1 });
  expect(row("S_Lid_A").stats.count).toBe(3);
  expect(row("BP_Snowpile").stats.count).toBe(1);
  expect(row("BP_Snowpile").conditions).toEqual(["Coldsnap"]);
  expect(row("BP_Raider_Cache").conditions).toBeNull();
});

test("highlightOf: the pool, and the spawners in other branches of its node", () => {
  const { members, rivals } = highlightOf(map, { type: "spawner", id: "cache", pool: "a" })!;
  expect([...members]).toEqual(["cache", "twice"]);
  expect([...rivals]).toEqual(["rival"]);
  expect(highlightOf(map, { type: "point", group: "S_Lid_A", i: 0 })).toBeNull();
});

test("search by item: what the query finds, and the containers that can hold it", () => {
  const items = prepareItems([
    { ids: ["DA_Item_A"], name: { en: "Large Battery" }, rarity: null, icon: null },
    { ids: ["DA_Item_B"], name: { en: "Battery", pl: "Bateria" }, rarity: null, icon: null },
  ]);
  expect(findItems(items, "battery").map(({ index }) => index)).toEqual([1, 0]);
  expect(findItems(items, "bateria").map(({ index }) => index)).toEqual([1]);
  expect(findItems(items, "")).toEqual([]);
  expect(findItems(prepareItems([
    { ids: ["A"], name: { en: "Oil", pl: "Mały olej" }, rarity: null, icon: null },
    { ids: ["B"], name: { en: "Motor Oil", pl: "Olej silnikowy" }, rarity: null, icon: null },
  ]), "olej").map(({ index }) => index)).toEqual([1, 0]);
  const kinds = containersOf(map, 0);
  expect(kinds.map(({ row: found, count }) => [found!.id, count])).toEqual([["S_Lid_A", 3]]);
  expect(spotCount(containersOf(map, 1))).toBe(1);
});
