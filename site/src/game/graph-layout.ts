// Współrzędne grafu przedmiotu: kolumny po bokach i rząd z rozłożenia pod spodem.
import { layersOf, type Box, type Layers } from "./graph-layers";
import { ITEM, type ItemGraph } from "./item-graph";

export interface Column {
  level: number;
  x: number;
  width: number;
  /** najwyższy punkt kolumny */
  top: number;
}

export interface GraphLayout extends Layers {
  item: Box;
  /** przedmioty bez punktów pośrednich */
  items: Box[];
  sides: Column[];
}

/** Szerokość napisu w pikselach. */
export type Measure = (text: string, isItem: boolean) => number;

const ITEM_HEIGHT = 36;
const NODE_HEIGHT = 28;
/** Miejsce na znacznik rzadkości i marginesy obok nazwy. */
const ITEM_PADDING = 40;
const NODE_PADDING = 34;
/** Odstępy między przedmiotami w kolumnie i między kolumnami. */
const ROW_GAP = 10;
const COLUMN_GAP = 96;
/** Punkt pośredni zajmuje tylko wąski tor. */
const LANE = 12;

/*
 * Rząd pod przedmiotem: odstęp od niego i najmniejszy rozstaw, żeby etykiety „BASE ×3” / „RAID ×2” sąsiadów się nie stykały.
 * Na wąskim ekranie (telefon) rząd nie mieści się w czytelnej skali, więc łamie się zygzakiem na dwa: co drugi wynik
 * schodzi niżej, w lukę między wynikami górnego rzędu, a jego krawędź biegnie przez tę lukę.
 */
const DOWN_GAP = 64;
const DOWN_SLOT = 112;
const DOWN_SPACE = 24;
/** Odstęp toru od sąsiada z górnego rzędu. */
const DOWN_LANE = 20;
/** Odstęp rzędów, mieszczący etykiety dolnego. */
const DOWN_ROW_GAP = 40;

interface RowSpot {
  x: number;
  row: 0 | 1;
}

interface DownRow {
  spots: RowSpot[];
  width: number;
}

const slotWidth = ({ w }: Box): number => Math.max(w, DOWN_SLOT);

function straightRow(down: Box[]): DownRow {
  const width = down.reduce((sum, box) => sum + slotWidth(box), 0) + DOWN_SPACE * Math.max(0, down.length - 1);
  let left = 0;
  const spots = down.map((box): RowSpot => {
    const x = left + (slotWidth(box) - box.w) / 2;
    left += slotWidth(box) + DOWN_SPACE;
    return { x, row: 0 };
  });
  return { spots, width };
}

/** Parzyste wyniki u góry, nieparzyste niżej, każdy wyśrodkowany na torze za poprzednim z góry. */
function zigzagRow(down: Box[]): DownRow {
  let topEnd = 0;
  let bottomEnd = 0;
  let lane = -Infinity;
  const spots = down.map((box, index): RowSpot => {
    if (index % 2 === 0) {
      const x = Math.max(topEnd, lane + DOWN_LANE);
      topEnd = x + slotWidth(box);
      return { x: x + (slotWidth(box) - box.w) / 2, row: 0 };
    }
    lane = Math.max(topEnd + DOWN_LANE, bottomEnd + box.w / 2);
    bottomEnd = lane + box.w / 2 + DOWN_SPACE;
    topEnd = lane + DOWN_LANE;
    return { x: lane - box.w / 2, row: 1 };
  });
  const left = Math.min(...spots.map(({ x }) => x));
  const shifted = spots.map(({ x, row }) => ({ x: x - left, row }));
  return { spots: shifted, width: Math.max(...down.map(({ w }, index) => shifted[index].x + w)) };
}

function downRow(down: Box[], maxWidth: number): DownRow {
  const straight = straightRow(down);
  return straight.width <= maxWidth || down.length < 2 ? straight : zigzagRow(down);
}

/** Lewe krawędzie kolumn, licząc od przedmiotu na zewnątrz. extra: dodatkowy odstęp pierwszej kolumny z każdej strony. */
function columnEdges(widths: Map<number, number>, extra: number): Map<number, number> {
  const itemWidth = widths.get(0)!;
  const edges = new Map([[0, -itemWidth / 2]]);
  const levels = [...widths.keys()];
  let right = itemWidth / 2;
  for (const [index, level] of levels.filter(level => level > 0).entries()) {
    right += COLUMN_GAP + (index === 0 ? extra : 0);
    edges.set(level, right);
    right += widths.get(level)!;
  }
  let left = -itemWidth / 2;
  for (const [index, level] of levels.filter(level => level < 0).reverse().entries()) {
    left -= COLUMN_GAP + (index === 0 ? extra : 0) + widths.get(level)!;
    edges.set(level, left);
  }
  return edges;
}

const slotHeight = ({ isWaypoint, h }: Box): number => isWaypoint ? LANE : h + ROW_GAP;

/** Ustawia kolumnę: wyśrodkowaną w pionie, po lewej stronie dosuniętą do prawej krawędzi. */
function placeColumn(column: Box[], { level, x, width }: Omit<Column, "top">): void {
  for (const box of column) {
    if (box.isWaypoint || level === 0) box.w = width;
    if (!box.isWaypoint) box.h = level === 0 ? ITEM_HEIGHT : NODE_HEIGHT;
    box.x = level < 0 ? x + width - box.w : x;
  }
  let y = -column.reduce((sum, box) => sum + slotHeight(box), 0) / 2;
  for (const box of column) {
    box.y = y + (box.isWaypoint ? LANE : ROW_GAP) / 2;
    y += slotHeight(box);
  }
}

function placeDown(down: Box[], { spots, width }: DownRow, item: Box): void {
  const left = item.x + item.w / 2 - width / 2;
  down.forEach((box, index) => {
    const { x, row } = spots[index];
    box.x = left + x;
    box.y = item.y + item.h + DOWN_GAP + row * (NODE_HEIGHT + DOWN_ROW_GAP);
    box.h = NODE_HEIGHT;
  });
}

function measureBoxes(boxes: Iterable<Box>, measure: Measure): void {
  for (const box of boxes) {
    const isItem = box.id === ITEM;
    if (!box.isWaypoint) box.w = measure(box.name, isItem) + (isItem ? ITEM_PADDING : NODE_PADDING);
  }
}

/** maxDownWidth: szerszy rząd pod przedmiotem łamie się na dwa. */
export function layoutGraph(graph: ItemGraph, measure: Measure, maxDownWidth: number): GraphLayout {
  const layers = layersOf(graph);
  const { boxes, columns, down } = layers;
  measureBoxes(boxes.values(), measure);
  const widthOf = (column: Box[]): number => Math.max(0, ...column.filter(box => !box.isWaypoint).map(({ w }) => w));
  const widths = new Map([...columns].map(([level, column]) => [level, widthOf(column)]));
  const row = downRow(down, maxDownWidth);
  // rząd szerszy niż przedmiot odsuwa pierwszą kolumnę z każdej strony, żeby nigdy nie wszedł pod nią
  const extra = Math.max(0, row.width / 2 - (widths.get(0)! / 2 + COLUMN_GAP - 24));
  const edges = columnEdges(widths, extra);
  const sides = [...columns].map(([level, column]): Column => {
    const place = { level, x: edges.get(level)!, width: widths.get(level)! };
    placeColumn(column, place);
    return { ...place, top: Math.min(...column.map(({ y }) => y)) };
  });
  const item = boxes.get(ITEM)!;
  placeDown(down, row, item);
  return { ...layers, item, items: [...boxes.values()].filter(box => !box.isWaypoint), sides };
}
