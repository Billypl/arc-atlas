/* ---------- stałe teksty strony: nagłówek, stopka, przyciski ---------- */
import type { Data } from "../game/types";
import { getLang, numLocale, t, tn } from "../shared/i18n";
import { paintTexts } from "../shared/i18n/paint";
import { getDisplay } from "../shared/settings/display";
import { isLight } from "../shared/settings/theme";
import { renderBase } from "../features/drawers/base";
import { renderFilters } from "../features/drawers/filters";
import { $, $opt, all, esc } from "../shared/dom";
import { icon } from "../shared/icons";
import { idx } from "../shared/view";

type TextKey = Parameters<typeof t>[0];

/** Przycisk motywu pokazuje motyw, na który przełącza (słońce w ciemnym, księżyc w jasnym). */
export function paintTheme(): void {
  const button = $("#thm");
  const light = isLight();
  const label = light ? t("theme.toDark") : t("theme.toLight");
  button.innerHTML = `${icon(light ? "moon" : "sun", 16)}<span class="lbl">${label}</span>`;
  button.setAttribute("aria-label", t("theme.aria"));
  button.setAttribute("aria-pressed", String(light));
}

/** Teksty i stan przycisków w bieżącym języku; działa też przed wczytaniem danych. */
export function applyStatic(): void {
  document.documentElement.lang = getLang();
  paintTexts(key => t(key as TextKey));
  for (const b of all("[data-lang]")) b.setAttribute("aria-pressed", String(b.dataset.lang === getLang()));
  for (const b of all("[data-display]")) b.setAttribute("aria-pressed", String(b.dataset.display === getDisplay()));
  paintTheme();
}

function footer(data: Data): string {
  return t("foot", {
    source: `<a href="${esc(data.source)}" target="_blank" rel="noopener">ARC Raiders Wiki</a>`,
    items: tn("foot.items", idx.NAMES.length),
    recipes: tn("foot.recipes", data.recipes.length),
    recycle: tn("foot.recycle", data.recycle.length),
    fetched: esc(data.fetched),
  });
}

/** „2026-11-26 16:25 UTC” → „26 Nov 2026” / „26 lis 2026”; inny zapis zostaje bez zmian. */
function dataDate(text: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (!match) return text;
  const [year, month, day] = match.slice(1).map(Number);
  const format = new Intl.DateTimeFormat(numLocale(), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  return format.format(new Date(Date.UTC(year, month - 1, day)));
}

export function renderDrawers(): void {
  renderFilters();
  renderBase();
}

export function renderChrome(): void {
  applyStatic();
  $("#stamp").textContent = t("stamp", { date: dataDate(idx.D.fetched) });
  const foot = $opt("#foot");
  if (foot) foot.innerHTML = `<p>${footer(idx.D)}</p>`;
  renderDrawers();
}
