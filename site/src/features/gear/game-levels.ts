/* ---------- wartości z plików gry na kolejnych poziomach broni ---------- */
import { computeStats } from "../../game/weapon-stats/compute";
import type { Result, StatKey } from "../../game/weapon-stats/stats";
import type { GameInfo, GameLvKey } from "../../game/types";
import type { Weapon } from "../../game/weapon";
import { esc } from "../../shared/dom";
import { fmt } from "../../shared/format";
import { tableRow, type LevelColumn } from "./section";
import { t } from "./texts";

interface LevelValue {
  key: GameLvKey;
  /** ta sama statystyka na wiki, do porównania */
  stat?: StatKey;
  format: (value: number) => string;
}

const times = (value: number): string => `×${fmt(value)}`;

/** Przesunięcie względem wartości bazowej (poziom II), bez bazy w plikach. */
const offset = (unit: string) => (value: number): string => {
  if (!value) return "0";
  return `${value > 0 ? "+" : "−"}${fmt(Math.abs(value))} ${unit}`;
};

const VALUES: LevelValue[] = [
  { key: "rpm", stat: "firerate", format: fmt },
  { key: "mag", stat: "magsize", format: fmt },
  { key: "reload", stat: "reloadtime", format: value => `${fmt(value)} s` },
  { key: "hrecoil", format: times },
  { key: "dispGain", format: times },
  { key: "dispMax", format: times },
  { key: "dispRec", format: fmt },
  { key: "cooldown", format: offset("s") },
  { key: "velocity", format: offset("m/s") },
];

// Mnożenie w tej kolejności: jedno ×100000 zaokrągla 0,1945% w górę i pokazuje 0,2% zamiast 0,19%.
const percent = (value: number): string => fmt(Math.round(value * 100 * 1000) / 1000) + "%";

function estimatedMark({ burnEstimated }: GameInfo): string {
  return burnEstimated ? `<span class="gmiss" title="${esc(t("gear.game.burnEstimated"))}">~</span>` : "";
}

/** Zużycie paska na strzał, gdy broń ma jeden poziom. */
export const burnText = (game: GameInfo): string => game.burn?.length ? percent(game.burn[0]) + estimatedMark(game) : "";

function row(columns: LevelColumn[], label: string, contents: string[]): string {
  const cells = columns.map(({ current }, i) => `<td class="num${current}">${contents[i]}</td>`);
  return tableRow(label, cells.join(""));
}

function burnRow(columns: LevelColumn[], game: GameInfo): string {
  const { burn } = game;
  if (!burn?.length) return "";
  const cells = columns.map(({ level }) => {
    const value = burn[level - 1];
    return value == null ? "—" : percent(value);
  });
  return row(columns, t("gear.game.burn") + estimatedMark(game), cells);
}

/** Gwiazdka z wartością wiki (to, co liczy panel obok), gdy wyraźnie różni się od gry. */
function wikiMark(value: number, wiki: number | null | undefined): string {
  if (wiki == null) return "";
  const tolerance = Math.max(0.05, Math.abs(value) * 0.01);
  if (Math.abs(wiki - value) <= tolerance) return "";
  return `<span class="lo-w" title="${esc(t("gear.game.wiki", { x: fmt(wiki) }))}">*</span>`;
}

/** Kolumna razem ze statystykami z wiki na tym poziomie. */
interface ComparedColumn extends LevelColumn {
  wiki: Result;
}

function valueRow(columns: ComparedColumn[], game: GameInfo, { key, stat, format }: LevelValue): string {
  const values = game.lv?.[key];
  if (!values?.length) return "";
  const cells = columns.map(column => {
    const value = values[column.level - 1];
    if (value == null) return "—";
    return format(value) + wikiMark(value, column.wiki.rows.find(found => found.key === stat)?.base);
  });
  return row(columns, t(`gear.game.lv.${key}`), cells);
}

/** Tabela poziomów; pusta, gdy broń ma jeden poziom albo gra nie podaje wartości poziomów. */
export function gameLevelTable(weapon: Weapon, game: GameInfo, columns: LevelColumn[]): string {
  const { info, levels } = weapon;
  if (!columns.length || !info) return "";
  const compared = columns.map(column => ({ ...column, wiki: computeStats(info, column.level, levels, []) }));
  const rows = burnRow(columns, game) + VALUES.map(value => valueRow(compared, game, value)).join("");
  if (!rows) return "";
  const head = columns.map(({ label, current }) => `<th class="num${current}">${label}</th>`).join("");
  const table = `<table class="gtiers"><thead><tr><th>${t("gear.up.level")}</th>${head}</tr></thead><tbody>${rows}</tbody></table>`;
  return `<div class="tblwrap">${table}</div>
    <p class="sub">${t("gear.game.lvNote")}</p>`;
}
