/*
 * All map conditions are on one map. Each spot knows the rounds it can appear in and its chance in each; the map shows the
 * chance in a normal round (or the best one for spots that exist only under a condition).
 */
import type { GroupPoint, SpawnerData } from "./types";

/** A round without a map condition. */
export const NORMAL = "Standard";

/**
 * Not rounds a player can be in: the tutorial, editor-only layers, a gate condition and a loot-activity layer (they keep
 * no or a handful of spawners); spots that exist only there are left out.
 */
const HIDDEN_ROUND = /^(FTUE|LockedGate_Condition|LaunchTowerLoot)$|EditorOnly|^Online\./;

export const isPlayerRound = (round: string): boolean => !HIDDEN_ROUND.test(round);

/** Can a player ever find this point? */
export const isReal = ([, , , round]: GroupPoint): boolean => !round || isPlayerRound(round);

function chanceIn({ layer, activities }: SpawnerData, round: string): number {
  if (layer && layer !== round) return 0;
  const missed = activities.filter(({ rounds }) => rounds.includes(round)).reduce((chance, { p }) => chance * (1 - p), 1);
  return 1 - missed;
}

/** `playerRounds`: the map's rounds a player can be in. */
export function roundsOf(spawner: SpawnerData, playerRounds: string[]): { byRound: Map<string, number> | null; when: string[] } {
  const { layer, activities } = spawner;
  if (!activities.length) {
    // placed by a script or a quest: there whenever its layer is
    if (!layer) return { byRound: null, when: playerRounds };
    return { byRound: null, when: isPlayerRound(layer) ? [layer] : [] };
  }
  const chances = playerRounds.map((round): [string, number] => [round, chanceIn(spawner, round)]);
  const byRound = new Map(chances.filter(([, chance]) => chance > 0));
  return { byRound, when: [...byRound.keys()] };
}

/** Does it need a map condition: never in a normal round, but not in every other one either. */
export const isEventOnly = (when: string[], playerRounds: string[]): boolean =>
  !when.includes(NORMAL) && when.length < playerRounds.length;
