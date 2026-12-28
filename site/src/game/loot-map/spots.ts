/*
 * Event versions of one item stand on the same place (the Raider Cache, its winter and self-destruct versions): the map
 * draws one marker per item and place, which carries the other versions along.
 */
import { groupBy } from "../collections";
import { NORMAL } from "./rounds";
import type { Spawner, Spot } from "./types";

/** The version of a normal round goes first; scripted ones have no chance to compare, so they go in the middle. */
function rank({ byRound }: Spawner): number {
  return byRound ? byRound.get(NORMAL) ?? 0 : 0.5;
}

/** The chance that at least one version appears in the round. */
function jointChance(versions: Spawner[], round: string): number {
  return 1 - versions.reduce((missed, { byRound }) => missed * (1 - (byRound?.get(round) ?? 0)), 1);
}

function spotOf(versions: Spawner[], playerRounds: string[]): Spot {
  const [main, ...alts] = versions.toSorted((a, b) => rank(b) - rank(a));
  const rounds = new Set(versions.flatMap(({ when }) => when));
  const whenAll = playerRounds.filter(round => rounds.has(round));
  if (!versions.some(({ byRound }) => byRound)) return { ...main, alts, whenAll, byRoundAll: null, p: null };
  const byRoundAll = new Map(whenAll.map(round => [round, jointChance(versions, round)]));
  const p = byRoundAll.get(NORMAL) ?? Math.max(...byRoundAll.values());
  return { ...main, alts, whenAll, byRoundAll, p };
}

/** `itemOf`: which sidebar row a group belongs to. */
export function spotsOf(spawners: Spawner[], itemOf: (groupId: string) => string, playerRounds: string[]): Spot[] {
  // the versions share the place of the spawner, not the points it picks from
  const place = ({ pos }: Spawner): string => pos.map(value => Math.round(value / 100)).join(",");
  const real = spawners.filter(({ when }) => when.length);
  const stacks = groupBy(real, spawner => `${itemOf(spawner.group)}|${place(spawner)}`);
  return [...stacks.values()].map(versions => spotOf(versions, playerRounds));
}
