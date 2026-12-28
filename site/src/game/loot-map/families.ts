// Families: the marker shape says what kind of thing it is, the colour tells items inside a family apart.
import type { FamilyId, GroupData } from "./types";

export type Shape = "diamond" | "square" | "triangle" | "triangle-down" | "circle" | "plus" | "dot";

export interface Family {
  id: FamilyId;
  title: string;
  shape: Shape;
  /** visible on the first visit: the start view stays calm and the player switches on what they look for */
  isOn: boolean;
}

/** In the order of the sidebar. */
export const FAMILIES: Family[] = [
  { id: "cache", title: "Caches", shape: "diamond", isOn: true },
  { id: "container", title: "Raider containers", shape: "square", isOn: true },
  { id: "arc", title: "ARC machines", shape: "triangle", isOn: false },
  // a downed machine: the ARC triangle upside down
  { id: "husk", title: "ARC husks", shape: "triangle-down", isOn: false },
  { id: "buried", title: "Buried and snow piles", shape: "circle", isOn: false },
  { id: "station", title: "Stations and lockers", shape: "plus", isOn: false },
  { id: "socket", title: "Environment containers", shape: "dot", isOn: false },
];

export const FAMILY = Object.fromEntries(FAMILIES.map(family => [family.id, family])) as Record<FamilyId, Family>;

/** The first match wins; the order differs from the sidebar on purpose: lockers before ARC machines. */
const RULES: [family: FamilyId, pattern: RegExp][] = [
  ["cache", /Cache/],
  ["container", /SocketContainer_(Raider|Rsr)|WalkerPayload_Dynamic/],
  ["husk", /Husk/],
  ["buried", /Buried|Snowpile|StackingBox/],
  ["station", /Locker|Closet|Colony|Delivery|CardReader|InteractableCore/],
];

export function familyOf({ id, kind }: Pick<GroupData, "id" | "kind">): FamilyId {
  if (kind === "socket") return "socket";
  return RULES.find(([, pattern]) => pattern.test(id))?.[0] ?? "arc";
}
