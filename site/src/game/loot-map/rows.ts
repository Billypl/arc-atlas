/*
 * Sidebar rows. Groups with one name that never appear in the same round are versions of one item swapped by round events
 * (Raider Cache → winter, self-destruct, First Wave): one row, one toggle. Groups that exist side by side in a round stay
 * apart (Ammo Box and Ammo Box high tier hold different loot).
 */
import { isAlias, isEventVariant, itemName, label } from "./names";
import type { Group, Row, Spawner } from "./types";

/** Groups that make one row, in the order of the data. */
export interface RowGroups {
  name: string;
  groups: Group[];
}

/** In every round: it can't be swapped with anything. */
const EVERY = "*every*";

type Rounds = Map<string, Set<string>>;

/** group → the rounds it appears in */
function roundsByGroup(groups: Group[], spawners: Spawner[]): Rounds {
  const found: Rounds = new Map();
  const add = (id: string, rounds: string[]): void => {
    found.set(id, new Set([...found.get(id) ?? [], ...rounds]));
  };
  for (const { group, layer, activities } of spawners) {
    if (layer) add(group, [layer]);
    else add(group, activities.length ? activities.flatMap(({ rounds }) => rounds) : [EVERY]);
  }
  for (const { id, kind, points } of groups) {
    if (kind !== "spawn") add(id, points.map(([, , , round]) => round || EVERY));
  }
  return found;
}

function isDisjoint(a: Group, b: Group, rounds: Rounds): boolean {
  const ofA = rounds.get(a.id) ?? new Set<string>();
  const ofB = rounds.get(b.id) ?? new Set<string>();
  if (ofA.has(EVERY) || ofB.has(EVERY)) return false;
  return ![...ofA].some(round => ofB.has(round));
}

/** Mesh variants of one object (BP_HarvesterLocker, _01_B, _02_A …) are the same thing to a player. */
const model = ({ id }: Group): string => id.replace(/(_\d+|_[A-Z])+$/, "");
const isSameModel = (groups: Group[]): boolean => groups.every(group => model(group) === model(groups[0]));

/** Event versions join the item and a base (no suffix) joins its event versions; anything else keeps its own row. */
const isMergeable = ({ name, variant }: Group): boolean => !variant || isEventVariant(variant) || isAlias(name);

function rowFor(group: Group, rows: RowGroups[], rounds: Rounds): RowGroups | undefined {
  // parts of one object (lids, drawers, doors) are always one row
  if (group.kind === "socket") return rows[0];
  const sameModel = rows.find(({ groups }) => isSameModel([group, ...groups]));
  if (sameModel || !isMergeable(group)) return sameModel;
  return rows.find(({ groups }) => groups.every(other => isMergeable(other) && isDisjoint(other, group, rounds)));
}

function keyOf({ kind, category, family, name }: Group): string {
  return kind === "socket" ? `socket|${label(category)}|${itemName(name)}` : `${kind}|${family}|${itemName(name)}`;
}

export function rowGroups(groups: Group[], spawners: Spawner[]): RowGroups[] {
  const rounds = roundsByGroup(groups, spawners);
  const rows: RowGroups[] = [];
  const byKey = new Map<string, RowGroups[]>();
  for (const group of groups) {
    const key = keyOf(group);
    const candidates = byKey.get(key) ?? [];
    const found = rowFor(group, candidates, rounds);
    if (found) {
      found.groups.push(group);
      continue;
    }
    const row = { name: itemName(group.name), groups: [group] };
    rows.push(row);
    byKey.set(key, [...candidates, row]);
  }
  return rows;
}

/** Do the groups stand side by side (counts add up), or replace each other in different rounds (counts don't)? */
export const areSideBySide = (groups: Group[]): boolean =>
  groups[0].kind === "socket" || groups[0].kind === "spawn" || isSameModel(groups);

/** A merged row is named after the item and lists its versions; a lone group keeps its suffix (e.g. "high tier"). */
export function rowNames({ name, groups }: RowGroups): Pick<Row, "name" | "variant" | "versions"> {
  const [first] = groups;
  if (groups.length === 1) return { name: first.name, variant: first.variant, versions: null };
  const base = groups.find(group => label(group.name) === name)?.name ?? { en: name };
  return { name: base, variant: null, versions: first.kind === "socket" ? null : groups };
}
