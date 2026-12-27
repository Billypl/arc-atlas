import { describe, expect, it } from "vitest";
import { spotLinks, type LootMaps } from "../src/data/loot";
import rawPlaces from "../../data/places.json";

const m: LootMaps = { spots: { "heavy-gun-parts": { i: "Salvage_Mat_HeavyGunParts", n: { TheDam_02: 5, BuriedCity_01: 9, New_01: 1 } } }, names: rawPlaces.maps };

describe("loot map links", () => {
  it("lists the maps, most spots first, each opening the item on that map", () => {
    expect(spotLinks(m, "heavy-gun-parts", "pl", "loot/")).toEqual([
      { name: rawPlaces.maps.BuriedCity_01.pl, n: 9, href: "loot/#BuriedCity_01/i=Salvage_Mat_HeavyGunParts" },
      { name: rawPlaces.maps.TheDam_02.pl, n: 5, href: "loot/#TheDam_02/i=Salvage_Mat_HeavyGunParts" },
      { name: "New_01", n: 1, href: "loot/#New_01/i=Salvage_Mat_HeavyGunParts" }, // mapa, której atlas jeszcze nie zna
    ]);
  });
  it("shows nothing without the map or for an item that is on none", () => {
    expect(spotLinks(null, "heavy-gun-parts", "en")).toEqual([]);
    expect(spotLinks(m, "constructor", "en")).toEqual([]);
  });
});
