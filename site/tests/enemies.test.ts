import { describe, expect, it } from "vitest";
import { outlasts, roleOf, rows, unbreakable } from "../src/calc/enemies";
import type { Enemies } from "../src/data/types";
import { en } from "../src/i18n/en";
import raw from "../../data/enemies.json";

const { enemies } = raw as unknown as Enemies;
const get = (id: string) => enemies.find(e => e.id === id)!;

describe("ARC parts", () => {
  it("lists weak points first and parts that outlast the body last", () => {
    const b = get("bastion"), roles = rows(b).map(i => roleOf(b, b.parts[i]));
    expect(roles.slice(0, 4)).toEqual(["weak", "weak", "crit", "body"]);
    expect(roles.at(-1)).toBe("tough");
  });
  it("keeps a weak point a weak point even when it has more HP than the body", () => {
    const h = get("hornet"), core = h.parts.find(p => p.cls === "WeakPoint")!;
    expect(outlasts(h, core)).toBe(true);
    expect(roleOf(h, core)).toBe("weak");
  });
  it("knows the Frigate Cannon can't be destroyed", () => {
    expect(enemies.filter(unbreakable).map(e => e.id)).toEqual(["frigate-cannon"]);
  });
  it("has a text for every part, variant and damage type", () => {
    const keys = enemies.flatMap(e => [...e.parts.flatMap(p => [`arc.k.${p.k}`, ...(p.sub ? [`arc.s.${p.sub}`] : [])]), ...e.attacks.map(a => `arc.d.${a.type}`)]);
    expect([...new Set(keys)].filter(k => !(k in en))).toEqual([]);
  });
});
