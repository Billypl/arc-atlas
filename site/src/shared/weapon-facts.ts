/* ---------- wiersz „Statystyki” pod nazwą broni ---------- */
// Wartości z wiki na tym poziomie, bez dodatków.
import { computeStats } from "../game/weapon-stats/compute";
import type { Result, StatKey, StatRow } from "../game/weapon-stats/stats";
import { weaponOf } from "../game/weapon";
import "./weapon-facts.css";
import { esc } from "./dom";
import { typeOf } from "./items";
import { formatStat, statLabel, unitOf, warningMark } from "./stat-text";
import { idx } from "./view";

const SHOWN: StatKey[] = ["damage", "dps", "firerate", "magsize", "reloadtime", "range", "headshotmultiplier", "durability"];

const findRow = (stats: Result, key: StatKey): StatRow | undefined => stats.rows.find(row => row.key === key);

const hasContent = (row: StatRow | undefined): row is StatRow =>
  !!row && (row.value != null || (!!row.text && row.text !== "?"));

/** Śrut: obrażenia strzału (pociski × obrażenia pocisku); inaczej null. */
function shotDamage(stats: Result, damage: number): string | null {
  const projectiles = findRow(stats, "projectiles")?.value;
  const shot = findRow(stats, "shotdamage")?.value;
  if (projectiles == null || shot == null) return null;
  const formula = `(${formatStat(projectiles, "")}×${formatStat(damage, "")})`;
  return `${formatStat(shot, "")} <span class="m">${formula}</span>`;
}

function valueHtml(stats: Result, row: StatRow): string {
  if (row.value == null) return esc(row.text);
  const shot = row.key === "damage" ? shotDamage(stats, row.value) : null;
  return shot ?? formatStat(row.value, unitOf(row));
}

function factHtml(stats: Result, row: StatRow): string {
  const warnings = stats.warns.filter(warning => warning.key === row.key && !warning.info);
  const label = `<span class="m">${statLabel(row.key)}</span>`;
  return `<span class="wst">${label} <b>${valueHtml(stats, row)}</b>${warningMark(warnings)}</span>`;
}

export function weaponFacts(name: string): string {
  if (typeOf(name) !== "Weapon") return "";
  const { info, level, levels } = weaponOf(idx, name);
  if (!info) return "";
  const stats = computeStats(info, level, levels, []);
  const facts = SHOWN.map(key => findRow(stats, key)).filter(hasContent).map(row => factHtml(stats, row));
  const about = [info.type, info.ammo, info.mode].filter(Boolean).map(esc);
  const aboutLine = about.length ? `<div class="m">${about.join(" · ")}</div>` : "";
  return `<div class="wsts">${facts.join("")}</div>${aboutLine}`;
}
