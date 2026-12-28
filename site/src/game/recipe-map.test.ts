import { describe, expect, it } from "vitest";
import rawData from "../../../data/data.json";
import { buildIndex } from "./data-index";
import { recipeMap } from "./recipe-map";
import type { Data } from "./types";

const idx = buildIndex(rawData as unknown as Data);

describe("recipe map", () => {
  it("puts every item above its ingredients", () => {
    const { items, links } = recipeMap(idx, () => true, false);
    const tiers = new Map(items.map(({ name, tier }) => [name, tier]));
    const raw = items.filter(({ name }) => !idx.byOut.has(name));
    expect(raw.length).toBeGreaterThan(0);
    for (const { name, tier } of raw) expect(tier, name).toBe(0);
    const rising = links.filter(({ from, to }) => tiers.get(from)! < tiers.get(to)!);
    // przepisy, które zataczają koło, nie mają jednego porządku
    expect(rising.length / links.length).toBeGreaterThan(0.9);
  });
  it("counts the links of an item", () => {
    const { items, links } = recipeMap(idx, () => true, true);
    for (const { name, links: count } of items) {
      const own = links.filter(({ from, to }) => from === name || to === name);
      expect(own, name).toHaveLength(count);
    }
  });
  it("adds recycling and hides filtered items on request", () => {
    const withRecycling = recipeMap(idx, () => true, true);
    expect(withRecycling.links.some(({ kind }) => kind === "recycling")).toBe(true);
    expect(withRecycling.items.some(({ tier }) => tier === -1)).toBe(true);
    const { items } = recipeMap(idx, name => name !== "Chemicals", true);
    expect(items.some(({ name }) => name === "Chemicals")).toBe(false);
  });
});
