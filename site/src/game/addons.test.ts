import { describe, expect, it } from "vitest";
import type { Amp, AmpFx, Mod } from "../data/types";
import {
  blockerOf, blocksSlot, conflictsOf, decodeLoadout, effectSources, emptyLoadout, encodeLoadout, loadoutItems, toggleAddon,
} from "./addons";
import type { Addon, Loadout } from "./addons";
import type { Weapon } from "./weapon";

const mod = (name: string, slot: string): Mod => ({ name, slot, fx: [`10% Increased ${name}`], weapons: ["Kettle"] });
const amp = (name: string, conflicts: string[] = []): AmpFx =>
  ({ weapon: "Kettle V", amp: name, desc: "", fx: ["+1 Damage"], conflicts });
const material = (name: string, requires: string | null = null): Amp =>
  ({ weapon: "Kettle V", amp: name, item: `${name} Part`, qty: 2, research: null, requires });

const kettleV: Weapon = {
  name: "Kettle V",
  base: "Kettle",
  nameV: "Kettle V",
  isV: true,
  level: 5,
  levels: 5,
  mods: [mod("Grip I", "Underbarrel"), mod("Grip II", "Underbarrel"), mod("Big Mag", "Light-Mag")],
  amps: [amp("Burst"), amp("More Burst"), amp("Even More Burst"), amp("Drum", ["Magazine Mod"]), amp("Silent", ["Burst"])],
  ampRows: [material("Burst"), material("More Burst", "Burst"), material("Even More Burst", "More Burst"), material("Drum")],
};
const kettleI: Weapon = { ...kettleV, name: "Kettle I", isV: false, level: 1 };

const asMod = (name: string): Addon => ({ kind: "mod", name });
const asAmp = (name: string): Addon => ({ kind: "amp", name });
const equip = (...addons: Addon[]): Loadout =>
  addons.reduce((loadout, addon) => toggleAddon(kettleV, loadout, addon), emptyLoadout("Kettle"));

describe("conflicts", () => {
  it("maps slot names from Conflicts to mod slots", () => {
    expect(blocksSlot("Magazine Mod", "Light-Mag")).toBe(true);
    expect(blocksSlot("Magazine Mod", "Shotgun-Mag")).toBe(true);
    expect(blocksSlot("Magazine Mod", "Stock")).toBe(false);
    expect(blocksSlot("Stock Mod", "Stock")).toBe(true);
    expect(blocksSlot("X-Rounds", "Stock")).toBe(false);
  });

  it("works both ways when the wiki lists only one", () => {
    const [burst, , , , silent] = kettleV.amps;
    expect(conflictsOf(burst, kettleV.amps)).toEqual(["Silent"]);
    expect(conflictsOf(silent, kettleV.amps)).toEqual(["Burst"]);
  });
});

describe("toggleAddon", () => {
  it("replaces a mod in the same slot and takes off the same mod", () => {
    const both = equip(asMod("Grip I"), asMod("Grip II"), asMod("Big Mag"));
    expect([...both.mods.values()]).toEqual(["Grip II", "Big Mag"]);
    expect([...toggleAddon(kettleV, both, asMod("Grip II")).mods.values()]).toEqual(["Big Mag"]);
  });

  it("takes off mods from the slots an amplification blocks", () => {
    const loadout = equip(asMod("Grip I"), asMod("Big Mag"), asAmp("Drum"));
    expect([...loadout.mods.values()]).toEqual(["Grip I"]);
  });

  it("takes off the amplifications that needed the removed one, also indirectly", () => {
    const loadout = equip(asAmp("Burst"), asAmp("More Burst"), asAmp("Even More Burst"), asAmp("Drum"));
    expect(toggleAddon(kettleV, loadout, asAmp("Burst")).amps).toEqual(["Drum"]);
  });

  it("leaves the given loadout alone", () => {
    const loadout = equip(asMod("Big Mag"));
    toggleAddon(kettleV, loadout, asAmp("Drum"));
    expect([...loadout.mods.values()]).toEqual(["Big Mag"]);
    expect(loadout.amps).toEqual([]);
  });
});

describe("blockerOf", () => {
  it("says what is in the way", () => {
    expect(blockerOf(kettleV, equip(asAmp("Drum")), asMod("Big Mag"))).toEqual({ reason: "slotTaken", by: ["Drum"] });
    expect(blockerOf(kettleV, equip(asAmp("Burst")), asAmp("Silent"))).toEqual({ reason: "conflictsWith", by: ["Burst"] });
    expect(blockerOf(kettleV, equip(), asAmp("More Burst"))).toEqual({ reason: "needs", by: ["Burst"] });
    expect(blockerOf(kettleV, equip(asAmp("Burst")), asAmp("More Burst"))).toBeNull();
  });

  it("ignores amplifications below level V", () => {
    expect(blockerOf(kettleI, equip(asAmp("Drum")), asMod("Big Mag"))).toBeNull();
  });
});

describe("what a loadout gives", () => {
  const loadout = equip(asMod("Grip I"), asAmp("Burst"));

  it("counts amplifications at level V only", () => {
    expect(effectSources(kettleV, loadout).map(({ name }) => name)).toEqual(["Grip I", "Burst"]);
    expect(effectSources(kettleI, loadout).map(({ name }) => name)).toEqual(["Grip I"]);
    expect(loadoutItems(kettleV, loadout)).toEqual([["Kettle V", 1], ["Grip I", 1], ["Burst Part", 2]]);
    expect(loadoutItems(kettleI, loadout)).toEqual([["Kettle I", 1], ["Grip I", 1]]);
  });
});

describe("loadout links", () => {
  it("reads back what it wrote, in the same order", () => {
    const loadout = equip(asMod("Grip I"), asAmp("Burst"), asAmp("More Burst"));
    const code = encodeLoadout(loadout);
    expect(code).toBe("grip-i,burst,more-burst");
    expect(decodeLoadout(kettleV, code)).toEqual({ loadout, skipped: 0 });
  });

  it("counts unknown, repeated and blocked add-ons", () => {
    const { loadout, skipped } = decodeLoadout(kettleI, "nope,burst,burst,silent,grip-i,");
    expect(skipped).toBe(3);
    expect(loadout.amps).toEqual(["Burst"]);
    expect([...loadout.mods.values()]).toEqual(["Grip I"]);
  });
});
