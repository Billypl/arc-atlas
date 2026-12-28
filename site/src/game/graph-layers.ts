/*
 * Kolumny grafu przedmiotu: który przedmiot w której stoi i w jakiej kolejności.
 * Krawędź, która przeskakuje kolumny, dostaje w każdej po drodze niewidoczny punkt pośredni. Punkty układają się
 * razem z przedmiotami, więc krawędź biegnie między nimi własnym torem, a nie przez nie.
 */
import { groupBy } from "./collections";
import { linksOf, type Links, type Neighbours } from "./graph-walk";
import { ITEM, type GraphEdge, type GraphNode, type ItemGraph, type Side } from "./item-graph";

export interface Box extends GraphNode {
  /** kolumna: 0 to przedmiot, ujemne po lewej, dodatnie po prawej */
  level: number;
  /** punkt pośredni krawędzi zamiast przedmiotu */
  isWaypoint: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RoutedEdge extends GraphEdge {
  /** numer krawędzi w grafie */
  index: number;
  /** punkty pośrednie po kolei */
  via: string[];
}

export interface Layers {
  /** przedmioty (także te pod spodem) i punkty pośrednie */
  boxes: Map<string, Box>;
  edges: RoutedEdge[];
  /** kolumny od lewej, każda od góry do dołu; bez rzędu pod przedmiotem */
  columns: Map<number, Box[]>;
  /** rząd pod przedmiotem */
  down: Box[];
  /** co z czym się łączy, bez punktów pośrednich */
  links: Links;
}

/** Przejścia porządkujące kolumny, na przemian w prawo i w lewo. */
const SWEEPS = 8;

/** Odległość przedmiotów jednej strony od środka: najdłuższa droga, więc krawędzie idą zawsze w jedną stronę. */
function distances(nodes: Map<string, GraphNode>, side: Side, toItem: Neighbours): Map<string, number> {
  const known = new Map<string, number>();
  const isOnWay = (id: string): boolean => id === ITEM || nodes.get(id)!.side === side;
  const distance = (id: string, path: Set<string>): number => {
    if (id === ITEM) return 0;
    if (known.has(id)) return known.get(id)!;
    path.add(id);
    let longest = 1;
    for (const next of toItem.get(id)!) {
      if (!path.has(next) && isOnWay(next)) longest = Math.max(longest, distance(next, path) + 1);
    }
    path.delete(id);
    known.set(id, longest);
    return longest;
  };
  for (const node of nodes.values()) {
    if (node.side === side) distance(node.id, new Set());
  }
  return known;
}

function boxesOf({ nodes }: ItemGraph, { before, after }: Links): Map<string, Box> {
  const right = distances(nodes, "into", before);
  const left = distances(nodes, "from", after);
  const levelOf = ({ id, side }: GraphNode): number => {
    if (side === "into") return right.get(id)!;
    return side === "from" ? -left.get(id)! : 0;
  };
  const place = { isWaypoint: false, x: 0, y: 0, w: 0, h: 0 };
  return new Map([...nodes.values()].map(node => [node.id, { ...node, ...place, level: levelOf(node) }]));
}

/** Dodaje punkty pośrednie i zwraca krawędzie, które przez nie biegną. */
function route(boxes: Map<string, Box>, edges: GraphEdge[]): RoutedEdge[] {
  return edges.map((edge, index) => {
    const from = boxes.get(edge.from)!;
    const to = boxes.get(edge.to)!;
    const via: string[] = [];
    if (to.side === "down") return { ...edge, index, via };
    for (let level = from.level + 1; level < to.level; level++) {
      const id = `V:${edge.from}>${edge.to}>${edge.kind}@${level}`;
      boxes.set(id, { ...from, id, level, isWaypoint: true });
      via.push(id);
    }
    return { ...edge, index, via };
  });
}

/** Odcinki krawędzi między sąsiednimi kolumnami. */
function segments(edges: RoutedEdge[]): { from: string; to: string }[] {
  return edges.flatMap(({ from, via, to }) => {
    const stops = [from, ...via, to];
    return stops.slice(1).map((stop, i) => ({ from: stops[i], to: stop }));
  });
}

/** Układa kolumny tak, żeby połączone rzeczy stały na podobnej wysokości. */
class Sorter {
  private readonly order = new Map<string, number>();

  constructor(private readonly columns: Map<number, Box[]>, private readonly around: Map<string, Box[]>) {
    for (const column of columns.values()) {
      column.sort((a, b) => a.name.localeCompare(b.name) || Number(a.isWaypoint) - Number(b.isWaypoint));
      this.number(column);
    }
  }

  private number(column: Box[]): void {
    column.forEach(({ id }, index) => this.order.set(id, index));
  }

  /** Miejsce w kolumnie licząc od jej środka. */
  private position({ id, level }: Box): number {
    return this.order.get(id)! - (this.columns.get(level)!.length - 1) / 2;
  }

  /** Średnie miejsce sąsiadów z innych kolumn. */
  private target(box: Box): number {
    const others = this.around.get(box.id)!.filter(({ level }) => level !== box.level);
    if (!others.length) return this.position(box);
    return others.reduce((sum, other) => sum + this.position(other), 0) / others.length;
  }

  sweep(levels: number[]): void {
    for (const level of levels) {
      const column = this.columns.get(level)!;
      const targets = new Map(column.map(box => [box, this.target(box)]));
      column.sort((a, b) => targets.get(a)! - targets.get(b)!);
      this.number(column);
    }
  }
}

function sortColumns(columns: Map<number, Box[]>, boxes: Map<string, Box>, edges: RoutedEdge[]): void {
  const { before, after } = linksOf(boxes.keys(), segments(edges));
  const boxesAt = (ids: string[]): Box[] => ids.map(id => boxes.get(id)!);
  const around = new Map([...boxes.keys()].map(id => [id, boxesAt([...before.get(id)!, ...after.get(id)!])]));
  const sorter = new Sorter(columns, around);
  const levels = [...columns.keys()];
  const right = levels.filter(level => level > 0);
  const left = levels.filter(level => level < 0).reverse();
  for (let i = 0; i < SWEEPS; i++) {
    const isBack = i % 2 === 1;
    sorter.sweep(isBack ? [...right].reverse() : right);
    sorter.sweep(isBack ? [...left].reverse() : left);
  }
}

export function layersOf(graph: ItemGraph): Layers {
  const links = linksOf(graph.nodes.keys(), graph.edges);
  const boxes = boxesOf(graph, links);
  const down = [...boxes.values()].filter(({ side }) => side === "down");
  const edges = route(boxes, graph.edges);
  const inColumns = [...boxes.values()].filter(({ side }) => side !== "down");
  const columns = new Map([...groupBy(inColumns, ({ level }) => level)].sort(([a], [b]) => a - b));
  sortColumns(columns, boxes, edges.filter(({ to }) => boxes.get(to)!.side !== "down"));
  return { boxes, edges, columns, down, links };
}
