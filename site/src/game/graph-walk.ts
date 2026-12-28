// Chodzenie po grafie: sąsiedzi w obie strony i łańcuch, który z nich wynika.
import { push } from "./collections";

export type Neighbours = Map<string, string[]>;

export interface Links {
  /** z czego się bierze */
  before: Neighbours;
  /** do czego trafia */
  after: Neighbours;
}

export function linksOf(ids: Iterable<string>, edges: { from: string; to: string }[]): Links {
  const before: Neighbours = new Map();
  const after: Neighbours = new Map();
  for (const id of ids) {
    before.set(id, []);
    after.set(id, []);
  }
  for (const { from, to } of edges) {
    push(after, from, to);
    push(before, to, from);
  }
  return { before, after };
}

/** Punkt i wszystko, do czego można z niego dojść. */
export function reach(start: string, next: Neighbours): Set<string> {
  const seen = new Set([start]);
  const waiting = [start];
  while (waiting.length) {
    for (const id of next.get(waiting.pop()!) || []) {
      if (seen.has(id)) continue;
      seen.add(id);
      waiting.push(id);
    }
  }
  return seen;
}
