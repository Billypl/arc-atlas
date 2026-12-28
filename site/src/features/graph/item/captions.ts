// Podpisy grafu: poziomy nad kolumnami i kierunki nad przedmiotem.
import type { GraphLayout } from "../../../game/graph-layout";
import { t } from "../texts";
import { captionWidth } from "./text-width";

type Anchor = "start" | "middle" | "end";

const caption = (x: number, y: number, anchor: Anchor, text: string): string =>
  `<text class="ghd" x="${x}" y="${y}" text-anchor="${anchor}">${text}</text>`;

export function levelCaptions({ sides }: GraphLayout): string {
  return sides.filter(({ level }) => level !== 0).map(({ level, x, width, top }) => level < 0
    ? caption(x + width, top - 12, "end", t("graph.stepBack", { n: -level }))
    : caption(x, top - 12, "start", t("graph.level", { n: level }))).join("");
}

export function downCaption({ item, down }: GraphLayout): string {
  const bottom = Math.max(...down.map(({ y, h }) => y + h));
  return caption(item.x + item.w / 2, bottom + 22, "middle", t("graph.downHead"));
}

/** Odstęp podpisu od środka przedmiotu, gdy są oba. */
const HALF_GAP = 8;

interface Direction {
  text: string;
  /** -1: czyta się w lewo, 1: w prawo */
  way: -1 | 1;
}

/** Podpis ze strzałką na zewnętrznym końcu; tło zasłania pęk krawędzi, który biegnie za nim. */
function direction({ text, way }: Direction, center: number, y: number, isAlone: boolean): string {
  const width = captionWidth(text);
  const x = isAlone ? center - way * (width / 2 + 13) : center + way * HALF_GAP;
  const arrow = x + way * (width + 5);
  const left = way < 0 ? arrow - 26 : x - 6;
  const head = way < 0 ? "h-18m5 -4l-5 4l5 4" : "h18m-5 -4l5 4l-5 4";
  return `<rect class="gbk" x="${left}" y="${y - 13}" width="${Math.abs(arrow - x) + 32}" height="18" rx="3"></rect>`
    + `<path class="gar" d="M${arrow} ${y - 3.5}${head}"></path>`
    + caption(x, y, way < 0 ? "end" : "start", text);
}

/** Oba podpisy zaczynają się przy środku przedmiotu i idą na zewnątrz, więc nie zachodzą na siebie przy krótkiej nazwie. */
export function directionCaptions({ item, items }: GraphLayout): string {
  const directions: Direction[] = [];
  if (items.some(({ side }) => side === "from")) directions.push({ text: t("graph.fromHead"), way: -1 });
  if (items.some(({ side }) => side === "into")) directions.push({ text: t("graph.intoHead"), way: 1 });
  const center = item.x + item.w / 2;
  return directions.map(one => direction(one, center, item.y - 12, directions.length === 1)).join("");
}
