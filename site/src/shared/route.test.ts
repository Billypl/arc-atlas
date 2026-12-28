import { describe, expect, it } from "vitest";
import { buildIndex } from "../game/data-index";
import type { Data } from "../game/types";
import { slug } from "../game/names";
import { itemTypes } from "../game/item-types";
import { resolve, sectionOf, typeHash } from "./route";
import rawData from "../../../data/data.json";

const idx = buildIndex(rawData as unknown as Data);

describe("routes", () => {
  it("lists every item exactly once in the catalogue", () => {
    const all = itemTypes(idx).flatMap(([, l]) => l);
    expect(all.length).toBe(idx.NAMES.length);
    expect(new Set(all)).toEqual(new Set(idx.NAMES));
  });
  it("opens every item, type, amplification, machine and place by its own address", () => {
    for (const n of idx.NAMES) expect(resolve(slug(n), idx), n).toEqual({ view: "item", id: n });
    for (const [k] of itemTypes(idx)) expect(resolve(typeHash(k), idx)).toEqual({ view: "items", id: k });
    for (const [h, a] of idx.AMPSLUG) expect(resolve(h, idx)).toEqual({ view: "amp", id: a });
    for (const a of idx.D.arcs!) expect(resolve("arc-" + a.id, idx)).toEqual({ view: "arcs", id: a.id });
    for (const p of idx.D.places!) expect(resolve("place-" + p.id, idx)).toEqual({ view: "arcs", id: "place:" + p.id });
  });
  it("says so when there is no such page", () => {
    for (const s of ["nope", "place-xyz", "arc-xyz", "items-xyz", "constructor"]) expect(resolve(s, idx).view, s).toBe("missing");
    expect(resolve("", idx).view).toBe("home");
  });
  it("marks the section a page belongs to", () => {
    const sec = (s: string) => sectionOf(resolve(s, idx));
    expect(["chemicals", "items-key", "amps", "place-emperor", "places", "arc-bastion", "arcs", "map", "list", "", "nope"].map(sec))
      .toEqual(["items", "items", "items", "places", "places", "machines", "machines", "map", "list", "", ""]);
  });
});
