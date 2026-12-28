/* ---------- panel: modyfikatory bez wartości bazowej ---------- */
// Odrzut, prędkość pocisku…: wiki nie podaje ich bazy, więc pokazujemy sumę z poziomu, modów i amplifikacji.
import type { Modifier, Other, Result } from "../../game/weapon-stats/compute";
import { esc } from "../../shared/common";
import { signed, tone } from "./change";
import { t } from "./texts";

const byStat = (stats: Result): Map<string, Modifier> =>
  new Map(stats.mods.map(modifier => [modifier.stat.toLowerCase(), modifier]));

function amount({ pct, flat, unit }: Modifier): string {
  const parts = [pct ? signed(pct, "%") : "", flat ? signed(flat, unit) : ""];
  return parts.filter(Boolean).join(" ");
}

const sources = (by: string[]): string => `title="${esc(by.join(", "))}"`;

function goneChip(modifier: Modifier): string {
  return `<li class="fx gone" ${sources(modifier.by)}><s><b>${amount(modifier)}</b> ${esc(modifier.stat)}</s></li>`;
}

function modifierChip(modifier: Modifier, isChanged: boolean): string {
  const marker = `<span class="fxm" aria-hidden="true"></span>`;
  const changed = isChanged ? " lo-chg" : "";
  const text = `<b>${amount(modifier)}</b> ${esc(modifier.stat)}`;
  return `<li class="fx ${tone(modifier.good)}${changed}" ${sources(modifier.by)}>${marker}${text}</li>`;
}

/** Efekt, którego nie da się zamienić na liczbę: jako tekst, żeby nic nie znikało. */
function textChip(effect: Other, isChanged: boolean): string {
  return `<li class="fx${isChanged ? " lo-chg" : ""}" ${sources(effect.by)}>${esc(effect.text)}</li>`;
}

const isSame = (a: Modifier | undefined, b: Modifier): boolean => a?.pct === b.pct && a.flat === b.flat;

function modifierChips(shown: Result, before: Result | null): string[] {
  const current = byStat(shown);
  const previous = before ? byStat(before) : null;
  const chips = [...current].map(([stat, modifier]) =>
    modifierChip(modifier, !!previous && !isSame(previous.get(stat), modifier)));
  const gone = [...previous ?? []].filter(([stat]) => !current.has(stat));
  return [...chips, ...gone.map(([, modifier]) => goneChip(modifier))];
}

function textChips(shown: Result, before: Result | null): string[] {
  const previous = before && new Set(before.other.map(({ text }) => text));
  return shown.other.map(effect => textChip(effect, !!previous && !previous.has(effect.text)));
}

export function modifiersHtml(shown: Result, before: Result | null): string {
  const chips = [...modifierChips(shown, before), ...textChips(shown, before)];
  if (!chips.length) return "";
  return `<h3 class="lo-h3">${t("lo.modifiers")}</h3><ul class="fxs lo-mods">${chips.join("")}</ul>`;
}
