// Dodatki na broni: mody (po jednym na slot, na każdym poziomie) i amplifikacje (tylko na V).
// Co się z czym wyklucza, co czego wymaga i jak wygląda zestaw po założeniu albo zdjęciu dodatku.
import type { Source } from "../calc/loadout";
import type { AmpFx, Qty } from "../data/types";
import { slug } from "../data/util";
import type { Weapon } from "./weapon";

export type AddonKind = "mod" | "amp";

export interface Addon {
  kind: AddonKind;
  name: string;
}

export interface Loadout {
  /** broń bez poziomu: poziomy tej samej broni mają wspólny zestaw */
  base: string;
  /** slot → mod */
  mods: Map<string, string>;
  /** w kolejności zakładania */
  amps: string[];
}

/** Dlaczego dodatku nie da się założyć i przez co. */
export interface Blocker {
  reason: "slotTaken" | "conflictsWith" | "needs";
  by: string[];
}

const NO_SLOT = "—";

export const emptyLoadout = (base: string): Loadout => ({ base, mods: new Map(), amps: [] });

export const isEmpty = ({ mods, amps }: Loadout): boolean => !mods.size && !amps.length;

export const addonNames = ({ mods, amps }: Loadout): string[] => [...mods.values(), ...amps];

/* ---------- konflikty ---------- */

/** Konflikt z całą grupą slotów („Magazine Mod”), a nie z inną amplifikacją. */
export const isSlotConflict = (conflict: string): boolean => /\sMod$/i.test(conflict);

/** Czy „Magazine Mod” z listy konfliktów dotyczy slotu („Light-Mag”, „Shotgun-Mag”…). */
export function blocksSlot(conflict: string, slot: string | null): boolean {
  const match = conflict.match(/^(.+?)\s+Mod$/i);
  if (!match || !slot) return false;
  const group = match[1].toLowerCase();
  const part = group === "magazine" ? "mag" : group;
  return slot.toLowerCase().split("-").includes(part);
}

export const ampBlocksSlot = (amp: AmpFx, slot: string | null): boolean =>
  amp.conflicts.some(conflict => blocksSlot(conflict, slot));

/** Konflikty amplifikacji na jednej broni w obie strony (wiki czasem wpisuje je tylko po jednej stronie). */
export function conflictsOf(amp: AmpFx, all: AmpFx[]): string[] {
  const conflicts = new Set(amp.conflicts);
  for (const other of all) {
    if (other !== amp && other.conflicts.includes(amp.amp)) conflicts.add(other.amp);
  }
  const slotsLast = (a: string, b: string): number => Number(isSlotConflict(a)) - Number(isSlotConflict(b));
  return [...conflicts].sort((a, b) => slotsLast(a, b) || a.localeCompare(b));
}

/* ---------- zakładanie ---------- */

const findAmp = (weapon: Weapon, name: string): AmpFx | undefined => weapon.amps.find(amp => amp.amp === name);

const slotOf = (weapon: Weapon, mod: string): string => weapon.mods.find(({ name }) => name === mod)?.slot || NO_SLOT;

/** Amplifikacja, którą trzeba mieć wcześniej. */
export const requiredAmp = (weapon: Weapon, name: string): string | null =>
  weapon.ampRows.find(row => row.amp === name && row.requires)?.requires || null;

export function isEquipped(weapon: Weapon, loadout: Loadout, { kind, name }: Addon): boolean {
  if (kind === "amp") return loadout.amps.includes(name);
  return loadout.mods.get(slotOf(weapon, name)) === name;
}

function modBlocker(weapon: Weapon, loadout: Loadout, name: string): Blocker | null {
  if (!weapon.isV) return null;
  const slot = slotOf(weapon, name);
  const by = loadout.amps.filter(ampName => {
    const amp = findAmp(weapon, ampName);
    return amp && ampBlocksSlot(amp, slot);
  });
  return by.length ? { reason: "slotTaken", by } : null;
}

function ampBlocker(weapon: Weapon, loadout: Loadout, name: string): Blocker | null {
  if (loadout.amps.includes(name)) return null;
  const amp = findAmp(weapon, name);
  const conflicts = amp ? conflictsOf(amp, weapon.amps) : [];
  const by = conflicts.filter(conflict => loadout.amps.includes(conflict));
  if (by.length) return { reason: "conflictsWith", by };
  const required = requiredAmp(weapon, name);
  return required && !loadout.amps.includes(required) ? { reason: "needs", by: [required] } : null;
}

