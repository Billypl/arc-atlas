/*
 * Rzadkość nigdy samym kolorem: każda ma swój kształt znacznika (kropka w wierszach, węzły grafu i mapy),
 * nazwę w podpowiedzi i ukryty tekst dla czytników ekranu.
 * common ●  uncommon ◆  rare ■  epic ▲  legendary ★  amplified ^ (szewron)  bez rzadkości: pusty krąg
 */
import { esc } from "./dom";
import { t } from "./i18n";
import { rarity } from "./items";
import { idx } from "./view";

export const RARITIES = ["common", "uncommon", "rare", "epic", "legendary", "amplified"] as const;

type Point = [x: number, y: number];

const STAR: Point[] = [
  [0, -1.45], [.364, -.502], [1.379, -.448], [.59, .192], [.852, 1.173],
  [0, .62], [-.852, 1.173], [-.59, .192], [-1.379, -.448], [-.364, -.502],
];
const SHAPES: Record<string, Point[]> = {
  uncommon: [[0, -1.3], [1.3, 0], [0, 1.3], [-1.3, 0]],
  rare: [[-1, -1], [1, -1], [1, 1], [-1, 1]],
  epic: [[0, -1.35], [1.3, 1], [-1.3, 1]],
  legendary: STAR,
  amplified: [[0, -1.3], [1.3, 0], [1.3, 1.1], [0, -.15], [-1.3, 1.1], [-1.3, 0]],
};

/** Nazwa rzadkości do podpowiedzi i czytników ekranu (z wiki, jak na znaczku; „bez rzadkości” przetłumaczone). */
export function rarityName(name: string): string {
  const written = idx.ITEMS[name]?.rarity;
  return written ? String(written) : t("rarity.none");
}

/** Znacznik rzadkości w SVG o promieniu `radius` (środek w 0,0): ten sam kształt co kropka w HTML. */
export function rarityShape(rarity: string, radius: number, cls = "", at = ""): string {
  const classes = `${cls ? cls + " " : ""}shp rar-${rarity}`;
  const place = at ? ` transform="translate(${at})"` : "";
  const points = SHAPES[rarity];
  if (!points) return `<circle class="${classes}"${place} r="${radius.toFixed(1)}"></circle>`;
  const path = points.map(([x, y]) => `${(x * radius).toFixed(1)} ${(y * radius).toFixed(1)}`).join("L");
  return `<path class="${classes}"${place} d="M${path}Z"></path>`;
}

const dot = (name: string, title = ""): string => `<span class="dot rar-${rarity(name)}"${title} aria-hidden="true"></span>`;

/** Kropka rzadkości (kształt + podpowiedź); dla czytników ekranu nazwa jest w tekście obok (rarityHint). */
export const rarityDot = (name: string): string => dot(name, ` title="${esc(rarityName(name))}"`);
export const rarityHint = (name: string): string => `<span class="sr">, ${esc(rarityName(name))}</span>`;

/** Rzadkość jako tekst z kropką (kolor nigdy nie jest jedynym nośnikiem). */
export const rarityText = (name: string): string =>
  `<span class="rtxt rar-${rarity(name)}">${dot(name)}${esc(rarityName(name))}</span>`;

function legendEntry(rarity: string, name: string): string {
  const shape = `<svg width="12" height="12" viewBox="-6 -6 12 12" aria-hidden="true">${rarityShape(rarity, 4, "", "0 0")}</svg>`;
  return `<span class="rleg">${shape}${name}</span>`;
}

/** Legenda kształtów rzadkości (graf i mapa), w tej samej kolejności co w grze. */
export function rarityLegend(): string {
  const known = RARITIES.map(rarity => legendEntry(rarity, rarity[0].toUpperCase() + rarity.slice(1)));
  return `<span class="rlegs">${known.join("")}${legendEntry("none", t("rarity.none"))}</span>`;
}
