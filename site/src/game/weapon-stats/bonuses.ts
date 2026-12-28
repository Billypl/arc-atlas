// Zebrane efekty wszystkich źródeł: osobno te, które zmieniają statystyki, osobno modyfikatory i same opisy.
import { parseEffect, type Effect } from "./effect";
import { isBetter, percentFactor, roundTo2, totalPercent } from "./numbers";
import { LOWER_FX, type Modifier, type Other, type Source, type StatKey, type Warnings } from "./stats";

/** Zmiana jednej statystyki: to, co się dodaje, i procenty. */
export interface Change {
  flat: number;
  percents: number[];
}

type Changes = Map<StatKey, Change>;
type RawModifier = Omit<Modifier, "pct" | "good"> & { percents: number[] };

export interface Bonuses {
  /** wszystkie źródła razem */
  total: Changes;
  /** tylko bonusy poziomu */
  level: Changes;
  /** bonusy poziomu, które są już w wartości z wiki: tylko do sprawdzenia zgodności */
  included: Changes;
  /** dodatki, które zmieniły statystykę */
  by: Map<StatKey, Set<string>>;
  modifiers: Map<string, RawModifier>;
  other: Other[];
  /** ile naboi więcej ładuje się naraz */
  extraRounds: number;
  /** Durability Burn Rate: szybsze zużycie = mniej strzałów */
  burnRates: number[];
}

// Które efekty zmieniają statystykę z infoboksu. Reszta (odrzut, prędkość pocisku…) to tylko modyfikatory:
// wiki nie podaje ich wartości bazowych.
const STAT_OF_EFFECT: [effect: RegExp, key: StatKey][] = [
  [/^(base |projectile )?damage$/i, "damage"],
  [/^projectiles per shot$/i, "projectiles"],
  [/^fire rate$/i, "firerate"],
  [/^magazine size$/i, "magsize"],
  [/^reload time$/i, "reloadtime"],
  [/^headshot damage multiplier$/i, "headshotmultiplier"],
  // założenie: zasięg z infoboksu to dystans, od którego spadają obrażenia
  [/^distance until damage falloff$/i, "range"],
];
const ROUNDS_AT_A_TIME = /^(bullets|shells) loaded at a time$/i;
const BURN_RATE = /^durability burn rate$/i;
/** „+10 Durability” z ulepszeń: wartość jest w infoboksie */
const DURABILITY = /^durability$/i;
const WORSE_CONTROL = /reduced .*recoil control/i;

export const NO_CHANGE: Change = { flat: 0, percents: [] };

function addChange(changes: Changes, key: StatKey, effect: Effect): void {
  const { flat, percents } = changes.get(key) ?? NO_CHANGE;
  const change = effect.pct ? { flat, percents: [...percents, effect.n] } : { flat: flat + effect.n, percents };
  changes.set(key, change);
}

function addName(names: string[], name: string): void {
  if (!names.includes(name)) names.push(name);
}

function addOther(other: Other[], text: string, source: string): void {
  const known = other.find(entry => entry.text === text);
  if (known) addName(known.by, source);
  else other.push({ text, by: [source] });
}

function addModifier(modifiers: Bonuses["modifiers"], effect: Effect, source: string): void {
  const id = effect.stat.toLowerCase();
  const modifier = modifiers.get(id) ?? { stat: effect.stat, flat: 0, unit: "", by: [], percents: [] };
  if (effect.pct) {
    modifier.percents.push(effect.n);
  } else {
    modifier.flat += effect.n;
    modifier.unit = effect.unit || modifier.unit;
  }
  addName(modifier.by, source);
  modifiers.set(id, modifier);
}

function addToStat(bonuses: Bonuses, key: StatKey, effect: Effect, source: Source, isIncluded: boolean): void {
  if (source.kind === "level" && isIncluded) {
    addChange(bonuses.included, key, effect);
    return;
  }
  addChange(bonuses.total, key, effect);
  if (source.kind === "level") addChange(bonuses.level, key, effect);
  else bonuses.by.set(key, (bonuses.by.get(key) ?? new Set()).add(source.name));
}

/** `isPerLevel`: czy wiki podaje statystykę osobno na poziom, więc bonus poziomu już w niej jest. */
export function collectBonuses(sources: Source[], isPerLevel: (key: StatKey) => boolean, warnings: Warnings): Bonuses {
  const bonuses: Bonuses = {
    total: new Map(),
    level: new Map(),
    included: new Map(),
    by: new Map(),
    modifiers: new Map(),
    other: [],
    extraRounds: 0,
    burnRates: [],
  };
  const add = (source: Source, text: string): void => {
    if (WORSE_CONTROL.test(text)) warnings.add({ key: null, code: "control", args: { x: source.name } });
    const effect = parseEffect(text);
    if (!effect) {
      addOther(bonuses.other, text, source.name);
      return;
    }
    if (ROUNDS_AT_A_TIME.test(effect.stat)) bonuses.extraRounds += effect.n;
    if (BURN_RATE.test(effect.stat) && effect.pct) bonuses.burnRates.push(effect.n);
    const key = STAT_OF_EFFECT.find(([pattern]) => pattern.test(effect.stat))?.[1];
    if (key) {
      const isIncluded = isPerLevel(key);
      addToStat(bonuses, key, effect, source, isIncluded);
      const isApplied = source.kind !== "level" || !isIncluded;
      if (key === "range" && isApplied) warnings.add({ key, code: "falloff" });
    } else if (!DURABILITY.test(effect.stat)) {
      addModifier(bonuses.modifiers, effect, source.name);
    }
  };
  for (const source of sources) {
    for (const text of source.fx) add(source, text);
  }
  return bonuses;
}

/** Modyfikatory z procentami połączonymi w jeden; te, które się znoszą, odpadają. */
export function combinedModifiers({ modifiers }: Bonuses, multiply: boolean): Modifier[] {
  const combined = [...modifiers.values()].map(({ percents, ...modifier }): Modifier => {
    const pct = roundTo2(totalPercent(percents, multiply));
    const flat = roundTo2(modifier.flat);
    return { ...modifier, pct, flat, good: isBetter(LOWER_FX.test(modifier.stat), pct || flat) };
  });
  return combined.filter(({ pct, flat }) => pct || flat);
}

/** Wytrzymałość w strzałach przy szybszym albo wolniejszym zużyciu. */
export const shotsWithBurn = (shots: number, burnRates: number[], multiply: boolean): number =>
  Math.floor(shots / Math.max(percentFactor(burnRates, multiply), 0.01));
