// Adres → widok (bez DOM, żeby dało się to sprawdzić w testach).
import type { Index } from "../game/data-index";
import { itemTypes } from "../game/item-types";
import { slug } from "../game/names";
import type { View } from "./view";

export interface Route {
  view: View;
  /** przedmiot, amplifikacja, id maszyny albo miejsca ("place:…"), kategoria katalogu albo nieznany adres */
  id: string;
}

const TYPE = "items-";
const MACHINE = "arc-";
const PLACE = "place-";
/** Tak strona maszyn poznaje, że ma pokazać miejsce. */
const PLACE_ID = "place:";

/** Hash katalogu z jednym rodzajem przedmiotów. */
export const typeHash = (type: string): string => TYPE + slug(type);

const FIXED: Record<string, View> = {
  "": "home",
  list: "list",
  map: "map",
  arcs: "machines",
  places: "places",
  items: "items",
};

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
  if (Object.hasOwn(FIXED, hash)) return { view: FIXED[hash], id: "" };
  if (hash === "amps") return { view: "items", id: "amps" };
  return resolveItem(hash, idx)
    ?? resolveType(hash, idx)
    ?? resolveEncounter(hash, idx)
    ?? { view: "missing", id: hash };
}

export type Section = "items" | "places" | "machines" | "map" | "list" | "";

/** Dział zaznaczony w nagłówku. */
export function sectionOf({ view, id }: Route): Section {
  switch (view) {
    case "item":
    case "amp":
    case "items":
      return "items";
    case "arcs":
      return id.startsWith(PLACE_ID) ? "places" : "machines";
    case "home":
    case "missing":
      return "";
    default:
      return view;
  }
}
