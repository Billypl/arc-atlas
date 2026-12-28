// Rodzaje przedmiotów z wiki.
import { groupBy } from "./collections";
import type { Index } from "./data-index";
import { typeOf } from "./items";

/** Przedmioty bez rodzaju. */
const OTHER = "Other";

/** Rodzaje i ich przedmioty, od najliczniejszego; „Other” na końcu. */
export function itemTypes(idx: Index): [type: string, names: string[]][] {
  const types = [...groupBy(idx.NAMES, name => typeOf(idx, name))];
  return types.sort(([a, namesA], [b, namesB]) =>
    Number(a === OTHER) - Number(b === OTHER) || namesB.length - namesA.length || a.localeCompare(b));
}
