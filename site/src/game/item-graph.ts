// Graf przedmiotu: po lewej z czego powstaje, po prawej do czego trafia, pod spodem co daje jego rozłożenie.
import type { Index } from "./data-index";
import { breakdownOutputs, type SourcePath } from "./sources";
import type { Recipe, RecycleType } from "./types";

export type Side = "item" | "from" | "into" | "down";
export type EdgeKind = "craft" | RecycleType;

/** Identyfikator przedmiotu w środku grafu. */
export const ITEM = "C";
/** Ten sam przedmiot może stać po obu stronach, więc strona jest częścią identyfikatora. */
const PREFIX: Record<Exclude<Side, "item">, string> = { from: "L:", into: "R:", down: "D:" };

export interface GraphNode {
  id: string;
  name: string;
  side: Side;
}

export interface GraphEdge {
  from: string;
  to: string;
  kind: EdgeKind;
  qty: number;
}

export interface ItemGraph {
  nodes: Map<string, GraphNode>;
  edges: GraphEdge[];
  /** pokazane poziomy zastosowań */
  depth: number;
  /** wszystkie poziomy zastosowań */
  fullDepth: number;
}

export interface GraphQuery {
  idx: Index;
  item: string;
  isShown: (name: string) => boolean;
  recipeOf: (name: string) => Recipe | null;
  /** poziomy zastosowań; 0: tyle, ile się czytelnie mieści */
  depth: number;
  hasIngredients: boolean;
  hasBreakdown: boolean;
  /** ścieżki recyklingu do pokazania */
  sources: SourcePath[];
}

type UsesQuery = Pick<GraphQuery, "idx" | "item" | "isShown">;

const MAX_DEPTH = 12;
/** Tyle przedmiotów naraz jest jeszcze czytelne, gdy poziomy dobierają się same. */
const AUTO_SIZE = 70;
/** Składniki składników składników i dość. */
const INGREDIENT_LEVELS = 3;

/** Przedmiot i wszystko, do czego trafia w najwyżej `depth` krokach. */
function usesWithin({ idx, item, isShown }: UsesQuery, depth: number): Set<string> {
  const seen = new Set([item]);
  let frontier = [item];
  for (let level = 1; level <= depth && frontier.length; level++) {
    const next: string[] = [];
    for (const { out } of frontier.flatMap(name => idx.byIn.get(name) || [])) {
      if (seen.has(out) || !isShown(out)) continue;
      seen.add(out);
      next.push(out);
    }
    frontier = next;
  }
  return seen;
}

/** Po ilu krokach kończą się zastosowania przedmiotu. */
export function usesDepth(query: UsesQuery): number {
  let depth = 0;
  let size = 1;
  while (depth < MAX_DEPTH) {
    const next = usesWithin(query, depth + 1).size;
    if (next === size) break;
    size = next;
    depth++;
  }
  return depth;
}

/** Najwięcej poziomów, przy których graf jest jeszcze czytelny; przynajmniej jeden. */
function autoDepth(query: UsesQuery, fullDepth: number): number {
  let depth = 1;
  while (depth < fullDepth && usesWithin(query, depth + 1).size <= AUTO_SIZE) depth++;
  return depth;
}

class Builder {
  readonly nodes = new Map<string, GraphNode>();
  readonly edges = new Map<string, GraphEdge>();

  constructor(private readonly item: string) {
    this.nodes.set(ITEM, { id: ITEM, name: item, side: "item" });
  }

  /** Dodaje przedmiot po danej stronie (raz) i zwraca jego identyfikator. */
  add(name: string, side: Exclude<Side, "item">): string {
    if (name === this.item && side !== "down") return ITEM;
    const id = PREFIX[side] + name;
    if (!this.nodes.has(id)) this.nodes.set(id, { id, name, side });
    return id;
  }

  link(from: string, to: string, kind: EdgeKind, qty: number): void {
    const key = `${from}>${to}>${kind}`;
    if (!this.edges.has(key)) this.edges.set(key, { from, to, kind, qty });
  }
}

function addUses(graph: Builder, { idx, item }: UsesQuery, shown: Set<string>): void {
  for (const name of shown) {
    const from = graph.add(name, "into");
    for (const { in: ingredients, out, qty } of idx.byIn.get(name) || []) {
      if (!shown.has(out) || out === item) continue;
      const [, used] = ingredients.find(([ingredient]) => ingredient === name)!;
      graph.link(from, graph.add(out, "into"), "craft", used / qty);
    }
  }
}

/** path: przedmioty, przez które tu przyszliśmy (przepisy potrafią zataczać koło). */
function addIngredients(graph: Builder, query: GraphQuery, item: string, path: Set<string>): void {
  const recipe = query.recipeOf(item);
  if (!recipe) return;
  for (const [name, qty] of recipe.in) {
    if (path.has(name) || !query.isShown(name)) continue;
    graph.link(graph.add(name, "from"), graph.add(item, "from"), "craft", qty / recipe.qty);
    if (path.size < INGREDIENT_LEVELS) addIngredients(graph, query, name, new Set([...path, name]));
  }
}

function addSources(graph: Builder, sources: SourcePath[]): void {
  for (const { from, to, type, qty } of sources.flatMap(({ steps }) => steps)) {
    graph.link(graph.add(from, "from"), graph.add(to, "from"), type, qty);
  }
}

function addBreakdown(graph: Builder, { idx, item, isShown }: UsesQuery): void {
  for (const output of breakdownOutputs(idx, item, { recycling: true, salvaging: true }, isShown)) {
    const id = graph.add(output.item, "down");
    for (const kind of ["recycling", "salvaging"] as const) {
      const qty = output[kind];
      if (qty) graph.link(ITEM, id, kind, qty);
    }
  }
}

export function itemGraph(query: GraphQuery): ItemGraph {
  const { item, hasIngredients, hasBreakdown, sources } = query;
  const graph = new Builder(item);
  const fullDepth = usesDepth(query);
  const depth = Math.min(query.depth || autoDepth(query, fullDepth), fullDepth);
  addUses(graph, query, usesWithin(query, depth));
  if (hasIngredients) addIngredients(graph, query, item, new Set([item]));
  addSources(graph, sources);
  if (hasBreakdown) addBreakdown(graph, query);
  return { nodes: graph.nodes, edges: [...graph.edges.values()], depth, fullDepth };
}
