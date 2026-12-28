// Promienie wewnętrzne w sali laserów: jak daleko są od osi sali i czy się zbliżają.
import type { Lasers } from "../../game/model-types";
import { slideAt } from "../../game/motion";
import { getLang } from "../../shared/i18n";
import { viewer } from "../../shared/viewer/stage";
import { SPAN } from "../../shared/viewer/timeline";
import { t } from "./texts";

/** Odległość od osi w metrach. */
export const FAR = 7;
export const NEAR = 1.3;

export const decimal = (value: number): string =>
  value.toLocaleString(getLang(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Klucze ruchu: start, koniec wsuwania, koniec powrotu. */
function slideKeys({ movers }: Lasers): number[] {
  const sliding = movers.find(mover => "slide" in mover);
  return (sliding as { keys: number[] }).keys;
}

function distanceAt(lasers: Lasers, time: number): number {
  return FAR - (FAR - NEAR) * slideAt(time, slideKeys(lasers));
}

/** „Zbliżają się, 4,2 m od osi” i ile promieni trafia w osłony. */
export function ringText(lasers: Lasers, time: number): string {
  const [, closed, open] = slideKeys(lasers);
  const isClosing = time % open < closed;
  const distance = t(isClosing ? "place.laser.in" : "place.laser.out", { r: decimal(distanceAt(lasers, time)) });
  if (!viewer?.cover.length) return distance;
  return `${distance} · ${t("place.laser.cover", { n: viewer.blocked, all: lasers.beams.length })}`;
}

export const CURVE_WIDTH = 480;
const HEIGHT = 40;
/** Punkty krzywej na sekundę. */
const DENSITY = 5;

/** Krzywa nad suwakiem: odległość promieni od osi w całym oknie osi czasu. */
export function ringCurve(lasers: Lasers): string {
  const count = SPAN * DENSITY;
  const yOf = (distance: number): number => 4 + (FAR - distance) / (FAR - NEAR) * 32;
  const points = Array.from({ length: count + 1 }, (_, i) =>
    `${i / count * CURVE_WIDTH},${yOf(distanceAt(lasers, i / DENSITY)).toFixed(1)}`);
  return `<svg viewBox="0 0 ${CURVE_WIDTH} ${HEIGHT}" preserveAspectRatio="none" aria-hidden="true">`
    + `<polyline points="${points.join(" ")}"/><line id="pl-now" x1="0" x2="0" y1="0" y2="${HEIGHT}"/></svg>`;
}
