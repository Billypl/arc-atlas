// Maszyny ARC z enemies.json: ładują się dopiero przy pierwszej stronie maszyny albo miejsca.
import { unbreakable } from "../../game/machine-parts";
import type { Enemies, Enemy } from "../../game/machine-types";
import { fmt } from "../format";
import { getLang } from "../i18n";

export let enemies: Enemies | null = null;

export async function loadEnemies(): Promise<void> {
  enemies ??= (await import("../../../../data/enemies.json")).default as unknown as Enemies;
}

export const enemyName = ({ name }: Enemy): string => name[getLang()];

/** HP kadłuba. */
export function hpText(enemy: Enemy): string {
  if (enemy.hp === undefined) return "–";
  return unbreakable(enemy) ? "∞" : fmt(enemy.hp);
}

/** Alfabetycznie w wybranym języku. */
export const sortedEnemies = (): Enemy[] =>
  [...enemies!.enemies].sort((a, b) => enemyName(a).localeCompare(enemyName(b), getLang()));
