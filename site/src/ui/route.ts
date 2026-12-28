/* ---------- adres → widok (bez DOM, żeby dało się to sprawdzić w testach) ---------- */
import type { Index } from "../game/data-index";
import { slug } from "../game/names";
import type { View } from "../shared/view";

export interface Route { view: View; /** przedmiot, amplifikacja, id maszyny albo miejsca, kategoria katalogu */ id: string }
/** Katalog: wszystko, amplifikacje albo jeden rodzaj przedmiotów. */
export const typeName = (idx: Index, n: string): string => idx.ITEMS[n]?.type || "Other";
/** Rodzaje przedmiotów z wiki, od najliczniejszego; „Other” (bez rodzaju) na końcu. */
export function itemTypes(idx: Index): [type: string, names: string[]][] {
  const by = new Map<string, string[]>();
  for (const n of idx.NAMES) { const k = typeName(idx, n), l = by.get(k); if (l) l.push(n); else by.set(k, [n]); }
  return [...by].sort((a, b) => Number(a[0] === "Other") - Number(b[0] === "Other") || b[1].length - a[1].length || a[0].localeCompare(b[0]));
}
export const typeHash = (type: string): string => `items-${slug(type)}`;

const FIXED: Record<string, View> = { "": "home", list: "list", map: "map", arcs: "machines", places: "places", items: "items" };
/** Dokąd prowadzi hash (bez #). Nieznany adres to „missing”, nie strona główna. */
export function resolve(s: string, idx: Index): Route {
  if (Object.hasOwn(FIXED, s)) return { view: FIXED[s], id: "" };
  if (s === "amps") return { view: "items", id: "amps" };
  if (idx.AMPSLUG.has(s)) return { view: "amp", id: idx.AMPSLUG.get(s)! };
  if (idx.SLUG.has(s)) return { view: "item", id: idx.SLUG.get(s)! };
  const type = s.startsWith("items-") && itemTypes(idx).find(([k]) => typeHash(k) === s);
  if (type) return { view: "items", id: type[0] };
  const arc = s.startsWith("arc-") && idx.D.arcs?.find(a => a.id === s.slice(4));
  if (arc) return { view: "arcs", id: arc.id };
  const place = s.startsWith("place-") && idx.D.places?.find(p => p.id === s.slice(6));
  if (place) return { view: "arcs", id: "place:" + place.id };
  return { view: "missing", id: s };
}
export type Section = "items" | "places" | "machines" | "map" | "list" | "";
/** Dział zaznaczony w nagłówku. */
export function sectionOf(r: Route): Section {
  if (r.view === "item" || r.view === "amp" || r.view === "items") return "items";
  if (r.view === "arcs") return r.id.startsWith("place:") ? "places" : "machines";
  return r.view === "home" || r.view === "missing" ? "" : r.view;
}
