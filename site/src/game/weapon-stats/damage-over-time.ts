// Obrażenia w czasie: DPS (bez przeładowania), ciągły DPS (z przeładowaniem) i obrażenia całego magazynka.
import type { WeaponInfo } from "../types";
import { numberRow, rowOf } from "./rows";
import type { StatKey, StatRow, Warnings } from "./stats";

type Column = "base" | "value";

const roundTo1 = (value: number): number => Math.round(value * 10) / 10;

export function damageOverTime(info: WeaponInfo, rows: StatRow[], warnings: Warnings): StatRow[] {
  const shot = rowOf(rows, "shotdamage") ?? rowOf(rows, "damage");
  const rate = rowOf(rows, "firerate");
  if (shot?.value == null || rate?.value == null || rate.unit !== " RPM" || rate.value <= 0) return [];
  const magazine = rowOf(rows, "magsize");
  const reload = rowOf(rows, "reloadtime");
  const by = [...new Set([shot, rate, magazine, reload].flatMap(row => row?.by ?? []))];

  const added: StatRow[] = [];
  const add = (key: StatKey, compute: (column: Column) => number): void => {
    const base = compute("base");
    const value = compute("value");
    if (!Number.isFinite(base) || !Number.isFinite(value)) return;
    added.push(numberRow({ key, base: roundTo1(base), value: roundTo1(value), by }));
  };
  add("dps", column => shot[column]! * rate[column]! / 60);
  if (magazine?.value != null) {
    const ofMagazine = (column: Column): number => shot[column]! * magazine[column]!;
    add("magdamage", ofMagazine);
    if (reload?.value != null) {
      const emptying = (column: Column): number => magazine[column]! / (rate[column]! / 60);
      add("sustained", column => ofMagazine(column) / (emptying(column) + reload[column]!));
    }
  }
  if (/burst/i.test(info.mode || "")) warnings.add({ key: "dps", code: "burst" });
  if ((rowOf(rows, "projectiles")?.value ?? 1) > 1) warnings.add({ key: "dps", code: "allHit", info: true });
  return added;
}
