import { describe, expect, it } from "vitest";
import { computeStats, levelOf, parseEffect, parsePiece } from "../src/calc/loadout";
import type { WeaponInfo } from "../src/data/types";

const kettle: WeaponInfo = {
  stats: { damage: ["8.5"], firerate: ["450 RPM"], magsize: ["20"], reloadtime: ["5s", "4.5s", "4s", "3.5s"], durability: ["625", "698", "781", "898"] },
  perks: { "4": ["75% Increased Bullet Velocity", "40% Reduced Reload Time", "+30 Durability"] },
};
const row = (r: ReturnType<typeof computeStats>, k: string) => r.rows.find(x => x.key === k)!;

describe("parseEffect / parsePiece", () => {
  it("reads effects and normalises wiki spellings", () => {
    expect(parseEffect("40% Reduced Horizontal Recoil")).toEqual({ stat: "Horizontal Recoil", n: -40, pct: true });
    expect(parseEffect("25% Reduced Horizontal Recoil Control")).toEqual({ stat: "Horizontal Recoil", n: -25, pct: true });
    expect(parseEffect("-4 Magazine Size")).toEqual({ stat: "Magazine Size", n: -4, pct: false });
    expect(parseEffect("Makes it automatic")).toBeNull();
  });
  it("reads infobox values", () => {
    expect(parsePiece("450 RPM")).toEqual({ n: 450, unit: " RPM", raw: "450 RPM" });
    expect(parsePiece("1,000 Rpm").n).toBe(1000);
    expect(parsePiece("3s.")).toMatchObject({ n: 3, unit: "s" });
    expect(parsePiece("7×9 (63)").n).toBeNull();
  });
  it("reads the level from the name", () => {
    expect([levelOf("Kettle I"), levelOf("Kettle IV"), levelOf("Kettle V"), levelOf("Aphelion")]).toEqual([1, 4, 5, 1]);
  });
});

describe("computeStats", () => {
  it("uses per-level values and does not apply that level's perk on top", () => {
    const r = computeStats(kettle, 5, 5, []);
    expect(row(r, "reloadtime")).toMatchObject({ base: 3.5, value: 3.5, unit: "s", good: null });
    expect(row(r, "durability").value).toBe(898);
    expect(r.mods).toEqual([{ stat: "Bullet Velocity", pct: 75, flat: 0, good: true, by: ["lvl 4"] }]);
  });
  it("applies mods and amps: flat first, then summed percentages", () => {
    const r = computeStats(kettle, 5, 5, [
      { name: "X-Rounds", kind: "amp", fx: ["+6.5 Base Damage", "20% Reduced Fire Rate", "-4 Magazine Size", "15% Increased Horizontal Recoil"] },
      { name: "Kinetic Converter", kind: "mod", fx: ["15% Increased Fire Rate", "20% Increased Horizontal Recoil"] },
      { name: "Angled Grip III", kind: "mod", fx: ["40% Reduced Horizontal Recoil"] },
    ]);
    expect(row(r, "damage")).toMatchObject({ base: 8.5, value: 15, good: true, by: ["X-Rounds"] });
    expect(row(r, "firerate")).toMatchObject({ base: 450, value: 427.5, good: false });
    expect(row(r, "magsize")).toMatchObject({ value: 16, good: false });
    expect(r.mods.find(m => m.stat === "Horizontal Recoil")).toMatchObject({ pct: -5, good: true, by: ["X-Rounds", "Kinetic Converter", "Angled Grip III"] });
  });
  it("applies level perks to stats the wiki gives once", () => {
    const w: WeaponInfo = { stats: { firerate: ["40"], durability: ["188"] }, perks: { "3": ["50% Increased Fire Rate", "+20 Durability"] } };
    const r = computeStats(w, 3, 4, []);
    expect(row(r, "firerate")).toMatchObject({ base: 60, value: 60, good: null });
    expect(row(r, "durability")).toMatchObject({ value: null, text: "?" });
  });
  it("shows variants of a weapon without levels as text", () => {
    const r = computeStats({ stats: { damage: ["50 (Hipfire)", "50 (ADS)"] } }, 1, 1, []);
    expect(row(r, "damage")).toMatchObject({ value: null, text: "50 (Hipfire) / 50 (ADS)" });
  });
});
