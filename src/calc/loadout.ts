// Statystyki broni z dodatkami: wartości z infoboksu wiki na danym poziomie, bonusy z ulepszeń (gdy wiki nie podaje
// wartości dla poziomu osobno), efekty modów i amplifikacji. Bez DOM, żeby dało się to testować.
//
// Gra nie mówi, jak łączy kilka procentów naraz; tu procenty z różnych źródeł się sumują, a płaskie dodatki
// (+4 Magazine Size) dochodzą przed nimi: (baza + płaskie) × (1 + suma % / 100).
import type { WeaponInfo } from "../data/types";

export const STAT_KEYS = ["damage", "firerate", "magsize", "reloadtime", "range", "headshotmultiplier", "durability", "stability", "agility", "stealth", "weight"] as const;
export type StatKey = (typeof STAT_KEYS)[number];
/** Statystyki, w których mniej znaczy lepiej (kolor zmiany). */
const LOWER_KEYS = new Set<StatKey>(["reloadtime", "weight"]);
/** Efekty w brzmieniu wiki, w których mniej znaczy lepiej (odrzut, rozrzut, hałas, czasy). */
export const LOWER_FX = /recoil|dispersion|noise|burn rate|equip time|recovery|reload time|bolt action time/i;

// Które efekty zmieniają statystykę z infoboksu. Reszta (odrzut, prędkość pocisku…) to tylko modyfikatory:
// wiki nie podaje ich wartości bazowych.
const FX_KEY: [RegExp, StatKey][] = [
  [/^(base |projectile )?damage$/i, "damage"],
  [/^fire rate$/i, "firerate"],
  [/^magazine size$/i, "magsize"],
  [/^reload time$/i, "reloadtime"],
  [/^headshot damage multiplier$/i, "headshotmultiplier"],
];

/** Efekt jako liczba: „40% Reduced Horizontal Recoil” -> −40 % Horizontal Recoil; „+4 Magazine Size” -> +4. */
export interface Effect { stat: string; n: number; pct: boolean }
export function parseEffect(s: string): Effect | null {
  let m = s.match(/^\+?([\d.,]+)(%?)\s+(Increased|Reduced)\s+(.+)$/i);
  if (m) return { stat: normStat(m[4]), n: num(m[1]) * (/^inc/i.test(m[3]) ? 1 : -1), pct: !!m[2] };
  m = s.match(/^([+-])\s?([\d.,]+)(%?)\s+(.+)$/);
  if (m) return { stat: normStat(m[4]), n: num(m[2]) * (m[1] === "-" ? -1 : 1), pct: !!m[3] };
  return null;
}
// Wiki pisze ten sam efekt różnie („Horizontal Recoil Control”, „Recoil Recovery Duration”).
const normStat = (s: string): string => s.trim().replace(/\s+Control$/i, "").replace(/\bDuration$/i, "Time").replace(/\bat a time$/i, "at a Time");
const num = (s: string): number => parseFloat(s.replace(/,/g, ""));

/** Wartość z infoboksu: liczba z jednostką („450 RPM”, „3.5s”, „2.5x”) albo tylko tekst („7×9 (63)”). */
export interface Piece { n: number | null; unit: string; raw: string }
export function parsePiece(raw: string): Piece {
  const m = raw.match(/^\s*([\d,]*\.?\d+)\s*(rpm|s|x|×|m|kg)?\.?\s*$/i);
  if (!m) return { n: null, unit: "", raw };
  const u = (m[2] || "").toLowerCase();
  return { n: num(m[1]), unit: u === "rpm" ? " RPM" : u === "x" || u === "×" ? "×" : u, raw };
}

/** Źródło efektów: bonus z poziomu, mod albo amplifikacja. */
export interface Source { name: string; kind: "level" | "mod" | "amp"; fx: string[] }

export interface StatRow {
  key: StatKey;
  /** wartość bez modów i amplifikacji (z bonusem poziomu) */
  base: number | null;
  /** po wszystkich źródłach */
  value: number | null;
  unit: string;
  /** tekst z wiki, gdy nie da się liczyć („7×9 (63)”) albo wiki nie podaje („?”) */
  text: string | null;
  /** zmiana jest lepsza dla gracza (null: bez zmiany) */
  good: boolean | null;
  /** źródła, które zmieniły wartość */
  by: string[];
}
export interface Modifier { stat: string; pct: number; flat: number; good: boolean | null; by: string[] }
export interface Result { rows: StatRow[]; mods: Modifier[] }

