import { describe, expect, it } from "vitest";
import { levelOf } from "../weapon";
import { computeStats } from "./compute";
import { parseEffect } from "./effect";
import { parsePiece, parseShot } from "./infobox";
import type { WeaponInfo } from "../types";

const kettle: WeaponInfo = {
  stats: { damage: ["8.5"], firerate: ["450 RPM"], magsize: ["20"], reloadtime: ["5s", "4.5s", "4s", "3.5s"], durability: ["625", "698", "781", "898"] },
  perks: { "4": ["75% Increased Bullet Velocity", "40% Reduced Reload Time", "+30 Durability"] },
};
const row = (r: ReturnType<typeof computeStats>, k: string) => r.rows.find(x => x.key === k)!;

describe("parseEffect / parsePiece", () => {
  it("reads effects and normalises wiki spellings", () => {
    expect(parseEffect("40% Reduced Horizontal Recoil")).toEqual({ stat: "Horizontal Recoil", n: -40, pct: true, unit: "%" });
    expect(parseEffect("25% Reduced Horizontal Recoil Control")).toEqual({ stat: "Horizontal Recoil", n: -25, pct: true, unit: "%" });
    expect(parseEffect("-4 Magazine Size")).toEqual({ stat: "Magazine Size", n: -4, pct: false, unit: "" });
    expect(parseEffect("+5/s Burn Damage")).toEqual({ stat: "Burn Damage", n: 5, pct: false, unit: "/s" });
    expect(parseEffect("+2s Burn Duration")).toEqual({ stat: "Burn Duration", n: 2, pct: false, unit: "s" });
    expect(parseEffect("50% Increased Recoil Recovery Duration")?.stat).toBe("Recoil Recovery Time");
    expect(parseEffect("Makes it automatic")).toBeNull();
  });
  it("reads infobox values", () => {
    expect(parsePiece("450 RPM")).toEqual({ n: 450, unit: " RPM", raw: "450 RPM", note: "" });
    expect(parsePiece("85 Rpm (200 Rpm in Hip fire)")).toMatchObject({ n: 85, unit: " RPM", note: "200 Rpm in Hip fire" });
    expect(parsePiece("50 Inner Beam (Hipfire)")).toMatchObject({ n: 50, unit: "", note: "Inner Beam (Hipfire)" });
    expect(parsePiece("1,000 Rpm").n).toBe(1000);
    expect(parsePiece("3s.")).toMatchObject({ n: 3, unit: "s" });
    expect(parsePiece("7×9 (63)").n).toBeNull();
  });
  it("reads damage written as projectiles × damage", () => {
    expect(parseShot("7×9 (63)", true)).toEqual({ pellets: 9, per: 7, guessed: true });
    expect(parseShot("16 (2x8)", false)).toEqual({ pellets: 2, per: 8, guessed: true });
    expect(parseShot("49.5(5.5*9)", true)).toEqual({ pellets: 9, per: 5.5, guessed: false });
    expect(parseShot("25", false)).toBeNull();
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
    expect(r.mods).toEqual([{ stat: "Bullet Velocity", pct: 75, flat: 0, unit: "", good: true, by: ["lvl 4"] }]);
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
    // jedna wartość wytrzymałości: na wyższym poziomie szacunek wiki (I / 0.8 na III)
    expect(row(r, "durability")).toMatchObject({ value: 235 });
    expect(r.warns).toContainEqual({ key: "durability", code: "durEstimate" });
  });
  it("computes variants of a weapon without levels (hipfire / ADS)", () => {
    const r = computeStats({ stats: { firerate: ["55 RPM (Hipfire)", "37.5 RPM (ADS)"] } }, 1, 1, [{ name: "M", kind: "mod", fx: ["20% Increased Fire Rate"] }]);
    expect(row(r, "firerate")).toMatchObject({ base: 55, value: 66, unit: " RPM", note: "Hipfire", alts: [{ note: "ADS", base: 37.5, value: 45 }] });
  });
  it("gives every level the unit the wiki wrote only once", () => {
    const r = computeStats({ stats: { firerate: ["273", "288", "303", "319 RPM"] } }, 1, 4, []);
    expect(row(r, "firerate")).toMatchObject({ value: 273, unit: " RPM" });
  });
  it("takes RPM from the Weapons table when the infobox has a bar value, and warns", () => {
    const w: WeaponInfo = { stats: { firerate: ["18.3"] }, rpm: "284 RPM", perks: { "4": ["60% Increased Fire Rate"] } };
    const r = computeStats(w, 4, 5, []);
    expect(row(r, "firerate")).toMatchObject({ value: 454.4, unit: " RPM" });
    expect(r.warns).toContainEqual({ key: "firerate", code: "rpmTable", args: { game: "18.3" } });
    const g = computeStats({ stats: { firerate: ["20.3"] }, rpm: "40 RPM", game: { rpmFill: true } }, 1, 1, []);
    expect(g.warns.map(x => x.code)).toContain("rpmGame");
    const u = computeStats({ stats: { firerate: ["20.3"] }, rpm: "20.3" }, 1, 1, []);
    expect(u.warns.map(x => x.code)).toContain("unit");
  });
  it("splits shotgun damage into projectiles and applies Slug Rounds", () => {
    const toro: WeaponInfo = { type: "Shotgun", stats: { damage: ["7×9 (63)"] } };
    const r = computeStats(toro, 5, 5, [{ name: "Slug Rounds", kind: "amp", fx: ["-8 Projectiles Per Shot", "900% Increased Projectile Damage"] }]);
    expect(row(r, "damage")).toMatchObject({ base: 7, value: 70 });
    expect(row(r, "projectiles")).toMatchObject({ base: 9, value: 1 });
    expect(row(r, "shotdamage")).toMatchObject({ base: 63, value: 70, good: true });
    expect(r.warns.map(x => x.code)).toContain("pellets");
  });
  it("shows the range for a missing level and flags wiki values that disagree with the perk", () => {
    const w: WeaponInfo = { stats: { durability: ["759", null, null, "1095"], reloadtime: ["5s", "4.5s", "4s", "3.5s"] }, perks: { "4": ["40% Reduced Reload Time"] } };
    expect(row(computeStats(w, 2, 5, []), "durability")).toMatchObject({ value: 843 });
    expect(row(computeStats({ stats: { reloadtime: ["3s", null, "2s"] } }, 2, 5, []), "reloadtime")).toMatchObject({ value: null, text: "3–2" });
    expect(computeStats(w, 4, 5, []).warns).toContainEqual({ key: "reloadtime", code: "levelMismatch", args: { wiki: 3.5, calc: 3, unit: "s" } });
  });
  it("models round-by-round reloads from the level values", () => {
    const w: WeaponInfo = { stats: { magsize: ["5", "6", "7", "8"], reloadtime: ["3.8s", "4.5s", "5.2s", "5.9s"] } };
    const r = computeStats(w, 4, 5, [{ name: "More Reload", kind: "amp", fx: ["+1 Shells Loaded at a time"] }]);
    expect(row(r, "reloadtime")).toMatchObject({ base: 5.9, value: 3.1 });
    expect(r.warns.map(x => x.code)).toEqual(expect.arrayContaining(["perRound", "loadedAssume"]));
  });
  it("keeps effects it cannot turn into numbers, and multiplies percentages on request", () => {
    const src = [{ name: "A", kind: "amp" as const, fx: ["Converts to burst", "40% Reduced Vertical Recoil"] }, { name: "B", kind: "mod" as const, fx: ["25% Reduced Vertical Recoil"] }];
    const r = computeStats(kettle, 1, 5, src);
    expect(r.other).toEqual([{ text: "Converts to burst", by: ["A"] }]);
    expect(r.mods[0].pct).toBe(-65);
    expect(computeStats(kettle, 1, 5, src, { mul: true }).mods[0].pct).toBe(-55);
  });
  it("warns where the numbers are assumptions", () => {
    const w: WeaponInfo = { stats: { range: ["40"], stability: ["70"] } };
    const r = computeStats(w, 1, 1, [{ name: "Muzzle Brake III", kind: "mod", fx: ["25% Reduced Vertical Recoil Control", "10% Increased Distance Until Damage Falloff"] }]);
    expect(row(r, "range").value).toBe(44);
    expect(r.warns.map(x => x.code)).toEqual(expect.arrayContaining(["control", "falloff", "derived"]));
    const big = computeStats(w, 1, 1, [{ name: "X", kind: "amp", fx: ["90% Reduced Base Dispersion", "20% Reduced Base Dispersion"] }]);
    expect(big.warns.map(x => x.code)).toContain("pctOver");
  });
  it("computes DPS, magazine damage and DPS with reloads", () => {
    const r = computeStats(kettle, 1, 5, []);
    expect(row(r, "dps").value).toBe(63.8); // 8.5 × 450 / 60
    expect(row(r, "magdamage").value).toBe(170);
    expect(row(r, "sustained").value).toBe(22.2); // 170 / (20 / 7.5 + 5)
    const b = computeStats({ mode: "3-Round Burst", stats: { damage: ["10"], firerate: ["300 RPM"] } }, 1, 1, []);
    expect(b.warns.map(x => x.code)).toContain("burst");
    expect(computeStats({ stats: { damage: ["10"], firerate: ["9"] } }, 1, 1, []).rows.some(x => x.key === "dps")).toBe(false);
  });
  it("counts durability in shots and lowers it with Durability Burn Rate", () => {
    const r = computeStats(kettle, 4, 5, [{ name: "Compensator III", kind: "mod", fx: ["20% Increased Durability Burn Rate"] }]);
    expect(row(r, "durability")).toMatchObject({ base: 898, value: 748, good: false, by: ["Compensator III"] });
  });
});
