/*
 * The map's address:
 *   #<map>/@<x>,<y>,<zoom>/l=<level>&s=<spawner>&p=<group>.<point>&f=<rows on>&q=<search>&i=<item>
 * x, y: the centre of the view in game metres; l only off the first level; s or p: the open card; f only when the rows
 * differ from the defaults (their indices, base 36, "-" = none); q: search; i: the item whose containers are shown (its
 * first asset id without DA_Item_).
 * Old links (#<map>, #<map>/<round>) still work: segments without "@" or "=" are ignored.
 */
import type { LootMap, Selection } from "./types";

export interface View {
  x: number;
  y: number;
  zoom: number;
}

export interface Link {
  map: string;
  view: View | null;
  params: URLSearchParams;
}

function viewIn(segment: string): View | null {
  const values = segment.slice(1).split(",").map(Number);
  if (values.length !== 3 || !values.every(Number.isFinite)) return null;
  const [x, y, zoom] = values;
  return { x, y, zoom };
}

/** `hash` with or without "#". */
export function parseLink(hash: string): Link {
  const [map, ...segments] = hash.replace(/^#/, "").split("/");
  const link: Link = { map: decodeURIComponent(map), view: null, params: new URLSearchParams() };
  for (const segment of segments) {
    if (segment.startsWith("@")) link.view = viewIn(segment) ?? link.view;
    else if (segment.includes("=")) link.params = new URLSearchParams(segment);
  }
  return link;
}

export function formatLink({ map, view, params }: Link): string {
  const at = view ? `/@${Math.round(view.x)},${Math.round(view.y)},${Number(view.zoom.toFixed(2))}` : "";
  return `#${map}${at}${params.size ? `/${params}` : ""}`;
}

/* ---------- the open card ---------- */

/** Most spawner ids start like this; the link shortens it to "~". */
const LONG_ID = "ActorSpawner_UAID_";

export function addSelection(params: URLSearchParams, selected: Selection | null): void {
  if (selected?.type === "spawner") params.set("s", selected.id.replace(new RegExp(`^${LONG_ID}`), "~"));
  if (selected?.type === "point") params.set("p", `${selected.group}.${selected.i}`);
}

/** The card the link opens and the group it belongs to; null: none, or not on this map. */
export function selectionIn(params: URLSearchParams, map: LootMap): { selected: Selection; group: string } | null {
  const spotId = params.get("s")?.replace(/^~/, LONG_ID);
  if (spotId !== undefined) {
    const spot = map.spotById.get(spotId);
    if (!spot || !map.groupById.has(spot.group)) return null;
    return { selected: { type: "spawner", id: spot.id, pool: spot.activities[0]?.pool ?? null }, group: spot.group };
  }
  const point = params.get("p");
  if (point === null) return null;
  const dot = point.lastIndexOf(".");
  const group = map.groupById.get(point.slice(0, dot));
  const i = Number(point.slice(dot + 1));
  return group?.points[i] ? { selected: { type: "point", group: group.id, i }, group: group.id } : null;
}

/* ---------- the rows that are on ---------- */

/** `isOn` for every row, in order. */
export function rowsCode(isOn: boolean[]): string {
  const on = isOn.flatMap((value, i) => value ? [i.toString(36)] : []);
  return on.length ? on.join(".") : "-";
}

/** Indices of the rows that are on. */
export const rowsIn = (code: string): Set<number> =>
  new Set(code === "-" ? [] : code.split(".").map(value => parseInt(value, 36)));

/* ---------- the item ---------- */

const ITEM = "DA_Item_";

export const itemCode = (ids: string[]): string => ids[0].replace(new RegExp(`^${ITEM}`), "");
export const isItemCode = (code: string, ids: string[]): boolean => ids.includes(ITEM + code);
