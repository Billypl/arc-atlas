import { roleOf } from "../../game/machine-parts";
import type { Enemy } from "../../game/machine-types";

/** Numery słabych punktów i części krytycznych, które widać na modelu. */
export function weakParts(enemy: Enemy): Set<number> {
  const found = new Set<number>();
  enemy.parts.forEach((part, index) => {
    const role = roleOf(enemy, part);
    if ((role === "weak" || role === "crit") && !part.nogeo) found.add(index);
  });
  return found;
}
