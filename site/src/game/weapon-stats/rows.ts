// Wiersze statystyk: wartość z wiki na poziomie, a potem to samo z bonusami ze wszystkich źródeł.
import type { WeaponInfo } from "../types";
import { NO_CHANGE, shotsWithBurn, type Bonuses, type Change } from "./bonuses";
import { parsePiece, type Piece } from "./infobox";
import type { LevelValue } from "./level-value";
import { isBetter, percentFactor, roundTo2 } from "./numbers";
import { roundByRound } from "./reload";
import { LOWER_KEYS, STAT_KEYS, type Source, type StatKey, type StatRow, type Warnings } from "./stats";

export interface RowInput {
  info: WeaponInfo;
  /** poziom broni 1–5 */
  level: number;
  /** poziom, z którego bierzemy wartości z wiki: 1–4 */
  wikiLevel: number;
  values: Map<StatKey, LevelValue>;
  bonuses: Bonuses;
  /** założone dodatki, bez bonusu poziomu */
  addons: Source[];
  /** pociski na strzał */
  pellets: number;
  multiply: boolean;
  warnings: Warnings;
}

export const rowOf = (rows: StatRow[], key: StatKey): StatRow | undefined => rows.find(row => row.key === key);

type NumberRow = Pick<StatRow, "key" | "by"> & Partial<StatRow> & { base: number; value: number };

export function numberRow(row: NumberRow): StatRow {
  const good = isBetter(LOWER_KEYS.has(row.key), row.value - row.base);
  return { unit: "", text: null, note: "", alts: [], good, ...row };
}

const textRow = (key: StatKey, text: string | null): StatRow =>
  ({ key, base: null, value: null, unit: "", text, note: "", alts: [], good: null, by: [] });

/* ---------- jedna statystyka ---------- */

/** Wartość po zmianie; magazynek to całe naboje. */
function applied(key: StatKey, start: number, change: Change, { multiply, warnings }: RowInput): number {
  const isBelowZero = !multiply && percentFactor(change.percents, false) <= 0;
  if (isBelowZero) warnings.add({ key: null, code: "pctOver", args: { x: key } });
  const value = (start + change.flat) * percentFactor(change.percents, multiply);
  return key === "magsize" ? Math.max(0, Math.round(value)) : roundTo2(Math.max(0, value));
}

/** Czas przeładowania przed procentami, gdy magazynek albo liczba naboi ładowanych naraz się zmieniła. */
function reloadStart(time: number, rows: StatRow[], { info, bonuses, warnings }: RowInput): number {
  const { extraRounds } = bonuses;
  const model = roundByRound(info);
  const magazine = rowOf(rows, "magsize");
  if (!model || magazine?.base == null || magazine.value == null) {
    if (extraRounds) warnings.add({ key: "reloadtime", code: "loadedNoModel" });
    return time;
  }
  const atOnce = 1 + extraRounds;
  warnings.add({ key: "reloadtime", code: "perRound", args: { s: roundTo2(model.perRound) }, info: true });
  if (extraRounds) warnings.add({ key: "reloadtime", code: "loadedAssume", args: { k: atOnce } });
  return time + model.perRound * (Math.ceil(magazine.value / atOnce) - magazine.base);
}

/** Porównuje wartość z wiki dla poziomu z bonusem z ulepszenia, liczonym od poziomu I. */
function checkAgainstPerk(key: StatKey, onWiki: number, unit: string, input: RowInput): void {
  const { info, values, bonuses, wikiLevel, warnings } = input;
  const perk = bonuses.included.get(key);
  if (!perk || wikiLevel <= 1 || !values.get(key)!.perLevel) return;
  const first = parsePiece(info.stats[key]![0] || "").n;
  if (first == null) return;
  const expected = applied(key, first, perk, input);
  const difference = Math.abs(expected - onWiki) / Math.max(Math.abs(onWiki), 1e-9);
  if (difference > 0.05) warnings.add({ key, code: "levelMismatch", args: { wiki: onWiki, calc: expected, unit } });
}

type ReadPiece = Piece & { n: number };

function pieceRow(key: StatKey, piece: ReadPiece, alts: Piece[], rows: StatRow[], input: RowInput): StatRow {
  const { bonuses, multiply, level, addons, warnings } = input;
  const levelChange = bonuses.level.get(key) ?? NO_CHANGE;
  const totalChange = bonuses.total.get(key) ?? NO_CHANGE;
  const start = key === "reloadtime" ? reloadStart(piece.n, rows, input) : piece.n;
  const base = applied(key, piece.n, levelChange, input);
  let value = applied(key, start, totalChange, input);
  let by = [...(bonuses.by.get(key) ?? [])];
  if (key === "durability" && bonuses.burnRates.length) {
    value = shotsWithBurn(value, bonuses.burnRates, multiply);
    by = addons.filter(({ fx }) => fx.some(text => /durability burn rate/i.test(text))).map(({ name }) => name);
  }
  if (key === "durability" && level >= 5) warnings.add({ key, code: "durV" });
  const altValues = alts.map(alt => ({
    note: alt.note,
    base: applied(key, alt.n!, levelChange, input),
    value: applied(key, alt.n!, totalChange, input),
  }));
  return numberRow({ key, base, value, unit: piece.unit, note: piece.note, alts: altValues, by });
}

/* ---------- strzał z kilku pocisków ---------- */

/** Pociski na strzał (śrut, Venator, Anvil Splitter) i obrażenia całego strzału; nic, gdy pocisk jest jeden. */
function shotRows(damage: StatRow, { pellets, bonuses }: RowInput): StatRow[] {
  const base = pellets + (bonuses.level.get("projectiles")?.flat ?? 0);
  const value = Math.max(0, pellets + (bonuses.total.get("projectiles")?.flat ?? 0));
  if (base === 1 && value === 1) return [];
  const by = [...(bonuses.by.get("projectiles") ?? [])];
  const shotBy = [...new Set([...(bonuses.by.get("damage") ?? []), ...by])];
  return [
    numberRow({ key: "projectiles", base, value, by }),
    numberRow({ key: "shotdamage", base: roundTo2(damage.base! * base), value: roundTo2(damage.value! * value), by: shotBy }),
  ];
}

export function statRows(input: RowInput): StatRow[] {
  const rows: StatRow[] = [];
  for (const key of STAT_KEYS) {
    if (key === "projectiles" || key === "shotdamage") continue; // liczone razem z obrażeniami
    const { piece, alts, text } = input.values.get(key)!;
    if (!piece && !text) continue;
    if (piece?.n == null) {
      rows.push(textRow(key, text ?? piece?.raw ?? null));
      continue;
    }
    const row = pieceRow(key, piece as ReadPiece, alts, rows, input);
    rows.push(row);
    checkAgainstPerk(key, piece.n, piece.unit, input);
    if (key === "damage") rows.push(...shotRows(row, input));
  }
  return rows;
}