/** Wartość statystyki na poziomie (1–4; V liczy się jak IV): osobna dla poziomu albo wspólna. */
function levelPiece(info: WeaponInfo, key: StatKey, level: number, levels: number): { piece: Piece | null; text: string | null; perLevel: boolean } {
  const p = info.stats[key] || [];
  if (!p.length) return { piece: null, text: null, perLevel: false };
  // broń bez poziomów (Aphelion): kilka wartości to warianty („50 (Hipfire) / 25 (ADS)”), nie poziomy
  if (levels <= 1 && p.length > 1) return { piece: null, text: p.filter(Boolean).join(" / "), perLevel: false };
  if (p.length > 1) {
    const v = p[Math.min(level, p.length) - 1];
    return v == null ? { piece: null, text: "?", perLevel: true } : { piece: parsePiece(v), text: null, perLevel: true };
  }
  // jedna wartość wytrzymałości przy broni z ulepszeniami: dotyczy poziomu I (bonusy „+10 Durability” to coś innego)
  if (key === "durability" && info.perks && levels > 1 && level > 1) return { piece: null, text: "?", perLevel: true };
  const piece = parsePiece(p[0]!);
  if (key === "weight" && piece.n != null && !piece.unit) piece.unit = "kg";
  return { piece, text: null, perLevel: false };
}

const round = (n: number): number => Math.round(n * 100) / 100;
const goodOf = (lower: boolean, d: number): boolean | null => Math.abs(d) < 1e-9 ? null : (d > 0) !== lower;

/**
 * Statystyki broni na poziomie `level` (1–5) z założonymi dodatkami.
 * `levels`: ile poziomów ma broń (1 dla broni bez poziomów). Bonusy z ulepszeń (info.perks) liczą się tylko
 * dla statystyk, których wiki nie podaje osobno dla każdego poziomu.
 */
export function computeStats(info: WeaponInfo, level: number, levels: number, sources: Source[]): Result {
  const lv = Math.min(Math.max(level, 1), 4);
  const perks: Source[] = lv > 1 && info.perks?.[String(lv)] ? [{ name: `lvl ${lv}`, kind: "level", fx: info.perks[String(lv)] }] : [];
  const all = [...perks, ...sources];
  const flat = new Map<StatKey, number>(), pct = new Map<StatKey, number>(), by = new Map<StatKey, Set<string>>();
  const baseFlat = new Map<StatKey, number>(), basePct = new Map<StatKey, number>();
  const modMap = new Map<string, Modifier>();
  const perLevel = new Map<StatKey, boolean>(STAT_KEYS.map(k => [k, levelPiece(info, k, lv, levels).perLevel]));
  for (const s of all) for (const raw of s.fx) {
    const e = parseEffect(raw);
    if (!e) continue;
    const key = FX_KEY.find(([re]) => re.test(e.stat))?.[1];
    if (key) {
      // bonus poziomu przy statystyce podanej osobno dla poziomu jest już w tej wartości
      if (s.kind === "level" && perLevel.get(key)) continue;
      const m = e.pct ? pct : flat;
      m.set(key, (m.get(key) || 0) + e.n);
      if (s.kind === "level") { const bm = e.pct ? basePct : baseFlat; bm.set(key, (bm.get(key) || 0) + e.n); }
      else { if (!by.has(key)) by.set(key, new Set()); by.get(key)!.add(s.name); }
      continue;
    }
    if (/^durability$/i.test(e.stat)) continue; // „+10 Durability” z ulepszeń: wartość jest w infoboksie
    const k = e.stat.toLowerCase();
    const m = modMap.get(k) || { stat: e.stat, pct: 0, flat: 0, good: null, by: [] };
    if (e.pct) m.pct += e.n; else m.flat += e.n;
    if (!m.by.includes(s.name)) m.by.push(s.name);
    modMap.set(k, m);
  }
  const rows: StatRow[] = [];
  for (const key of STAT_KEYS) {
    const { piece, text } = levelPiece(info, key, lv, levels);
    if (!piece && !text) continue;
    if (!piece || piece.n == null) { rows.push({ key, base: null, value: null, unit: "", text: text ?? piece?.raw ?? null, good: null, by: [] }); continue; }
    const calc = (f: number, p: number) => {
      const v = (piece.n! + f) * (1 + p / 100);
      return key === "magsize" ? Math.max(0, Math.round(v)) : round(Math.max(0, v));
    };
    const base = calc(baseFlat.get(key) || 0, basePct.get(key) || 0);
    const value = calc(flat.get(key) || 0, pct.get(key) || 0);
    rows.push({ key, base, value, unit: piece.unit, text: null, good: goodOf(LOWER_KEYS.has(key), value - base), by: [...(by.get(key) || [])] });
  }
  const mods = [...modMap.values()].filter(m => m.pct || m.flat).map(m => ({ ...m, pct: round(m.pct), flat: round(m.flat), good: goodOf(LOWER_FX.test(m.stat), m.pct || m.flat) }));
  return { rows, mods };
}

/** Poziom z nazwy przedmiotu: „Kettle IV” -> 4, „Kettle V” -> 5, „Aphelion” -> 1. */
export function levelOf(name: string): number {
  const m = name.match(/\s(I|II|III|IV|V)$/);
  return m ? ["I", "II", "III", "IV", "V"].indexOf(m[1]) + 1 : 1;
}
