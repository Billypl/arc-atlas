// Statystyki broni z dodatkami: wartości z infoboksu wiki na danym poziomie, bonusy z ulepszeń (gdy wiki nie podaje
// wartości dla poziomu osobno), efekty modów i amplifikacji. Bez DOM, żeby dało się to testować.
//
// Gra nie mówi, jak łączy kilka procentów naraz. Domyślnie procenty z różnych źródeł się sumują
// ((baza + płaskie) × (1 + suma % / 100)); z `mul` każdy procent mnoży osobno.
// Wszędzie, gdzie coś jest założeniem albo wiki czegoś nie podaje, wynik ma ostrzeżenie (`warns`).
import type { WeaponInfo } from "../types";
import { collectBonuses, combinedModifiers } from "./bonuses";
import { damageOverTime } from "./damage-over-time";
import { parseShot } from "./infobox";
import { levelValue, writtenAt, type LevelValue } from "./level-value";
import { rowOf, statRows } from "./rows";
import { STAT_KEYS, Warnings, type Modifier, type Result, type Source, type StatKey, type StatRow } from "./stats";

export interface Opts {
  /** każdy procent mnoży osobno zamiast się sumować */
  mul?: boolean;
}

/** Ostatni poziom, dla którego wiki podaje wartości; V liczy się jak on. */
const LAST_WIKI_LEVEL = 4;

/** Statystyki z paska w grze bez wzoru: które efekty pewnie na nie wpływają (tylko do ostrzeżenia). */
const DERIVED: [key: StatKey, effects: RegExp][] = [
  ["stability", /recoil|dispersion/i],
  ["agility", /ads speed|equip time/i],
  ["stealth", /noise/i],
];

/** Obrażenia zapisane jako „7×9 (63)” albo „16 (2x8)” rozbija na pociski i obrażenia pocisku; zwraca liczbę pocisków. */
function splitDamage(info: WeaponInfo, wikiLevel: number, values: Map<StatKey, LevelValue>, warnings: Warnings): number {
  const raw = writtenAt(info.stats.damage, wikiLevel);
  const shot = raw ? parseShot(raw, /shotgun/i.test(info.type || "")) : null;
  if (!raw || !shot) return 1;
  const { perLevel } = values.get("damage")!;
  values.set("damage", { piece: { n: shot.per, unit: "", raw, note: "" }, alts: [], text: null, perLevel, warns: [] });
  if (shot.guessed) warnings.add({ key: "damage", code: "pellets", args: { raw, n: shot.pellets, d: shot.per } });
  return shot.pellets;
}

function levelBonus(info: WeaponInfo, wikiLevel: number): Source[] {
  const perks = info.perks?.[String(wikiLevel)];
  return wikiLevel > 1 && perks ? [{ name: `lvl ${wikiLevel}`, kind: "level", fx: perks }] : [];
}

function warnAboutModifiers(modifiers: Modifier[], rows: StatRow[], multiply: boolean, warnings: Warnings): void {
  // suma procentów poniżej −100% nie ma sensu (ujemny odrzut): znak, że gra łączy je inaczej
  for (const { pct, stat } of modifiers) {
    if (!multiply && pct <= -100) warnings.add({ key: null, code: "pctOver", args: { x: stat } });
  }
  for (const [key, effects] of DERIVED) {
    const affecting = modifiers.map(({ stat }) => stat).filter(stat => effects.test(stat));
    if (rowOf(rows, key) && affecting.length) warnings.add({ key, code: "derived", args: { fx: affecting.join(", ") } });
  }
}

/**
 * Statystyki broni na poziomie `level` (1–5) z założonymi dodatkami.
 * `levels`: ile poziomów ma broń (1 dla broni bez poziomów). Bonusy z ulepszeń (info.perks) liczą się tylko
 * dla statystyk, których wiki nie podaje osobno dla każdego poziomu.
 */
export function computeStats(info: WeaponInfo, level: number, levels: number, addons: Source[], opts: Opts = {}): Result {
  const multiply = !!opts.mul;
  const wikiLevel = Math.min(Math.max(level, 1), LAST_WIKI_LEVEL);
  const warnings = new Warnings();
  const hasLevelData = info.perks || Object.values(info.stats).some(written => written.length > 1);
  if (level > LAST_WIKI_LEVEL && levels > 1 && hasLevelData) warnings.add({ key: null, code: "levelV" });

  const values = new Map(STAT_KEYS.map(key => [key, levelValue(info, key, wikiLevel, levels)]));
  const pellets = splitDamage(info, wikiLevel, values, warnings);
  for (const { warns } of values.values()) {
    for (const warn of warns) warnings.add(warn);
  }

  const sources = [...levelBonus(info, wikiLevel), ...addons];
  const bonuses = collectBonuses(sources, key => values.get(key)!.perLevel, warnings);
  const rows = statRows({ info, level, wikiLevel, values, bonuses, addons, pellets, multiply, warnings });
  rows.push(...damageOverTime(info, rows, warnings));
  const mods = combinedModifiers(bonuses, multiply);
  warnAboutModifiers(mods, rows, multiply, warnings);
  return { rows, mods, other: bonuses.other, warns: warnings.list };
}
