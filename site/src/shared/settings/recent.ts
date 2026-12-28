// Ostatnio oglądane przedmioty (arc-recent): najnowszy pierwszy, bez powtórzeń, najwyżej RECENT_MAX.
import { store } from "./store";

export const RECENT_MAX = 12;

/** Nowa lista z n na początku (wcześniejsze wystąpienie n znika). */
export function pushRecent(list: readonly string[], n: string, max = RECENT_MAX): string[] {
  return [n, ...list.filter(x => x !== n)].slice(0, max);
}

export const RECENT: string[] = store.get<string[]>("arc-recent", []).filter(x => typeof x === "string").slice(0, RECENT_MAX);

export function noteRecent(n: string): void {
  const next = pushRecent(RECENT, n);
  RECENT.splice(0, RECENT.length, ...next);
  store.set("arc-recent", RECENT);
}
