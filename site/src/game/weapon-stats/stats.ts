// Słownik statystyk broni i kształt wyniku computeStats().

export const STAT_KEYS = [
  "damage",
  "projectiles",
  "shotdamage",
  "firerate",
  "magsize",
  "reloadtime",
  "range",
  "headshotmultiplier",
  "durability",
  "stability",
  "agility",
  "stealth",
  "weight",
  "dps",
  "sustained",
  "magdamage",
] as const;
export type StatKey = (typeof STAT_KEYS)[number];

/** Statystyki, w których mniej znaczy lepiej (kolor zmiany). */
export const LOWER_KEYS = new Set<StatKey>(["reloadtime", "weight"]);

/** Efekty w brzmieniu wiki, w których mniej znaczy lepiej (odrzut, rozrzut, hałas, czasy). */
export const LOWER_FX = /recoil|dispersion|noise|burn rate|equip time|recovery|reload time|bolt action time|cooldown/i;

/** Źródło efektów: bonus z poziomu, mod albo amplifikacja. */
export interface Source {
  name: string;
  kind: "level" | "mod" | "amp";
  fx: string[];
}

export type WarnCode =
  | "levelV"
  | "unit"
  | "rpmTable"
  | "rpmGame"
  | "pellets"
  | "missingLevel"
  | "levelMismatch"
  | "perRound"
  | "loadedAssume"
  | "loadedNoModel"
  | "falloff"
  | "derived"
  | "control"
  | "pctOver"
  | "durEstimate"
  | "durV"
  | "burst"
  | "allHit";

/** Ostrzeżenie (albo, z `info`, dopisek) do statystyki `key` lub całości (key null). Tekst robi UI z `code`. */
export interface Warn {
  key: StatKey | null;
  code: WarnCode;
  args?: Record<string, string | number>;
  info?: boolean;
}

/** Inny wariant statystyki (Dolabra: ADS obok hipfire). */
export interface Alt {
  note: string;
  base: number;
  value: number;
}

export interface StatRow {
  key: StatKey;
  /** wartość bez modów i amplifikacji (z bonusem poziomu) */
  base: number | null;
  /** po wszystkich źródłach */
  value: number | null;
  unit: string;
  /** tekst z wiki, gdy nie da się liczyć, albo zakres przy brakującym poziomie */
  text: string | null;
  /** dopisek z wiki („Hipfire”, „200 Rpm in Hip fire”) */
  note: string;
  /** inne warianty tej statystyki, liczone tak samo */
  alts: Alt[];
  /** zmiana jest lepsza dla gracza (null: bez zmiany) */
  good: boolean | null;
  /** źródła, które zmieniły wartość */
  by: string[];
}

/** Efekt na coś, czego wartości bazowej wiki nie podaje (odrzut, prędkość pocisku…). */
export interface Modifier {
  stat: string;
  pct: number;
  flat: number;
  unit: string;
  good: boolean | null;
  by: string[];
}

/** Efekt, którego nie da się przeliczyć: zostaje jako tekst. */
export interface Other {
  text: string;
  by: string[];
}

export interface Result {
  rows: StatRow[];
  mods: Modifier[];
  other: Other[];
  warns: Warn[];
}

/** Ostrzeżenia w kolejności pojawiania się, każde raz na statystykę. */
export class Warnings {
  readonly list: Warn[] = [];

  add(warn: Warn): void {
    const isKnown = this.list.some(({ code, key }) => code === warn.code && key === warn.key);
    if (!isKnown) this.list.push(warn);
  }
}
