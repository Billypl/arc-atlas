// Krawędzie grafu przedmiotu w SVG.
import { groupBy } from "../../../game/collections";
import type { Box, RoutedEdge } from "../../../game/graph-layers";
import type { GraphLayout } from "../../../game/graph-layout";
import { esc } from "../../../shared/dom";
import { fmt } from "../../../shared/format";
import { t } from "../texts";

const KINDS = ["craft", "recycling", "salvaging"] as const;

/** Odstępy między krawędziami przy jednym przedmiocie; z zapasem od jego rogów. */
const PORT_GAP = 6;
const DOWN_PORT_GAP = 14;

export function arrowHeads(): string {
  const heads = KINDS.map(kind =>
    `<marker id="mk-${kind}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">`
    + `<path class="mk-${kind}" d="M0 1L9 5L0 9z"></path></marker>`);
  return `<defs>${heads.join("")}</defs>`;
}

const middle = ({ y, h }: Box): number => y + h / 2;

/** Przesunięcie i-tej z `count` krawędzi od środka, gdy razem zajmują `span`. */
const offset = (index: number, count: number, span: number): number =>
  count > 1 ? span * (index / (count - 1) - .5) : 0;

export const isDown = ({ boxes }: GraphLayout, edge: RoutedEdge): boolean => boxes.get(edge.to)!.side === "down";

/* ---------- krawędzie do kolumn ---------- */

/**
 * Krawędzie jednego przedmiotu rozkładają się po jego wysokości, w kolejności tego, dokąd idą: nie wychodzą z jednego
 * punktu, a ich groty się nie nakładają. Zwraca wysokość każdej krawędzi.
 */
function ports(edges: RoutedEdge[], boxOf: (edge: RoutedEdge) => Box, nextOf: (edge: RoutedEdge) => Box): Map<RoutedEdge, number> {
  const heights = new Map<RoutedEdge, number>();
  for (const [box, own] of groupBy(edges, boxOf)) {
    const span = Math.min(box.h - 10, (own.length - 1) * PORT_GAP);
    own.sort((a, b) => middle(nextOf(a)) - middle(nextOf(b)));
    own.forEach((edge, index) => heights.set(edge, middle(box) + offset(index, own.length, span)));
  }
  return heights;
}

function curve(x1: number, y1: number, x2: number, y2: number): string {
  const bend = Math.max(30, (x2 - x1) / 2);
  return `C${x1 + bend} ${y1} ${x2 - bend} ${y2} ${x2} ${y2}`;
}

/** Krawędź przez jej punkty pośrednie i liczba sztuk na ostatnim odcinku. */
function sideEdge({ boxes }: GraphLayout, edge: RoutedEdge, y1: number, y2: number): { path: string; label: string } {
  const from = boxes.get(edge.from)!;
  let x = from.x + from.w;
  let y = y1;
  let line = `M${x} ${y}`;
  for (const stop of edge.via.map(id => boxes.get(id)!)) {
    line += `${curve(x, y, stop.x, stop.y)}L${stop.x + stop.w} ${stop.y}`;
    x = stop.x + stop.w;
    y = stop.y;
  }
  const end = boxes.get(edge.to)!.x - 2;
  line += curve(x, y, end, y2);
  const { index, kind, qty } = edge;
  return {
    path: `<path class="e ${kind}" data-e="${index}" d="${line}" marker-end="url(#mk-${kind})"></path>`,
    label: `<text class="elab" data-e="${index}" x="${(x + end) / 2}" y="${(y + y2) / 2 + 4}" text-anchor="middle">${fmt(qty)}×</text>`,
  };
}

export function sideEdges(layout: GraphLayout): string {
  const { boxes } = layout;
  const edges = layout.edges.filter(edge => !isDown(layout, edge));
  const fromOf = ({ from }: RoutedEdge): Box => boxes.get(from)!;
  const toOf = ({ to }: RoutedEdge): Box => boxes.get(to)!;
  const starts = ports(edges, fromOf, ({ via, to }) => boxes.get(via[0] ?? to)!);
  const ends = ports(edges, toOf, ({ via, from }) => boxes.get(via.at(-1) ?? from)!);
  const drawn = edges.map(edge => sideEdge(layout, edge, starts.get(edge)!, ends.get(edge)!));
  return drawn.map(({ path }) => path).join("") + drawn.map(({ label }) => label).join("");
}

/* ---------- krawędzie w dół ---------- */

/**
 * Przerywane linie od dołu przedmiotu do każdego wyniku: recykling w bazie i rozbiórka w rajdzie obok siebie do jednego
 * pola. Etykieta stoi przy strzałce: BASE po lewej stronie swojej linii, RAID po prawej.
 */
export function downEdges(layout: GraphLayout): string {
  const { boxes, item } = layout;
  const boxOf = ({ to }: RoutedEdge): Box => boxes.get(to)!;
  const isBase = ({ kind }: RoutedEdge): boolean => kind === "recycling";
  const edges = layout.edges.filter(edge => isDown(layout, edge))
    .sort((a, b) => boxOf(a).x - boxOf(b).x || Number(isBase(b)) - Number(isBase(a)));
  const span = Math.min(item.w - 24, (edges.length - 1) * DOWN_PORT_GAP);
  return edges.map((edge, position) => {
    const box = boxOf(edge);
    const isPair = edges.some(other => other !== edge && other.to === edge.to);
    const side = isBase(edge) ? -1 : 1;
    const x1 = item.x + item.w / 2 + offset(position, edges.length, span);
    const y1 = item.y + item.h;
    const x2 = box.x + box.w / 2 + (isPair ? 7 * side : 0);
    const y2 = box.y - 2;
    const bend = (y2 - y1) / 2;
    const line = `M${x1} ${y1}C${x1} ${y1 + bend} ${x2} ${y2 - bend} ${x2} ${y2}`;
    const { index, kind, qty } = edge;
    const label = esc(t(isBase(edge) ? "tag.base" : "tag.raid").toUpperCase());
    return `<path class="e ${kind} down" data-e="${index}" d="${line}" marker-end="url(#mk-${kind})"></path>`
      + `<text class="dlab ${kind}" data-e="${index}" x="${x2 + 11 * side}" y="${box.y - 8}"`
      + ` text-anchor="${isBase(edge) ? "end" : "start"}">${label} ×${fmt(qty)}</text>`;
  }).join("");
}
