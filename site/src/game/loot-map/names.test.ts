import { expect, test } from "vitest";
import { fullName, humanize, itemName, label, readableName, variantsOf } from "./names";
import type { GroupData, Name } from "./types";

const group = (id: string, name: Name, tag: string | null = null): GroupData =>
  ({ id, kind: tag ? "socket" : "spawn", name, tag, category: null, points: [] });

test("label: English, then Polish, then a question mark", () => {
  expect(label({ en: "Ammo Box", pl: "Skrzynia" })).toBe("Ammo Box");
  expect(label({ en: "", pl: "Skrzynia" })).toBe("Skrzynia");
  expect(label(null)).toBe("?");
});

test("humanize: a class name as words", () => {
  expect(humanize("BP_Rsr_WeaponsRack_01_Dynamic")).toBe("Raider Weapons Rack");
  expect(humanize("BP_BuriedDetectableItem_SpawnItem_Coin_C")).toBe("Buried Item Coin");
  expect(humanize("BP_ARCBeacon")).toBe("ARC Beacon");
});

test("readableName: our name for a tag or a class, the game's name, or the class as words", () => {
  const tag = "Socket.LootContainer.Commercial.CashRegister.Lid_01";
  expect(readableName(group("BP_X", { en: "Commercial" }, tag)).en).toBe("Cash Register");
  expect(readableName(group("BP_StackingBox_02", { en: "StackingBox 02" })).en).toBe("Stacking Box");
  expect(readableName(group("BP_StackingBox_02", { en: "Box", pl: "Pudło" }))).toEqual({ en: "Box", pl: "Pudło" });
  expect(readableName(group("BP_SocketContainer_OldTrunk_01", { en: "OldTrunk 01" })).en).toBe("Old Trunk");
});

test("itemName: event versions with their own name count as the base item", () => {
  expect(itemName({ en: "First Wave Cache" })).toBe("Raider Cache");
  expect(itemName({ en: "Ammo Box" })).toBe("Ammo Box");
});

test("variantsOf: suffixes only where groups share a name", () => {
  expect(variantsOf(["BP_AmmoBox"])).toEqual([null]);
  expect(variantsOf(["BP_AmmoBox", "BP_AmmoBox_HighTier"])).toEqual([null, "high tier"]);
  expect(variantsOf(["BP_Crate_A", "BP_Crate_B", "BP_Crate_Winter"])).toEqual(["Crate A", "Crate B", "winter"]);
  expect(fullName({ name: { en: "Ammo Box" }, variant: "high tier" })).toBe("Ammo Box (high tier)");
});
