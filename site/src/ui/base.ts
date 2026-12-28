/* ---------- my base: stations and blueprints (drawer) ---------- */
import { t } from "../shared/i18n";
import { BASE, BASE_BP, saveBase } from "../shared/settings/base";
import { render } from "../shared/page";
import { $, $opt, esc } from "../shared/common";
import { bindDrawer, openDrawer } from "../shared/drawer";
import { icon } from "../shared/icons";
import { V, idx } from "../shared/view";

// Przełącznik w panelach (drzewo, Lista): włącza bazę; przy pierwszym włączeniu, gdy nic nie jest ustawione, otwiera szufladę.
export const baseToggle = (): string => `<label class="ctl" for="baseon" title="${esc(t("base.toggle.title"))}"><input type="checkbox" id="baseon" ${BASE.on ? "checked" : ""}> ${t("base.toggle")}</label><button class="btn sm" data-openbase>${t("base.setup")}</button>`;
export function bindBaseToggle(): void {
  const c = $opt<HTMLInputElement>("#baseon"); if (c) c.onchange = () => setBaseOn(c.checked, c);
  $("#panel").querySelectorAll<HTMLElement>("[data-openbase]").forEach(b => b.onclick = () => openBase(b));
}
function setBaseOn(on: boolean, from: HTMLElement | null): void {
  BASE.on = on; saveBase(); renderBase(); render();
  if (on && !Object.keys(BASE.st).length && !BASE_BP.size) openBase(from);
}
export function openBase(from: HTMLElement | null): void {
  openDrawer("#bdrawer", from);
}

const chip = (b: string, outs: string[]): string => {
  const on = BASE_BP.has(b);
  return `<li><button class="chip" data-bp="${esc(b)}" aria-pressed="${on}" title="${esc(t("base.bp.unlocks", { items: outs.join(", ") }))}"><span class="box" aria-hidden="true">${on ? icon("check", 12) : ""}</span><span class="cn">${esc(b.replace(/ Blueprint$/, ""))}</span></button></li>`;
};

export function renderBase(): void {
  $("#bcount").textContent = BASE.on ? t("base.onBadge") : "";
  const sts = idx.STATIONS.map(([n, mx]) => {
    const lv = BASE.st[n] || 0;
    return `<li class="bst"><span class="bn">${esc(n)}</span><span class="seg lv" role="group" aria-label="${esc(t("base.level.aria", { st: n }))}">${Array.from({ length: mx + 1 }, (_, i) => `<button data-st="${esc(n)}" data-lv="${i}" aria-pressed="${i === lv}" ${i ? `aria-label="${esc(t("base.level.n", { n: i }))}"` : `aria-label="${esc(t("base.level.none"))}" title="${esc(t("base.level.none"))}"`}>${i}</button>`).join("")}</span></li>`;
  }).join("");
  const f = V.bpFilter.trim().toLowerCase();
  const bps = [...idx.BLUEPRINTS].filter(([b, outs]) => !f || b.toLowerCase().includes(f) || outs.some(o => o.toLowerCase().includes(f)));
  $("#bbody").innerHTML = `
    <label class="switch" for="bon"><input type="checkbox" role="switch" id="bon" ${BASE.on ? "checked" : ""}><span class="sw" aria-hidden="true"></span>
      <span class="swt"><b>${t("base.use")}</b><span class="note">${t("base.always")}</span></span></label>
    <section class="dgrp" aria-labelledby="bst-h"><h3 id="bst-h">${t("base.stations")} <span class="note">${t("base.stations.note")}</span></h3><ul class="bsts">${sts}</ul></section>
    <section class="dgrp" aria-labelledby="bbp-h"><h3 id="bbp-h">${t("base.blueprints")} <span class="note">${t("base.blueprints.count", { n: BASE_BP.size, total: idx.BLUEPRINTS.size })}</span></h3>
      <div class="bptools"><span class="field-i">${icon("search", 14)}<input class="field" id="bpq" type="search" placeholder="${esc(t("base.bpSearch"))}" value="${esc(V.bpFilter)}" aria-label="${esc(t("base.bpSearch.aria"))}"></span>
        <button class="btn sm" id="bpall"${bps.length ? "" : " disabled"}>${f ? t("base.selectShown") : t("base.selectAll")}</button><button class="btn sm" id="bpnone"${bps.length ? "" : " disabled"}>${f ? t("base.clearShown") : t("base.clearAll")}</button></div>
      ${bps.length ? `<ul class="chips">${bps.map(([b, outs]) => chip(b, outs)).join("")}</ul>` : `<p class="empty">${t("base.bp.none", { q: esc(V.bpFilter) })}</p>`}</section>`;
}

export function bindBasePanel(): void {
  const p = $("#bdrawer");
  bindDrawer("#bdrawer");
  // Po zmianie szuflada rysuje się od nowa: fokus wraca na odpowiednik klikniętego przycisku.
  const changed = (sel: string | null) => {
    saveBase(); renderBase(); render();
    const el = sel ? $opt(`#bbody ${sel}`) : null; if (el) el.focus();
  };
  $("#bbtn").onclick = e => openBase(e.currentTarget as HTMLElement);
  p.addEventListener("click", e => {
    const target = e.target as HTMLElement;
    const s = target.closest<HTMLElement>("[data-st]");
    if (s) {
      const lv = +s.dataset.lv!; if (lv) BASE.st[s.dataset.st!] = lv; else delete BASE.st[s.dataset.st!];
      return changed(`[data-st="${CSS.escape(s.dataset.st!)}"][data-lv="${lv}"]`);
    }
    const b = target.closest<HTMLElement>("[data-bp]");
    if (b) { const n = b.dataset.bp!; if (BASE_BP.has(n)) BASE_BP.delete(n); else BASE_BP.add(n); return changed(`[data-bp="${CSS.escape(n)}"]`); }
    const act = target.closest<HTMLElement>("#bpall, #bpnone");
    if (act) {
      for (const x of p.querySelectorAll<HTMLElement>("[data-bp]")) { if (act.id === "bpall") BASE_BP.add(x.dataset.bp!); else BASE_BP.delete(x.dataset.bp!); }
      changed("#" + act.id);
    }
  });
  p.addEventListener("change", e => { const el = e.target as HTMLInputElement; if (el.id === "bon") { BASE.on = el.checked; changed("#bon"); } });
  p.addEventListener("input", e => {
    const el = e.target as HTMLInputElement;
    if (el.id !== "bpq") return;
    V.bpFilter = el.value; const pos = el.selectionStart;
    renderBase(); const tq = $<HTMLInputElement>("#bpq"); tq.focus(); tq.setSelectionRange(pos, pos);
  });
}
