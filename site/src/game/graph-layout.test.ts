import { describe, expect, it } from "vitest";
import rawData from "../../../data/data.json";
import { buildIndex } from "./data-index";
import type { Box } from "./graph-layers";
import { layoutGraph } from "./graph-layout";
import { linksOf, reach } from "./graph-walk";
import { ITEM, itemGraph, usesDepth, type GraphQuery } from "./item-graph";
import { recipe } from "./recipe";
import { bestPaths, breakdownOutputs, pathCmp, sourcePaths } from "./sources";
import type { Data } from "./types";

const idx = buildIndex(rawData as unknown as Data);
const everything = (): boolean => true;

function query(item: string, changes: Partial<GraphQuery> = {}): GraphQuery {
  const paths = sourcePaths(idx, item, { recycling: true, salvaging: true, depth: 2 }, everything);
  return {
    idx,
    item,
    isShown: everything,
    recipeOf: name => recipe(idx, name, false),
    depth: 0,
    hasIngredients: true,
    hasBreakdown: true,
    sources: bestPaths(paths, pathCmp("per")).slice(0, 8),
    ...changes,
  };
}

const measure = (text: string): number => text.length * 7;
const layout = (item: string, maxDownWidth = Infinity) => layoutGraph(itemGraph(query(item)), measure, maxDownWidth);
const overlap = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const ITEMS = ["Chemicals", "Metal Parts", "Kettle V", "Wasp Driver", "Rubber Parts", "ARC Alloy"].filter(name => idx.ITEMS[name]);

describe("item graph", () => {
  it("knows the items the tests use", () => {
    expect(ITEMS.length).toBeGreaterThan(3);
  });
  it("puts ingredients, uses and the breakdown around the item, each once", () => {
    for (const item of ITEMS) {
      const { nodes, edges } = itemGraph(query(item));
      expect(nodes.get(ITEM)!.name).toBe(item);
      for (const { from, to } of edges) expect(nodes.has(from) && nodes.has(to), item).toBe(true);
      const keys = edges.map(({ from, to, kind }) => `${from}>${to}>${kind}`);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });
  it("shows no more levels of uses than asked for or than there are", () => {
    const full = usesDepth(query("Chemicals"));
    expect(full).toBeGreaterThan(1);
    expect(itemGraph(query("Chemicals", { depth: 1 })).depth).toBe(1);
    expect(itemGraph(query("Chemicals", { depth: 99 })).depth).toBe(full);
  });
  it("leaves out what is switched off", () => {
    const { nodes } = itemGraph(query("Kettle V", { hasIngredients: false, hasBreakdown: false, sources: [] }));
    expect([...nodes.values()].filter(({ side }) => side === "from" || side === "down")).toEqual([]);
  });
});

describe("graph layout", () => {
  it("draws every item once, without overlaps", () => {
    for (const item of ITEMS) {
      for (const maxDownWidth of [Infinity, 300]) {
        const { items } = layout(item, maxDownWidth);
        items.forEach((box, i) => {
          for (const other of items.slice(i + 1)) expect(overlap(box, other), `${item}: ${box.id} ${other.id}`).toBe(false);
        });
      }
    }
  });
  it("gives a long edge a waypoint in every column it skips", () => {
    for (const item of ITEMS) {
      const { edges, boxes } = layout(item);
      for (const { from, to, via } of edges) {
        const [a, b] = [boxes.get(from)!, boxes.get(to)!];
        if (b.side !== "down") expect(via).toHaveLength(Math.max(0, b.level - a.level - 1));
        via.forEach((id, i) => expect(boxes.get(id)!.level).toBe(a.level + i + 1));
      }
    }
  });
  it("breaks a breakdown row that is too wide into two", () => {
    const both = { recycling: true, salvaging: true };
    const item = idx.NAMES.find(name => breakdownOutputs(idx, name, both, everything).length > 2)!;
    const wide = layout(item);
    const narrow = layout(item, 1);
    expect(new Set(wide.down.map(({ y }) => y)).size).toBe(1);
    expect(new Set(narrow.down.map(({ y }) => y)).size).toBe(2);
  });
});

describe("walking the graph", () => {
  it("finds the whole chain and survives circles", () => {
    const { before, after } = linksOf(["a", "b", "c", "d"], [{ from: "a", to: "b" }, { from: "b", to: "c" }, { from: "c", to: "a" }]);
    expect([...reach("a", after)].sort()).toEqual(["a", "b", "c"]);
    expect([...reach("d", before)]).toEqual(["d"]);
  });
});
