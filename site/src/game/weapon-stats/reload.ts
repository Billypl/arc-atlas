// Przeładowanie nabój po naboju: większy magazynek albo ładowanie kilku naraz zmienia czas pełnego przeładowania.
import type { WeaponInfo } from "../types";
import { parsePiece } from "./infobox";

/** Czas = stały + na nabój × liczba naboi. */
export interface RoundByRound {
  fixed: number;
  perRound: number;
}

const TOLERANCE = 0.15;

/** Liczby ze wszystkich poziomów; null, gdy na którymś jej brak. */
function numbers(written: (string | null)[] = []): number[] | null {
  const values = written.map(text => text ? parsePiece(text).n : null);
  return values.every(value => value != null) ? values : null;
}

/** Dopasowanie do wartości z poziomów; null: czas nie rośnie razem z magazynkiem albo nie pasuje do któregoś poziomu. */
export function roundByRound(info: WeaponInfo): RoundByRound | null {
  const times = numbers(info.stats.reloadtime);
  const magazines = numbers(info.stats.magsize);
  if (!times || !magazines || times.length < 2 || times.length !== magazines.length) return null;
  const last = times.length - 1;
  const perRound = (times[last] - times[0]) / (magazines[last] - magazines[0]);
  if (!(perRound > 0) || !Number.isFinite(perRound)) return null;
  const fixed = times[0] - perRound * magazines[0];
  const fits = times.every((time, i) => Math.abs(fixed + perRound * magazines[i] - time) <= TOLERANCE);
  return fits ? { fixed, perRound } : null;
}
