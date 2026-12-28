// Wartości statystyk tak, jak zapisuje je infoboks wiki.
import { readNumber } from "./numbers";

/** Liczba z jednostką („450 RPM”, „3.5s”, „2.5x”) i dopiskiem („85 Rpm (200 Rpm in Hip fire)”). */
export interface Piece {
  n: number | null;
  unit: string;
  raw: string;
  note: string;
}

/** Obrażenia strzału zapisane jako iloczyn: pociski × obrażenia pocisku. `guessed`: kolejność czynników to założenie. */
export interface Shot {
  pellets: number;
  per: number;
  guessed: boolean;
}

/** „16 (2x8)” */
const TOTAL_FIRST = /^\s*([\d.]+)\s*\(\s*([\d.]+)\s*[x×*]\s*([\d.]+)\s*\)\s*$/i;
/** „7×9 (63)”, „5.5*9” */
const PRODUCT_FIRST = /^\s*([\d.]+)\s*[x×*]\s*([\d.]+)\s*(?:\(\s*([\d.]+)\s*\))?\s*$/i;
const NUMBER_UNIT_NOTE = /^\s*([\d,]*\.?\d+)\s*(?:(rpm|s|x|×|m|kg)(?=[^a-z]|$))?\.?\s*(.*?)\s*$/i;
/** jednostki pisane u nas inaczej niż na wiki */
const UNITS: Record<string, string> = { rpm: " RPM", x: "×" };

export function parsePiece(raw: string): Piece {
  const isProduct = TOTAL_FIRST.test(raw) || PRODUCT_FIRST.test(raw);
  const match = isProduct ? null : raw.match(NUMBER_UNIT_NOTE);
  if (!match) return { n: null, unit: "", raw, note: "" };
  const unit = (match[2] || "").toLowerCase();
  const note = match[3].replace(/^\((.*)\)$/, "$1").replace(/^dmg\b\s*/i, "").trim();
  return { n: readNumber(match[1]), unit: UNITS[unit] ?? unit, raw, note };
}

function factorsOf(raw: string): [first: number, second: number] | null {
  const totalFirst = raw.match(TOTAL_FIRST);
  if (totalFirst) return [+totalFirst[2], +totalFirst[3]];
  const productFirst = raw.match(PRODUCT_FIRST);
  return productFirst ? [+productFirst[1], +productFirst[2]] : null;
}

export function parseShot(raw: string, isShotgun: boolean): Shot | null {
  const factors = factorsOf(raw);
  if (!factors) return null;
  const [first, second] = factors;
  if (Number.isInteger(first) !== Number.isInteger(second)) {
    const [pellets, per] = Number.isInteger(first) ? [first, second] : [second, first];
    return { pellets, per, guessed: false };
  }
  // dwie liczby całkowite: śrutówka ma więcej śrucin niż obrażeń na śrucinę, inna broń mało pocisków na strzał
  const pellets = isShotgun ? Math.max(first, second) : Math.min(first, second);
  return { pellets, per: pellets === first ? second : first, guessed: true };
}
