// Adres → widok (bez DOM, żeby dało się to sprawdzić w testach).
import type { Index } from "../game/data-index";
import { itemTypes } from "../game/item-types";
import { typeHash } from "../shared/links";
import type { View } from "../shared/view";
import { PAGES } from "./pages";

export interface Route {
  view: View;
  /** przedmiot, amplifikacja, id maszyny albo miejsca ("place:…"), kategoria katalogu albo nieznany adres */
  id: string;
}

const TYPE = "items-";
const MACHINE = "arc-";
const PLACE = "place-";
/** Tak strona maszyn poznaje, że ma pokazać miejsce. */
export const PLACE_ID = "place:";

/** Strony pod stałym adresem. */
const FIXED = new Map(Object.entries(PAGES).map(([view, { address }]) => [address, view as View]));

/** To, co w adresie jest po przedrostku; null: adres go nie ma. */
const after = (hash: string, prefix: string): string | null => hash.startsWith(prefix) ? hash.slice(prefix.length) : null;

function resolveItem(hash: string, idx: Index): Route | null {
  const amp = idx.AMPSLUG.get(hash);
  if (amp !== undefined) return { view: "amp", id: amp };
  const item = idx.SLUG.get(hash);
  return item === undefined ? null : { view: "item", id: item };
}

function resolveType(hash: string, idx: Index): Route | null {
  if (!hash.startsWith(TYPE)) return null;
  const found = itemTypes(idx).find(([type]) => typeHash(type) === hash);
  return found ? { view: "items", id: found[0] } : null;
}

function resolveEncounter(hash: string, idx: Index): Route | null {
  const machine = idx.D.arcs?.find(({ id }) => id === after(hash, MACHINE));
  if (machine) return { view: "arcs", id: machine.id };
  const place = idx.D.places?.find(({ id }) => id === after(hash, PLACE));
  return place ? { view: "arcs", id: PLACE_ID + place.id } : null;
}

/** Dokąd prowadzi hash (bez #). Nieznany adres to „missing”, nie strona główna. */
export function resolve(hash: string, idx: Index): Route {
  const fixed = FIXED.get(hash);
  if (fixed) return { view: fixed, id: "" };
  if (hash === "amps") return { view: "items", id: "amps" };
  return resolveItem(hash, idx)
    ?? resolveType(hash, idx)
    ?? resolveEncounter(hash, idx)
    ?? { view: "missing", id: hash };
}
