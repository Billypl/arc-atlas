/* ---------- broń: ulepszenia I → IV (V) ---------- */
// Co daje każdy poziom (statystyki z wiki i bonusy z ulepszeń), ile kosztuje ulepszenie z poprzedniego i naprawa.
// „Dodaj” wrzuca broń na tym poziomie do Listy; Lista sama rozpisuje poprzednie poziomy.
import { computeStats } from "../../game/weapon-stats/compute";
import type { Result, StatKey, StatRow } from "../../game/weapon-stats/stats";
import { weaponBase } from "../../game/items";
import type { Qty, WeaponInfo } from "../../game/types";
import { slug } from "../../game/names";
import type { Weapon } from "../../game/weapon";
import { esc } from "../../shared/dom";
import { fmt } from "../../shared/format";
import { link } from "../../shared/links";
import { fxList } from "../../shared/effects";
import { icon } from "../../shared/icons";
import { formatStat, statLabel, unitOf } from "../../shared/stat-text";
import { idx } from "../../shared/view";
import { changeTone, differs } from "./change";
import { levelColumns, section, tableRow, type LevelColumn } from "./section";
import { t } from "./texts";

/** Poziom broni z obliczonymi statystykami. */
interface Level extends LevelColumn {
  stats: Result;
}

const COMPARED: StatKey[] = ["shotdamage", "damage", "dps", "firerate", "magsize", "reloadtime", "durability"];
/** Pasek ma zawsze 100 pkt: ulepszenia zmniejszają zużycie na strzał (pliki gry), a nie wydłużają pasek. */
const BAR_POINTS = 100;
const LEVEL_V = 5;

const findRow = (level: Level, key: StatKey): StatRow | undefined => level.stats.rows.find(row => row.key === key);

/* ---------- statystyki ---------- */

/** Gwiazdka przy wartości, której wiki nie podaje dla tego poziomu. */
function estimateMark(level: Level, key: StatKey): string {
  const isEstimate = level.stats.warns.some(({ key: of, code }) => of === key && (code === "durEstimate" || code === "levelV"));
  if (!isEstimate) return "";
  const why = key === "durability" && level.level < LEVEL_V ? "warn.durEstimate" : "warn.levelV";
  return `<span class="lo-w" title="${esc(t(why))}">*</span>`;
}

function statCell(level: Level, previous: Level | undefined, key: StatKey): string {
  const row = findRow(level, key);
  if (!row || row.value == null) return `<td class="num gnone">${esc(row?.text || "—")}</td>`;
  const before = previous && findRow(previous, key)?.value;
  const color = before != null && differs(before, row.value) ? changeTone(key, row.value - before) : "";
  const value = `<span class="gv ${color}">${formatStat(row.value, unitOf(row))}</span>`;
  return `<td class="num${level.current}">${value}${estimateMark(level, key)}</td>`;
}

/** Tylko to, co zmienia się między poziomami (reszta jest w panelu obok). */
function changesWithLevel(levels: Level[], key: StatKey): boolean {
  const rows = levels.map(level => findRow(level, key));
  const hasNumber = rows.some(row => row?.value != null);
  return hasNumber && new Set(rows.map(row => row?.value ?? row?.text)).size > 1;
}

function statRows(levels: Level[]): string {
  const changing = COMPARED.filter(key => changesWithLevel(levels, key));
  // obrażenia jednego pocisku nic nie dodają, gdy są już obrażenia całego strzału
  const keys = changing.filter(key => key !== "damage" || !changing.includes("shotdamage"));
  const rows = keys.map(key => {
    const cells = levels.map((level, i) => statCell(level, levels[i - 1], key));
    return tableRow(statLabel(key), cells.join(""));
  });
  return rows.join("");
}

/* ---------- bonusy, koszt i naprawa ---------- */

const materials = (items: Qty[]): string =>
  `<ul class="gup-l">${items.map(([name, qty]) => `<li><span class="nw">${fmt(qty)}× ${link(name)}</span></li>`).join("")}</ul>`;

function perks(level: Level, info: WeaponInfo): string {
  if (level.level === 1) return `<span class="note">${t("gear.up.base")}</span>`;
  if (level.level >= LEVEL_V) return `<span>${t("gear.up.v")}</span>`;
  return fxList(info.perks?.[String(level.level)] || []) || "—";
}

/** Koszt ulepszenia bez samej broni z poprzedniego poziomu. */
function cost(level: Level, base: string): string {
  const recipe = idx.byOut.get(level.name)?.[0];
  if (!recipe) return `<span class="note">${t("gear.up.noRecipe")}</span>`;
  const items = recipe.in.filter(([name]) => weaponBase(name) !== base || name === level.name);
  return `${materials(items)}<span class="m">${esc(recipe.stations.join(", "))}</span>`;
}

/** Ile to mniej więcej strzałów; pusty tekst, gdy nie da się policzyć. */
function repairedShots(level: Level, durability: string): string {
  const points = parseFloat(durability.replace(/[^\d.]/g, ""));
  const shots = findRow(level, "durability")?.value;
  if (!Number.isFinite(points) || shots == null || level.level >= LEVEL_V) return "";
  const repaired = fmt(Math.round(points / BAR_POINTS * shots));
  return ` <span class="m" title="${esc(t("gear.up.repairNote"))}">(≈${repaired} ${t("lo.shots")})</span>`;
}

function repair(level: Level, { info, base }: Weapon): string {
  const roman = level.name.slice(base.length + 1) || "I";
  const data = info?.repair?.[roman];
  if (!data) return "—";
  const points = `<span class="m">${esc(data.dur)} ${t("gear.up.pts")}</span>`;
  return materials(data.in) + points + repairedShots(level, data.dur);
}

function addButton({ name }: Level): string {
  if (!idx.byOut.has(name)) return "";
  const label = `${icon("plus", 12)}<span>${t("gear.up.add")}</span>`;
  return `<button type="button" class="btn sm" data-addlv="${esc(name)}">${label}</button>`;
}

/* ---------- tabela ---------- */

function headCell({ name, label, current }: Level): string {
  const aria = current ? ` aria-current="true"` : "";
  return `<th class="num${current}"${aria}><a href="#${slug(name)}">${label}</a></th>`;
}

function textRow(levels: Level[], label: string, cell: (level: Level) => string, rowClass = "gup-t"): string {
  const cells = levels.map(level => `<td class="${level.current.trim()}">${cell(level)}</td>`);
  return `<tr class="${rowClass}"><th scope="row">${label}</th>${cells.join("")}</tr>`;
}

export function upgradesSection(weapon: Weapon, names: string[]): string {
  const { info } = weapon;
  if (names.length < 2 || !info) return "";
  const levels = levelColumns(weapon, names).map((column): Level =>
    ({ ...column, stats: computeStats(info, column.level, weapon.levels, []) }));
  const rows = [
    statRows(levels),
    textRow(levels, t("gear.up.perks"), level => perks(level, info)),
    textRow(levels, t("gear.up.cost"), level => cost(level, weapon.base)),
    textRow(levels, t("gear.up.repair"), level => repair(level, weapon)),
    textRow(levels, "", addButton, ""),
  ];
  const head = `<tr><th>${t("gear.up.level")}</th>${levels.map(headCell).join("")}</tr>`;
  return section("g-up", t("gear.up"), `<p class="sub">${t("gear.up.sub")}</p>
    <div class="tblwrap"><table class="gtiers gup"><thead>${head}</thead>
    <tbody>${rows.join("")}</tbody></table></div>`);
}
