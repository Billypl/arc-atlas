import { describe, expect, it } from "vitest";
import { gunAt, killPart, type Gun } from "./time-to-kill";
import type { Data } from "./types";
import type { Enemies, EnemyPart } from "./machine-types";
import rawData from "../../../data/data.json";
import rawEnemies from "../../../data/enemies.json";

const data = rawData as unknown as Data, { enemies } = rawEnemies as unknown as Enemies;
const gun = (w: string, lv = 1, levels = 4) => gunAt(data.weapons![w], lv, levels)!;
const g: Gun = { shot: 10, armor: 0.2, weak: 1.5, rpm: 60, mag: 5, reload: 3 };
const part = (cls: EnemyPart["cls"], hp: number): EnemyPart => ({ k: "Joint", cls, hp, n: 1 });

describe("killPart", () => {
  it("uses the weapon's multiplier for the part's class", () => {
    expect(killPart(g, part("Normal", 30))).toEqual({ shots: 3, secs: 2 });
    expect(killPart(g, part("WeakPoint", 30))!.shots).toBe(2);
    expect(killPart(g, part("Armor", 10))!.shots).toBe(5);
  });
  it("adds reloads between magazines, never after the last shot", () => {
    expect(killPart(g, part("Normal", 50))).toEqual({ shots: 5, secs: 4 });
    expect(killPart(g, part("Normal", 60))).toEqual({ shots: 6, secs: 7 });
    expect(killPart({ ...g, mag: 1, reload: 0.5 }, part("Normal", 20))!.secs).toBe(1);
  });
  it("keeps the shots when the reload time is unknown", () => {
    expect(killPart({ ...g, reload: null }, part("Normal", 60))).toEqual({ shots: 6, secs: null });
  });
  it("has nothing to say about indestructible parts", () => {
    expect(killPart(g, part("Normal", 999999))).toBeNull();
    expect(killPart(g, { ...part("Normal", 10), ind: 1 })).toBeNull();
  });
});

describe("weapons", () => {
  it("reads the multipliers from game data", () => {
    expect(gun("Ferro")).toMatchObject({ shot: 40, armor: 1.5, weak: 1 });
    expect(gun("Equalizer", 1, 1)).toMatchObject({ armor: 2.5, weak: 1.5 });
    expect(gun("Il Toro").shot).toBe(63);
  });
  it("agree with the wiki on armor penetration", () => {
    const off = Object.entries(data.weapons!).filter(([, w]) => Math.abs((w.game?.arcArmor ?? 1) - parseFloat(w.arc!.match(/\(([\d.]+)/)![1])) > 1e-9);
    expect(off.map(([n]) => n)).toEqual([]);
  });
  it("Ferro needs 5 shots for a Bastion joint", () => {
    const joint = enemies.find(e => e.id === "bastion")!.parts.find(p => p.k === "Joint")!;
    expect(killPart(gun("Ferro"), joint)!.shots).toBe(5);
  });
});

describe("loot", () => {
  it("covers every machine in enemies.json with known items", () => {
    expect(data.arcs!.map(a => a.id)).toEqual(enemies.map(e => e.id));
    expect(data.arcs!.filter(a => !a.loot.length).map(a => a.id)).toEqual(["frigate-cannon"]);
    expect(data.arcs!.flatMap(a => a.loot).filter(n => !data.items[n])).toEqual([]);
  });
});
