// Tabela części: HP, strzały i czas dla wybranej broni. Wiersz i część modelu to jedno.
import { isUnbreakable, outlasts, roleOf, rows, unbreakable, type PartRole } from "../../game/machine-parts";
import type { Enemy, EnemyPart } from "../../game/machine-types";
import type { Gun } from "../../game/time-to-kill";
import { esc } from "../../shared/dom";
import { gun, killCells } from "../../shared/encounters/weapon-picker";
import { fmt } from "../../shared/format";
import { partList, partName, swatch, toneOf } from "./part-name";
import { t } from "./texts";

export const partHp = (hp: number | undefined): string => hp !== undefined && isUnbreakable(hp) ? "∞" : fmt(hp);

function roleTag(role: PartRole, { k }: EnemyPart): string {
  if (role === "crit") return `<span class="arc-tag crit">${t("arc.crit")}</span>`;
  // część, która nazywa się „słaby punkt”, nie potrzebuje znacznika
  if (role === "weak" && k !== "Weakpoint") return `<span class="arc-tag weak">${t("arc.weak")}</span>`;
  return "";
}

/** Dlaczego ta część nie pęknie; przy maszynie nie do zniszczenia wiadomo to z nagłówka. */
function toughNote(enemy: Enemy, part: EnemyPart, role: PartRole): string {
  if (unbreakable(enemy)) return "";
  if (part.ind) return t("arc.ind");
  return outlasts(enemy, part) && role !== "body" ? t("arc.tough") : "";
}

function partNotes(enemy: Enemy, part: EnemyPart, role: PartRole): string {
  const broken = part.breaks?.map(index => enemy.parts[index]) ?? [];
  const breaks = broken.length ? t("arc.breaks", { list: esc(partList(broken)) }) : "";
  const notes = [roleTag(role, part), breaks, toughNote(enemy, part, role)].filter(Boolean).join(" ");
  return notes ? `<div class="arc-n">${notes}</div>` : "";
}

function partRow(enemy: Enemy, index: number, picked: Gun | null): string {
  const part = enemy.parts[index];
  const role = roleOf(enemy, part);
  const [shots, time] = killCells(part, picked);
  const count = part.n > 1 ? ` <span class="arc-x">${part.n}×</span>` : "";
  const label = `<span><span class="nm">${esc(partName(part))}</span>${count}</span>`;
  const button = `<button class="arc-p" data-pick="${index}" aria-pressed="false"${part.nogeo ? " disabled" : ""}>`
    + `${swatch(toneOf(role))}${label}</button>`;
  return `<tr data-part="${index}" class="${role}">
    <td>${button}${partNotes(enemy, part, role)}</td>
    <td class="num"><b>${partHp(part.hp)}</b></td><td class="num k-n">${shots}</td><td class="num k-s">${time}</td></tr>`;
}

export function partsTable(enemy: Enemy): string {
  const picked = gun();
  const head = `<th>${t("arc.th.part")}</th>`
    + [t("arc.th.hp"), t("arc.th.shots"), t("arc.th.time")].map(label => `<th class="num">${label}</th>`).join("");
  const body = rows(enemy).map(index => partRow(enemy, index, picked)).join("");
  return `<div class="tblwrap"><table class="arc-t"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}
