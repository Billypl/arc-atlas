// Broń na jednym poziomie razem z tym, co da się na nią założyć.
import { typeOf, weaponBase } from "./items";
import type { Index } from "./data-index";
import type { Amp, AmpFx, Mod, WeaponInfo } from "./types";

export interface Weapon {
  name: string;
  /** nazwa bez poziomu („Kettle”) */
  base: string;
  /** ta sama broń na poziomie V, jedynym z amplifikacjami */
  nameV: string;
  isV: boolean;
  level: number;
  /** ile poziomów ma ta broń */
  levels: number;
  info?: WeaponInfo;
  mods: Mod[];
  amps: AmpFx[];
  /** materiały i wymagania amplifikacji, po jednym wierszu na materiał */
  ampRows: Amp[];
}

export const LEVELS = ["I", "II", "III", "IV", "V"];

/** Poziom z nazwy przedmiotu: „Kettle IV” -> 4, „Kettle V” -> 5, „Aphelion” -> 1. */
export function levelOf(name: string): number {
  const level = LEVELS.findIndex(roman => name.endsWith(` ${roman}`));
  return level < 0 ? 1 : level + 1;
}

export function weaponOf(idx: Index, name: string): Weapon {
  const base = weaponBase(name);
  const nameV = `${base} V`;
  return {
    name,
    base,
    nameV,
    isV: name === nameV,
    level: levelOf(name),
    levels: LEVELS.filter(level => idx.ITEMS[`${base} ${level}`]).length || 1,
    info: idx.D.weapons?.[base],
    mods: idx.modsFor.get(base) || [],
    amps: idx.ampFx.get(nameV) || [],
    ampRows: idx.ampOf.get(nameV) || [],
  };
}

/** Nazwy tej samej broni na wszystkich poziomach, jakie są w danych. */
export function weaponLevels(idx: Index, base: string): string[] {
  const names = [base, ...LEVELS.map(level => `${base} ${level}`)];
  return names.filter(name => idx.ITEMS[name] && typeOf(idx, name) === "Weapon");
}

/** Przedmiot, na który prowadzi nazwa broni bez poziomu: najniższy poziom, jaki jest w danych. */
export function lowestLevel(idx: Index, base: string): string | null {
  const names = [...LEVELS.map(level => `${base} ${level}`), base];
  return names.find(name => idx.ITEMS[name]) ?? null;
}

export type GearKind = "weapon" | "mod";

/** Czy przedmiot ma uzbrojenie do pokazania i jakie; null: nie ma. */
export function gearKindOf(idx: Index, name: string): GearKind | null {
  if (idx.MODS.has(name)) return "mod";
  if (typeOf(idx, name) !== "Weapon") return null;
  const { info, mods, amps } = weaponOf(idx, name);
  return info || mods.length || amps.length ? "weapon" : null;
}