/** null: da się założyć. */
export function blockerOf(weapon: Weapon, loadout: Loadout, { kind, name }: Addon): Blocker | null {
  return kind === "mod" ? modBlocker(weapon, loadout, name) : ampBlocker(weapon, loadout, name);
}

/** Zdejmowana amplifikacja razem z tymi, które jej wymagają (także pośrednio). */
function withDependents(weapon: Weapon, equipped: string[], removed: string): Set<string> {
  const dropped = new Set([removed]);
  let before = 0;
  while (before < dropped.size) {
    before = dropped.size;
    for (const name of equipped) {
      const required = requiredAmp(weapon, name);
      if (required && dropped.has(required)) dropped.add(name);
    }
  }
  return dropped;
}

function toggleMod(weapon: Weapon, loadout: Loadout, name: string): Loadout {
  const slot = slotOf(weapon, name);
  const mods = new Map(loadout.mods);
  if (mods.get(slot) === name) mods.delete(slot);
  else mods.set(slot, name);
  return { ...loadout, mods };
}

function toggleAmp(weapon: Weapon, loadout: Loadout, name: string): Loadout {
  if (loadout.amps.includes(name)) {
    const dropped = withDependents(weapon, loadout.amps, name);
    return { ...loadout, amps: loadout.amps.filter(amp => !dropped.has(amp)) };
  }
  const added = findAmp(weapon, name);
  const kept = [...loadout.mods].filter(([slot]) => !(added && ampBlocksSlot(added, slot)));
  return { ...loadout, mods: new Map(kept), amps: [...loadout.amps, name] };
}

/**
 * Zestaw po kliknięciu „Załóż” albo „Zdejmij”: mod zastępuje inny w tym samym slocie, amplifikacja zdejmuje mody
 * ze slotów, które blokuje, a zdjęta zabiera te, które jej wymagały.
 */
export function toggleAddon(weapon: Weapon, loadout: Loadout, { kind, name }: Addon): Loadout {
  return kind === "mod" ? toggleMod(weapon, loadout, name) : toggleAmp(weapon, loadout, name);
}

/* ---------- co wynika z zestawu ---------- */

/** Źródła efektów do obliczeń; amplifikacje liczą się tylko na V. */
export function effectSources(weapon: Weapon, loadout: Loadout): Source[] {
  const mods = [...loadout.mods.values()].map((name): Source => {
    const fx = weapon.mods.find(mod => mod.name === name)?.fx || [];
    return { name, kind: "mod", fx };
  });
  if (!weapon.isV) return mods;
  const amps = loadout.amps.flatMap((name): Source[] => {
    const amp = findAmp(weapon, name);
    return amp ? [{ name, kind: "amp", fx: amp.fx }] : [];
  });
  return [...mods, ...amps];
}

/** Do Listy: broń na tym poziomie, założone mody i materiały amplifikacji (tylko na V). */
export function loadoutItems(weapon: Weapon, loadout: Loadout): Qty[] {
  const items: Qty[] = [weapon.name, ...loadout.mods.values()].map(name => [name, 1]);
  if (!weapon.isV) return items;
  for (const name of loadout.amps) {
    for (const row of weapon.ampRows) {
      if (row.amp === name) items.push([row.item, row.qty]);
    }
  }
  return items;
}

/* ---------- zestaw w linku ---------- */
// Slugi modów, potem amplifikacji w kolejności zakładania: „Increased Burst” musi przyjść po „Charged Burst”.

export const encodeLoadout = (loadout: Loadout): string => addonNames(loadout).map(slug).join(",");

function findAddon({ mods, amps }: Weapon, code: string): Addon | null {
  const mod = mods.find(({ name }) => slug(name) === code);
  if (mod) return { kind: "mod", name: mod.name };
  const amp = amps.find(({ amp: name }) => slug(name) === code);
  return amp ? { kind: "amp", name: amp.amp } : null;
}

/** Zestaw z linku i liczba dodatków, których nie dało się założyć (nie pasują albo się wykluczają). */
export function decodeLoadout(weapon: Weapon, code: string): { loadout: Loadout; skipped: number } {
  const onV = { ...weapon, isV: true };
  let loadout = emptyLoadout(weapon.base);
  let skipped = 0;
  for (const part of code.split(",").filter(Boolean)) {
    const addon = findAddon(onV, part);
    if (!addon || isEquipped(onV, loadout, addon) || blockerOf(onV, loadout, addon)) skipped += 1;
    else loadout = toggleAddon(onV, loadout, addon);
  }
  return { loadout, skipped };
}
