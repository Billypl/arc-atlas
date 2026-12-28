// Przeciwnicy ARC: kolejność i znaczenie części (bez DOM, do testów).
import type { Enemy, EnemyPart } from "./machine-types";

export type PartRole = "weak" | "crit" | "body" | "armor" | "part" | "tough";

/** Gra zapisuje „nie do zniszczenia” jako 999999 HP. */
export const isUnbreakable = (hp: number): boolean => hp >= 999999;
export const unbreakable = ({ hp }: Enemy): boolean => isUnbreakable(hp ?? 0);

/** HP większe niż całego kadłuba (albo „Indestructible”), więc ta część nie pęknie pierwsza. */
export function outlasts(enemy: Enemy, part: EnemyPart): boolean {
  if (part.ind) return true;
  return part.hp !== undefined && enemy.hp !== undefined && part.hp > enemy.hp;
}

export function roleOf(enemy: Enemy, part: EnemyPart): PartRole {
  if (part.cls === "WeakPoint") return "weak";
  if (part.cls === "Critical") return "crit";
  if (part.k === "Frame") return "body";
  if (outlasts(enemy, part)) return "tough";
  return part.cls === "Armor" ? "armor" : "part";
}

const ORDER: PartRole[] = ["weak", "crit", "body", "part", "armor", "tough"];
/** Osie i kolizje, które w grze nie są osobną częścią. */
const TECHNICAL = new Set(["Rollbot", "DummyRoot", "HeadPivot", "NeckPivot", "FootCollision"]);

/** Numery części w kolejności tabeli: słabe punkty, rdzeń, kadłub, reszta; w grupie od największego HP. */
export function rows(enemy: Enemy): number[] {
  const { parts } = enemy;
  const rank = (index: number): number => ORDER.indexOf(roleOf(enemy, parts[index]));
  const listed = parts.map((_, index) => index).filter(index => parts[index].hp !== undefined && !TECHNICAL.has(parts[index].k));
  return listed.sort((a, b) => rank(a) - rank(b) || parts[b].hp! - parts[a].hp!);
}
