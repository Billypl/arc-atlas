/* ---------- panel: tabela statystyk i uwagi do liczb ---------- */
import type { Alt, Result, StatKey, StatRow, Warn } from "../../game/weapon-stats/compute";
import { esc } from "../../shared/common";
import { formatStat, statLabel, unitOf, warningMark, warningText } from "../../shared/stat-text";
import { changeTone, differs, signed, tone } from "./change";
import { t } from "./texts";

/** Statystyki obrażeń w czasie mają osobną tabelę. */
const TIME_KEYS = new Set<StatKey>(["dps", "sustained", "magdamage"]);

const note = (text: string): string => text ? ` <span class="lo-nn">${esc(text)}</span>` : "";

const struck = (value: number, unit: string): string => `<s class="lo-was">${formatStat(value, unit)}</s>`;

function altHtml(alt: Alt, unit: string): string {
  const base = differs(alt.base, alt.value) ? struck(alt.base, unit) + " " : "";
  return `<span class="lo-alt">${base}<b>${formatStat(alt.value, unit)}</b>${note(alt.note)}</span>`;
}

const round2 = (value: number): number => Math.round(value * 100) / 100;

/** Zmiana względem stanu przed podglądem; pusty tekst: bez zmiany. */
function changeHtml(row: StatRow, before: Result | null): string {
  const was = before?.rows.find(({ key }) => key === row.key)?.value;
  if (row.value == null || was == null || !differs(was, row.value)) return "";
  const delta = row.value - was;
  return `<span class="lo-d ${changeTone(row.key, delta)}">${signed(round2(delta))}</span>`;
}

function valueHtml(row: StatRow, value: number, infos: string, before: Result | null): string {
  const unit = unitOf(row);
  const isModified = row.base != null && differs(row.base, value);
  const base = isModified ? struck(row.base!, unit) : "";
  const current = `<b class="lo-v ${isModified ? tone(row.good) : ""}">${formatStat(value, unit)}</b>`;
  const change = changeHtml(row, before);
  const alts = row.alts.map(alt => altHtml(alt, unit)).join("");
  const content = base + current + note(row.note) + change + infos + alts;
  return `<dd class="${change ? "lo-chg" : ""}" title="${esc(row.by.join(", "))}">${content}</dd>`;
}

function rowHtml(row: StatRow, shown: Result, before: Result | null): string {
  const own = shown.warns.filter(warning => warning.key === row.key);
  const warnings = own.filter(warning => !warning.info);
  const infoTexts = own.filter(warning => warning.info).map(warning => esc(warningText(warning)));
  const infos = infoTexts.length ? `<small class="lo-n">${infoTexts.join(" · ")}</small>` : "";
  const label = `<dt>${statLabel(row.key, hasProjectiles(shown))}${warningMark(warnings)}</dt>`;
  if (row.value == null) return `${label}<dd><span class="lo-txt">${esc(row.text || "—")}</span>${infos}</dd>`;
  return label + valueHtml(row, row.value, infos, before);
}

const hasProjectiles = (stats: Result): boolean => stats.rows.some(({ key }) => key === "projectiles");

/** Co jest założeniem albo czego wiki nie podaje. */
function warningList(shown: Result): string {
  const warnings = shown.warns.filter(warning => !warning.info);
  if (!warnings.length) return "";
  const item = (warning: Warn): string => {
    const label = warning.key ? `<b>${statLabel(warning.key, hasProjectiles(shown))}:</b> ` : "";
    return `<li><span class="lo-w" aria-hidden="true">⚠</span> ${label}${esc(warningText(warning))}</li>`;
  };
  return `<ul class="lo-warns" aria-label="${esc(t("lo.warns"))}">${warnings.map(item).join("")}</ul>`;
}

/** `before`: statystyki sprzed podglądu, do pokazania zmian; null: bez podglądu. */
export function statsHtml(shown: Result, before: Result | null): string {
  const table = (rows: StatRow[]): string =>
    `<dl class="lo-stats">${rows.map(row => rowHtml(row, shown, before)).join("")}</dl>`;
  const main = shown.rows.filter(({ key }) => !TIME_KEYS.has(key));
  const time = shown.rows.filter(({ key }) => TIME_KEYS.has(key));
  const timeHtml = time.length ? `<h3 class="lo-h3">${t("lo.time")}</h3>${table(time)}` : "";
  return table(main) + timeHtml + warningList(shown);
}
