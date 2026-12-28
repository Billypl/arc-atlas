// Co widać na starcie i po „dopasuj”.
import type { Box } from "../../../game/graph-layers";
import type { GraphLayout } from "../../../game/graph-layout";
import type { BBox } from "../../../shared/pan-zoom/pan-zoom";

/** Skala startowa, poniżej której napisy przestają być czytelne. */
export const LEGIBLE_K = 0.8;
const MAX_START_K = 1.25;

const minOf = (boxes: Box[], value: (box: Box) => number): number => Math.min(...boxes.map(value));
const maxOf = (boxes: Box[], value: (box: Box) => number): number => Math.max(...boxes.map(value));

const left = ({ x }: Box): number => x;
const right = ({ x, w }: Box): number => x + w;
const top = ({ y }: Box): number => y;
const bottom = ({ y, h }: Box): number => y + h;

/** Cały graf; pod rzędem z rozłożenia mieści się jeszcze jego podpis. */
export function wholeGraph({ boxes, items, down }: GraphLayout): BBox {
  const all = [...boxes.values()];
  return {
    x0: minOf(items, left),
    x1: maxOf(items, right),
    y0: minOf(all, top) - 30,
    y1: maxOf(all, bottom) + (down.length ? 30 : 0),
  };
}

/** Przedmiot i jego pierwszy krąg: bezpośrednie składniki i zastosowania. */
function firstRing({ items, down }: GraphLayout): BBox {
  const ring = items.filter(({ level }) => Math.abs(level) <= 1);
  return {
    x0: minOf(ring, left) - 20,
    x1: maxOf(ring, right) + 20,
    y0: minOf(ring, top) - 34,
    y1: maxOf(ring, bottom) + (down.length ? 30 : 10),
  };
}

/**
 * Widok startowy w czytelnej skali. Na wąskim ekranie krąg się nie mieści i ucinałby rząd „rozkłada się na”, więc
 * wtedy środek w poziomie wypada na przedmiocie i tym rzędzie (w pionie bez zmian).
 */
export function startView(layout: GraphLayout, width: number, height: number): BBox {
  const ring = firstRing(layout);
  const { item, down } = layout;
  if (!down.length) return ring;
  const fitting = Math.min((width - 40) / (ring.x1 - ring.x0), (height - 60) / (ring.y1 - ring.y0));
  const half = width / 2 / Math.min(MAX_START_K, Math.max(LEGIBLE_K, fitting));
  const center = (ring.x0 + ring.x1) / 2;
  const rowLeft = Math.min(item.x, minOf(down, left)) - 20;
  const rowRight = Math.max(item.x + item.w, maxOf(down, right)) + 20;
  if (rowLeft >= center - half && rowRight <= center + half) return ring;
  const middle = (rowLeft + rowRight) / 2;
  const reach = Math.max((rowRight - rowLeft) / 2, half);
  return { ...ring, x0: middle - reach, x1: middle + reach };
}
