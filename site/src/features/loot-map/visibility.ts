// Which sidebar rows are on and which families are unfolded. Kept in localStorage, for all maps together.
import { FAMILIES, FAMILY } from "../../game/loot-map/families";
import type { FamilyId, Group, Row } from "../../game/loot-map/types";
import { store } from "../../shared/settings/store";

// "2": the family defaults replaced the old "everything on" default
const HIDDEN = "off2";
const SEEN = "seen2";
const OPEN = "open";

const saved = (key: string): Set<string> => new Set(store.get<string[]>(key, []));

let hidden = new Set<string>();

export const isGroupOn = (id: string): boolean => !hidden.has(id);
export const isRowOn = ({ ids }: Row): boolean => ids.some(isGroupOn);
export const isOnByDefault = ({ family }: { family: FamilyId }): boolean => FAMILY[family].isOn;

function setHidden(groups: Group[], isOn: (group: Group) => boolean): void {
  for (const group of groups) {
    if (isOn(group)) hidden.delete(group.id);
    else hidden.add(group.id);
  }
}

/** Switches the groups on or off. */
export function setGroupsOn(groups: Group[], isOn: (group: Group) => boolean): void {
  setHidden(groups, isOn);
  store.set(HIDDEN, [...hidden]);
}

/** For a map that opens: groups seen for the first time get their family's default. */
export function loadVisibility(groups: Group[]): void {
  hidden = saved(HIDDEN);
  const seen = saved(SEEN);
  const fresh = groups.filter(({ id }) => !seen.has(id));
  setHidden(fresh.filter(group => !isOnByDefault(group)), isOnByDefault);
  // everything hidden (the "none" links) is not worth restoring: an empty map with no message
  if (groups.every(({ id }) => hidden.has(id))) setHidden(groups.filter(isOnByDefault), isOnByDefault);
  store.set(HIDDEN, [...hidden]);
  store.set(SEEN, [...seen, ...fresh.map(({ id }) => id)]);
}

/* ---------- families ---------- */

const onByDefault = FAMILIES.filter(({ isOn }) => isOn).map(({ id }) => id);
const open = new Set<FamilyId>(store.get(OPEN, onByDefault));

export const isFamilyOpen = (id: FamilyId): boolean => open.has(id);

export function setFamilyOpen(id: FamilyId, isOpen: boolean): void {
  if (isOpen) open.add(id);
  else open.delete(id);
  store.set(OPEN, [...open]);
}
