// From the map's data file to what the page draws: names, colours, chances per round, sidebar rows and spots.
import { groupBy } from "../collections";
import { categoryColor, itemColor } from "./colors";
import { familyOf } from "./families";
import { itemName, label, readableName, variantsOf } from "./names";
import { isEventOnly, isPlayerRound, isReal, roundsOf } from "./rounds";
import { areSideBySide, rowGroups, rowNames, type RowGroups } from "./rows";
import { wordsOf } from "./search";
import { spotsOf } from "./spots";
import type {
  Group, GroupData, LootItem, LootItemData, LootMap, MapData, Position, Row, RowStats, Spawner, SpawnerData, Spot,
} from "./types";

/** Parts of one environment object share a name on purpose (a counter with five lids), so they get no suffix. */
function variantById(groups: GroupData[]): Map<string, string | null> {
  const byName = groupBy(groups.filter(({ kind }) => kind !== "socket"), ({ name }) => label(name));
  const variants = [...byName.values()].flatMap(same => {
    const ids = same.map(({ id }) => id);
    return variantsOf(ids).map((variant, i): [string, string | null] => [ids[i], variant]);
  });
  return new Map(variants);
}

function prepareGroups(data: GroupData[]): Group[] {
  const named = data.map(group => ({ ...group, name: readableName(group) }));
  const variants = variantById(named);
  const sockets = named.filter(({ kind }) => kind === "socket");
  const categories = [...new Set(sockets.map(({ category }) => label(category)))].sort();
  return named.map(group => {
    const { id, kind, name, category } = group;
    const variant = variants.get(id) ?? null;
    const color = kind === "socket" ? categoryColor(label(category), categories) : itemColor(itemName(name));
    const words = wordsOf(name.pl, name.en, variant, category?.pl, category?.en);
    return { ...group, variant, family: familyOf(group), color, words };
  });
}

function prepareSpawner(data: SpawnerData, playerRounds: string[]): Spawner {
  const types = data.types.toSorted((a, b) => b.w - a.w);
  const points = data.points.length ? data.points : [data.pos];
  const center = [0, 1, 2].map(axis => points.reduce((sum, point) => sum + point[axis], 0) / points.length) as Position;
  return { ...data, types, group: types[0].group, center, ...roundsOf(data, playerRounds) };
}

/* ---------- rows ---------- */

const NOTHING: RowStats = { count: 0, expected: 0, scripted: 0 };

const addStats = (a: RowStats, b: RowStats): RowStats =>
  ({ count: a.count + b.count, expected: a.expected + b.expected, scripted: a.scripted + b.scripted });

const spotStats = ({ p }: Spot): RowStats => ({ count: 1, expected: p ?? 0, scripted: p === null ? 1 : 0 });

function groupStats({ id, kind, points }: Group, spots: Map<string, Spot[]>): RowStats {
  if (kind !== "spawn") return { ...NOTHING, count: points.filter(isReal).length };
  return (spots.get(id) ?? []).map(spotStats).reduce(addStats, NOTHING);
}

function rowStats(groups: Group[], spots: Map<string, Spot[]>): RowStats {
  const stats = groups.map(group => groupStats(group, spots));
  if (areSideBySide(groups)) return stats.reduce(addStats, NOTHING);
  return stats.reduce((most, one) => one.count > most.count ? one : most, NOTHING);
}

function rowConditions(groups: Group[], spots: Map<string, Spot[]>, playerRounds: string[]): string[] | null {
  const ofSpots = groups.flatMap(({ id }) => spots.get(id) ?? []).map(({ whenAll }) => whenAll);
  const points = groups.filter(({ kind }) => kind !== "spawn").flatMap(group => group.points).filter(isReal);
  const ofPoints = points.map(([, , , round]) => round ? [round] : playerRounds);
  const all = [...ofSpots, ...ofPoints];
  if (!all.length || !all.every(when => isEventOnly(when, playerRounds))) return null;
  return [...new Set(all.flat())];
}

/* ---------- the map ---------- */

export function prepareMap(data: MapData): LootMap {
  const rounds = data.rounds.filter(isPlayerRound);
  const groups = prepareGroups(data.groups);
  const spawners = data.spawners.map(spawner => prepareSpawner(spawner, rounds));
  const merged = rowGroups(groups, spawners);
  const rowId = new Map(merged.flatMap(row => row.groups.map(({ id }): [string, string] => [id, row.groups[0].id])));
  const spots = spotsOf(spawners, id => rowId.get(id) ?? id, rounds);
  const spotsByGroup = groupBy(spots, ({ group }) => group);
  const toRow = (row: RowGroups): Row => {
    const [{ id, family, kind, category, color }] = row.groups;
    return {
      id,
      family,
      kind,
      category,
      color,
      ...rowNames(row),
      groups: row.groups,
      ids: row.groups.map(group => group.id),
      stats: rowStats(row.groups, spotsByGroup),
      conditions: rowConditions(row.groups, spotsByGroup, rounds),
    };
  };
  return {
    id: data.map,
    name: data.name,
    widget: data.widget,
    layers: data.layers,
    groups,
    groupById: new Map(groups.map(group => [group.id, group])),
    poolById: new Map(data.pools.map(pool => [pool.id, pool])),
    spawners,
    spots,
    spotById: new Map(spots.map(spot => [spot.id, spot])),
    rows: merged.map(toRow),
    rounds,
  };
}

export const prepareItems = (items: LootItemData[]): LootItem[] =>
  items.map(item => ({ ...item, words: wordsOf(item.name.en, item.name.pl) }));
