/* ---------- zmiana wartości: znak i kolor ---------- */
import { LOWER_KEYS, type StatKey } from "../../game/weapon-stats/stats";
import { numLocale } from "../../shared/i18n";

const EPSILON = 1e-9;

export const differs = (a: number, b: number): boolean => Math.abs(a - b) > EPSILON;

/** Klasa koloru: lepiej, gorzej albo bez oceny. */
export function tone(good: boolean | null): string {
  if (good === null) return "";
  return good ? "up" : "dn";
}

/** Kolor zmiany statystyki o `delta` (w części statystyk mniej znaczy lepiej). */
export function changeTone(key: StatKey, delta: number): string {
  if (!differs(delta, 0)) return "";
  const isLess = delta < 0;
  return tone(isLess === LOWER_KEYS.has(key));
}

export function signed(value: number, unit = ""): string {
  const sign = value > 0 ? "+" : "−";
  const number = Math.abs(value).toLocaleString(numLocale(), { maximumFractionDigits: 2 });
  return sign + number + (unit === "s" ? " s" : unit);
}
