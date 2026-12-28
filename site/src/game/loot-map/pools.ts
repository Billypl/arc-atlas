// The spawners that are rolled together with the selected one.
import type { LootMap, Selection } from "./types";

export interface Highlight {
  /** spawners of the same pool */
  members: Set<string>;
  /** spawners in the other branches of the same k-of-n node */
  rivals: Set<string>;
}

/** null: nothing to highlight, no spawner is selected. */
export function highlightOf(map: LootMap, selected: Selection | null): Highlight | null {
  if (selected?.type !== "spawner") return null;
  const { id, pool } = selected;
  const members = new Set((pool && map.poolById.get(pool)?.spawners) || [id]);
  const activity = map.spotById.get(id)?.activities.find(one => one.pool === pool);
  const node = activity?.choices.at(-1)?.node;
  if (!node) return { members, rivals: new Set() };
  const isRival = map.spawners.filter(({ activities }) => activities.some(({ choices }) => choices.some(choice => choice.node === node)));
  return { members, rivals: new Set(isRival.map(spawner => spawner.id).filter(other => !members.has(other))) };
}
