// Maszyny w miejscu: składy fal i te, które stoją na stałe.
import type { PlaceModel } from "./place-types";

/** Skład fali: [id maszyny, od, do sztuk]. */
export type Group = [id: string, min: number, max: number][];

/** Przy wielu składach sama lista maszyn z zakresem sztuk; kto może nie przyjść, ma 0. */
export function mix(groups: Group[]): Group {
  const ids = [...new Set(groups.flat().map(([id]) => id))];
  return ids.map(id => {
    const counts = groups.map(group => group.find(([machine]) => machine === id));
    return [id, Math.min(...counts.map(count => count?.[1] ?? 0)), Math.max(...counts.map(count => count?.[2] ?? 0))];
  });
}

/** Maszyny stojące na stałe: [id, od, do, ile grup, z ilu miejsc]. */
export type Standing = [id: string, min: number, max: number, groups: number, spots: number];

/** Maszyny w trasie, a z `room` w jednym pokoju. Grupy mieszane dokładają się do każdej maszyny z osobna. */
export function foes(model: PlaceModel, route: string, room?: string): Standing[] {
  const found = new Map<string, Standing>();
  for (const spawn of model.spawns || []) {
    const [groups, spots] = spawn.n[route] || [0, 0];
    if (!groups || (room && spawn.room !== room)) continue;
    for (const [id, min, max] of spawn.mix) {
      const sum = found.get(id) ?? [id, 0, 0, 0, 0];
      const isOwn = id === spawn.k;
      found.set(id, [
        id,
        sum[1] + min * groups,
        sum[2] + max * groups,
        sum[3] + (isOwn ? groups : 0),
        sum[4] + (isOwn ? spots : 0),
      ]);
    }
  }
  return [...found.values()];
}
