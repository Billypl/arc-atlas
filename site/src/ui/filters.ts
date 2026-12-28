/* ---------- category filters (drawer) ---------- */
// Przedmioty bez żadnego powiązania są tylko w wyszukiwarce; ich filtr to LONE_KEY w zbiorze `hidden`.
import { t, tn } from "../shared/i18n";
import { LONE_KEY, hidden, saveHidden } from "../shared/settings/options";
import { render } from "../shared/page";
import { $, $opt, descMemo, esc, typeOf } from "../shared/common";
import { bindDrawer, openDrawer } from "../shared/drawer";
import { icon } from "../shared/icons";
import { idx } from "../shared/view";

/** Wszystkie klucze filtrów: kategorie przedmiotów i „bez craftingu i recyklingu”. */
export const filterKeys = (): string[] => [LONE_KEY, ...new Set(idx.NAMES.map(typeOf))];
export const allHidden = (): boolean => filterKeys().every(k => hidden.has(k));

const chip = (key: string, label: string, count: number, title = ""): string => {
  const on = !hidden.has(key);
  return `<li><button class="chip" data-type="${esc(key)}" aria-pressed="${on}"${title ? ` title="${esc(title)}"` : ""}><span class="box" aria-hidden="true">${on ? icon("check", 12) : ""}</span><span class="cn">${label}</span><span class="cc">${count}</span></button></li>`;
};

export function renderFilters(): void {
  const counts = new Map<string, number>();
  for (const n of idx.NAMES) counts.set(typeOf(n), (counts.get(typeOf(n)) || 0) + 1);
  const types = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const shownN = filterKeys().filter(k => !hidden.has(k)).length, total = counts.size + 1;
  $("#fbody").innerHTML = `<p class="note">${t("filters.note")}</p>
    <div class="bptools"><span class="fstate">${hidden.size ? tn("filters.shownOf", shownN, { total }) : t("filters.allShown")}</span>
      <button class="btn sm" id="freset"${hidden.size ? "" : " disabled"}>${t("filters.showAll")}</button><button class="btn sm" id="fnone"${shownN ? "" : " disabled"}>${t("filters.hideAll")}</button></div>
    <section class="dgrp" aria-labelledby="fcat-h"><h3 id="fcat-h">${t("filters.cats")}</h3>
      <ul class="chips">${types.map(([ty, c]) => chip(ty, ty === "Other" ? t("filters.other") : esc(ty), c)).join("")}</ul></section>
    <section class="dgrp" aria-labelledby="flone-h"><h3 id="flone-h">${t("filters.searchOnly")}</h3>
      <ul class="chips">${chip(LONE_KEY, t("filters.lone"), idx.LONE.size, t("filters.lone.title"))}</ul></section>`;
  $("#fcount").textContent = hidden.size ? tn("filters.hiddenCount", hidden.size) : "";
}

export function filtersChanged(focusSel?: string): void {
  saveHidden(); descMemo.clear(); renderFilters(); render();
  const el = focusSel ? $opt(`#fbody ${focusSel}`) : null; if (el) el.focus();
}
export const showAllCategories = (): void => { hidden.clear(); filtersChanged(); };

export function bindFilters(): void {
  bindDrawer("#fdrawer");
  $("#fbtn").onclick = e => openDrawer("#fdrawer", e.currentTarget as HTMLElement);
  $("#fbody").addEventListener("click", e => {
    const target = e.target as Element;
    const b = target.closest<HTMLElement>("[data-type]");
    if (b) { const ty = b.dataset.type!; if (hidden.has(ty)) hidden.delete(ty); else hidden.add(ty); return filtersChanged(`[data-type="${CSS.escape(ty)}"]`); }
    if (target.closest("#freset")) { hidden.clear(); filtersChanged("#fnone"); }
    else if (target.closest("#fnone")) { for (const k of filterKeys()) hidden.add(k); filtersChanged("#freset"); }
  });
}
