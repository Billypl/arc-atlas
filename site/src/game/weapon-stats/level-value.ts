// Wartość statystyki na poziomie broni (1–4; V liczy się jak IV): osobna dla poziomu albo wspólna.
import type { WeaponInfo } from "../types";
import { parsePiece, type Piece } from "./infobox";
import type { StatKey, Warn } from "./stats";

export interface LevelValue {
  piece: Piece | null;
  /** broń bez poziomów (Dolabra): pozostałe warianty („37.5 RPM (ADS)”) */
  alts: Piece[];
  /** tekst zamiast liczby: zakres z sąsiednich poziomów albo zapis z wiki */
  text: string | null;
  /** wiki podaje wartość osobno dla poziomu, więc bonus z ulepszenia już w niej jest */
  perLevel: boolean;
  warns: Warn[];
}

type Written = (string | null)[];

const NOTHING: LevelValue = { piece: null, alts: [], text: null, perLevel: false, warns: [] };
const RPM = " RPM";

/** Tekst z wiki dla poziomu; gdy jest jeden, dotyczy wszystkich. */
export function writtenAt(written: Written | undefined, level: number): string | null {
  if (!written?.length) return null;
  return written.length > 1 ? written[Math.min(level, written.length) - 1] : written[0];
}

/**
 * Wytrzymałość (liczba strzałów do zepsucia) na poziomie, którego wiki nie podaje: szacunek samej wiki
 * (Template:Infobox weapon/Durability): poziom I / 0.9, / 0.8, / 0.7 dla II, III, IV.
 */
export function durabilityEstimate(first: string | null | undefined, level: number): number | null {
  const shots = first ? parsePiece(first).n : null;
  if (shots == null || level <= 1) return null;
  return Math.floor(shots / (1 - 0.1 * (Math.min(level, 4) - 1)));
}

function estimatedDurability(first: string | null, level: number): LevelValue | null {
  const shots = durabilityEstimate(first, level);
  if (shots == null) return null;
  const piece: Piece = { n: shots, unit: "", raw: String(shots), note: "" };
  return { ...NOTHING, piece, perLevel: true, warns: [{ key: "durability", code: "durEstimate" }] };
}

/* ---------- jednostka ---------- */

interface WithUnit {
  written: Written;
  unit: string;
  warns: Warn[];
}

const listOf = (written: Written): string => written.filter(Boolean).join(", ");

/** Infoboks bez RPM ma liczbę z paska w grze (Ferro 6.6). Tabela na stronie Weapons ma RPM dla poziomu I. */
function fireRateInRpm(info: WeaponInfo, written: Written, unit: string): WithUnit {
  const table = info.rpm ? parsePiece(info.rpm) : null;
  if (table?.n == null || table.unit !== RPM) {
    return { written, unit, warns: [{ key: "firerate", code: "unit", args: { x: listOf(written) } }] };
  }
  const first = written[0] ? parsePiece(written[0]).n : null;
  if (first === table.n) return { written, unit: RPM, warns: [] };
  const code = info.game?.rpmFill ? "rpmGame" : "rpmTable";
  return { written: [info.rpm!], unit: RPM, warns: [{ key: "firerate", code, args: { game: listOf(written) } }] };
}

/** Wiki często pisze jednostkę tylko przy jednym poziomie. */
function withUnit(info: WeaponInfo, key: StatKey, written: Written): WithUnit {
  const units = written.map(text => text ? parsePiece(text).unit : "");
  const unit = units.find(Boolean) || (key === "weight" ? "kg" : "");
  if (key === "firerate" && unit !== RPM) return fireRateInRpm(info, written, unit);
  return { written, unit, warns: [] };
}

/* ---------- wartość ---------- */

type Read = (raw: string) => Piece;

/** Broń bez poziomów: kilka wartości to warianty („55 RPM (Hipfire)”, „37.5 RPM (ADS)”). */
function variants(written: Written, read: Read): LevelValue {
  const pieces = written.filter(text => !!text).map(text => read(text!));
  const isReadable = pieces.every(piece => piece.n != null);
  if (!isReadable) return { ...NOTHING, text: pieces.map(piece => piece.raw).join(" / ") };
  return { ...NOTHING, piece: pieces[0] ?? null, alts: pieces.slice(1) };
}

/** Zakres z najbliższych poziomów, które wiki podaje. */
function rangeAround(written: Written, index: number): string {
  const lower = written.slice(0, index).filter(Boolean).pop();
  const higher = written.slice(index + 1).find(Boolean);
  return lower && higher ? `${parsePiece(lower).n}–${parsePiece(higher).n}` : "?";
}

function valueOfLevel(key: StatKey, written: Written, level: number, read: Read): LevelValue {
  const index = Math.min(level, written.length) - 1;
  const text = written[index];
  if (text != null) return { ...NOTHING, piece: read(text), perLevel: true };
  const estimate = key === "durability" ? estimatedDurability(written[0], level) : null;
  if (estimate) return estimate;
  return { ...NOTHING, text: rangeAround(written, index), perLevel: true, warns: [{ key, code: "missingLevel" }] };
}

function valueFor(info: WeaponInfo, key: StatKey, written: Written, level: number, levels: number, read: Read): LevelValue {
  if (written.length > 1) return levels <= 1 ? variants(written, read) : valueOfLevel(key, written, level, read);
  // jedna wartość wytrzymałości przy broni z ulepszeniami dotyczy poziomu I (bonusy „+10 Durability” to coś innego)
  const isForLevelOne = key === "durability" && info.perks && levels > 1 && level > 1;
  if (!isForLevelOne) return { ...NOTHING, piece: read(written[0]!) };
  return estimatedDurability(written[0], level) ?? { ...NOTHING, text: "?", perLevel: true, warns: [{ key, code: "missingLevel" }] };
}

export function levelValue(info: WeaponInfo, key: StatKey, level: number, levels: number): LevelValue {
  const onWiki = info.stats[key] || [];
  if (!onWiki.length) return NOTHING;
  const { written, unit, warns } = withUnit(info, key, onWiki);
  const read: Read = raw => {
    const piece = parsePiece(raw);
    return piece.n != null && !piece.unit ? { ...piece, unit } : piece;
  };
  const value = valueFor(info, key, written, level, levels, read);
  return { ...value, warns: [...warns, ...value.warns] };
}
