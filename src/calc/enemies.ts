// Przeciwnicy ARC: kolejność i znaczenie części (bez DOM, do testów).
import type { Enemy, EnemyPart } from "../data/types";

export type PartRole = "weak" | "crit" | "body" | "armor" | "part" | "tough";

/** tough: HP większe niż całego kadłuba (albo „Indestructible”), więc ta część nie pęknie pierwsza. */
export function roleOf(e: Enemy, p: EnemyPart): PartRole {
  if (p.cls === "WeakPoint") return "weak";
  if (p.cls === "Critical") return "crit";
  if (p.k === "Frame") return "body";
  if (outlasts(e, p)) return "tough";
  return p.cls === "Armor" ? "armor" : "part";
}
export const outlasts = (e: Enemy, p: EnemyPart): boolean => !!p.ind || (p.hp !== undefined && e.hp !== undefined && p.hp > e.hp);
/** Gra zapisuje „nie do zniszczenia” jako 999999 HP. */
export const unbreakable = (e: Enemy): boolean => (e.hp ?? 0) >= 999999;

const ORDER: PartRole[] = ["weak", "crit", "body", "part", "armor", "tough"];
/** Numery części w kolejności tabeli: słabe punkty, rdzeń, kadłub, reszta; osie i kolizje (bez HP albo bez nazwy w grze) odpadają. */
export function rows(e: Enemy): number[] {
  const hide = new Set(["Rollbot", "DummyRoot", "HeadPivot", "NeckPivot", "FootCollision"]);
  return e.parts.map((_, i) => i).filter(i => e.parts[i].hp !== undefined && !hide.has(e.parts[i].k))
    .sort((a, b) => ORDER.indexOf(roleOf(e, e.parts[a])) - ORDER.indexOf(roleOf(e, e.parts[b])) || (e.parts[b].hp! - e.parts[a].hp!));
}
