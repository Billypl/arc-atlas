/* ---------- Loot list: dock on the right (≥1200 px), add-to-list and its toast ---------- */
// Dok to skrót pełnej listy lootu (#list): co zbierać najpierw, cele i album materiałów. Wpisanie „mam” w albumie
// działa tak samo jak na pełnej stronie. Dok można zwinąć do wąskiej szyny po prawej (arc-dock); cała szyna jest
// przyciskiem, który go rozwija.
import { calcAdd, calcRun, type CalcState, type Raw } from "../calc/calc";
import { albumSlots, missingKinds, nextToGather } from "../calc/list";
import { clearCalc, resetHave, restoreCalc, snapCalc } from "../calc/undo";
import type { Qty } from "../data/types";
import { slug } from "../data/util";
import { t, tn } from "../i18n";
import { CALC, saveCalc, savePrevCalc } from "../state/calc";
import { dockCollapsed, setDockCollapsed } from "../state/dock";
import { opt } from "../state/options";
import { renderPanel } from "../shared/page";
import { $, $opt, esc, fmt, lack, link, recipe, stamp } from "./common";
import { icon } from "./icons";
import { shareLink } from "./share";
import { V, idx } from "./view";

/** Dodaje pozycje do Listy bez zmiany strony i pokazuje komunikat z linkiem do Listy. */
export function addToList(items: Qty[], label?: string): void {
  for (const [n, q] of items) calcAdd(CALC, n, q);
  saveCalc();
  refreshList();
  toast(items.length === 1 ? t("toast.added", { item: `<b>${esc(label || items[0][0])}</b>` }) : tn("toast.addedN", items.length));
}

/** Po każdej zmianie Listy: dok, licznik w nagłówku i pełna strona albo strona główna, jeśli są otwarte. */
export function refreshList(): void {
  renderDock();
  renderListCount();
  if (V.view === "list" || V.view === "home") renderPanel();
}

/**
 * Zmiana, którą da się cofnąć: migawka stanu, zmiana, komunikat „… · Cofnij” (8 s). Cofnięcie przywraca migawkę
 * dokładnie. Wyczyszczona cała Lista trafia też do „poprzedniej listy” (arc-calc-prev), tak jak lista podmieniona
 * linkiem, więc nie ginie nawet po zniknięciu komunikatu.
 */
export function undoable(msg: string, change: (c: CalcState) => void, keepPrev = false): void {
  const snap = snapCalc(CALC);
  change(CALC);
  if (keepPrev) savePrevCalc(snap);
  saveCalc(); refreshList();
  toast(msg, {
    undo: () => {
      restoreCalc(CALC, snap); saveCalc(); refreshList();
      toast(t("toast.restored"));
    },
  });
}
export const clearList = (): void => undoable(t("toast.cleared"), clearCalc, true);
export const resetHaveAll = (): void => undoable(t("toast.haveReset"), resetHave);

export function renderListCount(): void {
  // ten sam licznik w obu wejściach do Listy: przycisku w pasku (< 1100 px) i linku w nawigacji (≥ 1100 px)
  for (const id of ["#lcount", "#ncount"]) $(id).textContent = CALC.list.length ? String(CALC.list.length) : "";
}

/** Pas „Zbierz najpierw”: materiał, którego brakuje najwięcej (albo informacja, że wszystko jest). */
export function nextBand(raw: Raw[]): string {
  const nx = nextToGather(raw);
  if (!nx) return `<div class="next"><small>${t("list.next")}</small><span class="sep" aria-hidden="true"></span>${icon("check", 16)}<b>${t("list.done")}</b><span>· ${t("list.doneSub")}</span></div>`;
  return `<div class="next"><small>${t("list.next")}</small><span class="sep" aria-hidden="true"></span><a href="#${slug(nx.n)}"><b>${esc(nx.n)}</b><span>· ${t("list.nextMore", { n: fmt(nx.rest) })}</span></a></div>`;
}

export const missingLine = (raw: Raw[]): string => {
  const { missing, total } = missingKinds(raw);
  return missing ? `<b>${tn("calc.raw.left", total, { left: missing })}</b>` : `<b class="ok">${t("calc.raw.all")}</b>`;
};

/** Ostrzeżenie pod celem: brakujący stół albo blueprint (gdy „moja baza” jest włączona). */
export function targetWarn(n: string): string {
  const r = recipe(n), L = r && lack(r);
  if (!L) return "";
  const msg = [L.bp ? t("list.warn.bp", { bp: esc(L.bp) }) : "", L.st ? t("list.warn.st", { st: esc(L.st) }) : ""].filter(Boolean).join(" · ");
  return `<span class="w">${icon("warn", 12)}${msg}</span>`;
}

// Album: przy materiale, którego masz dość, naklejony jest jego mały znaczek; brakujący ma pusty, przerywany kontur.
const ghostTok = `<span class="stamp tok ghost" aria-hidden="true"><span class="face"></span></span>`;
export const slotMark = (n: string, full: boolean): string => full ? stamp(n, "tok") : ghostTok;
export const albumLegend = (): string =>
  `<div class="legend"><span><span class="stamp tok rar-common" aria-hidden="true"><span class="face"></span></span>${t("list.legend.full")}</span><span>${ghostTok}${t("list.legend.missing")}</span></div>`;

export const haveField = (n: string, need: number, attr = "have"): string =>
  `<input class="have" type="number" inputmode="numeric" min="0" step="1" value="${CALC.have[n] || ""}" placeholder="0" data-${attr}="${esc(n)}" aria-label="${esc(t("calc.have.aria", { item: n }))}" title="${esc(t("calc.have.title", { n: fmt(need) }))}">`;

/** Szyna zwiniętego doku: pionowy napis i liczba celów; klik w dowolnym miejscu rozwija dok. */
const rail = (n: number): string =>
  `<button class="drail" id="drail" aria-expanded="false" aria-controls="dpanel" aria-label="${esc(t("dock.expand"))}${n ? ` · ${esc(tn("list.targets", n))}` : ""}" title="${esc(t("dock.expand"))}">
    ${icon("chevron", 16, "flip")}<span class="rl">${t("list.title")}</span>${n ? `<span class="n">${n}</span>` : ""}</button>`;

/** Wpisuje treść doku: szyna plus panel. Fokus na przełączniku zwijania przeżywa przerysowanie. */
function paintDock(dock: HTMLElement, n: number, html: string): void {
  const keep = document.activeElement && dock.contains(document.activeElement) && ["drail", "dcollapse"].includes(document.activeElement.id) ? document.activeElement.id : "";
  dock.innerHTML = `${rail(n)}<div class="dpanel" id="dpanel">${html}</div>`;
  bindDock();
  if (keep) $opt("#" + keep)?.focus();
}

export function renderDock(): void {
  const dock = $opt("#dock");
  if (!dock || !idx) return;
  const L = CALC.list;
  const toggle = `<button class="btn ico sm" id="dcollapse" aria-expanded="${!dockCollapsed()}" aria-controls="dpanel" aria-label="${esc(t("dock.collapse"))}" title="${esc(t("dock.collapse"))}">${icon("chevron", 16)}</button>`;
  const menu = `<div class="menu"><button class="btn ico sm" id="dmore" aria-haspopup="menu" aria-expanded="false" aria-controls="dmenu" aria-label="${esc(t("list.more"))}">${icon("more", 16)}</button>
    <div class="menu-pop" id="dmenu" role="menu" hidden>
      <button role="menuitem" data-dact="reset" ${Object.keys(CALC.have).length ? "" : "disabled"}>${t("calc.resetHave")}</button>
      <button role="menuitem" class="danger" data-dact="clear" ${L.length || CALC.keep.length ? "" : "disabled"}>${t("list.clear")}</button></div></div>`;
  const head = `<div class="lh"><h2>${t("list.title")}${L.length ? ` <span>· ${tn("list.targets", L.length)}</span>` : ""}</h2>${L.length || Object.keys(CALC.have).length ? menu : ""}${toggle}</div>`;
  if (!L.length) {
    const cur = V.view === "item" && idx.byOut.has(V.cur) ? V.cur : "";
    paintDock(dock, 0, `${head}<div class="dbody"><div class="dempty">
      <ul class="slots" aria-hidden="true"><li class="slot"></li><li class="slot"></li><li class="slot"></li></ul>
      <p>${t("list.empty")}</p>
      ${cur ? `<button class="btn pri" id="dadd">${icon("plus", 14)}<span>${esc(cur)}</span></button>` : ""}</div></div>
      <div class="dfoot"><a class="btn" href="#list">${t("list.open")}</a></div>`);
    const da = $opt("#dadd"); if (da) da.onclick = () => addToList([[cur, 1]], cur);
    return;
  }
  const { raw } = calcRun(idx, CALC, opt.raid);
  const targets = `<div class="dsec"><span class="cap">${t("list.targetsH")}</span><ul class="dtargets">${L.map(([n, q]) => `<li>${link(n)}<span class="q">×${fmt(q)}</span>${targetWarn(n)}</li>`).join("")}</ul></div>`;
  const slots = albumSlots(raw);
  const album = `<section class="album" aria-labelledby="dalbum-h">
    <div class="ah"><h3 id="dalbum-h">${t("calc.raw")}</h3>${missingLine(raw)}</div>
    <div class="cols cap" aria-hidden="true"><span></span><span>${t("th.item")}</span><span>${t("th.have")}</span><span>${t("th.need")}</span></div>
    <ul class="slots">${slots.map(s => `<li class="slot${s.full ? " full" : ""}">${slotMark(s.n, s.full)}${link(s.n, "", true)}<span class="h">${haveField(s.n, s.need, "dhave")}</span><span class="nd">${fmt(s.need)}</span></li>`).join("")}</ul>
    ${albumLegend()}</section>`;
  paintDock(dock, L.length, `${head}${nextBand(raw)}<div class="dbody">${targets}${album}</div>
    <div class="dfoot"><button class="btn" id="dshare">${icon("link", 14)}<span>${t("list.share")}</span></button><a class="btn pri" href="#list">${t("list.open")}</a></div>`);
}

/** Zwija albo rozwija dok; fokus przechodzi na przycisk, który cofa zmianę (szyna albo „Zwiń”). */
function setCollapsed(on: boolean): void {
  setDockCollapsed(on);
  $("#dcollapse").setAttribute("aria-expanded", String(!on));
  $(on ? "#drail" : "#dcollapse").focus();
}

// Klik poza menu „⋯” zamyka je (jeden nasłuch na całą stronę, dok rysuje się od nowa).
let outsideBound = false;
function bindOutside(): void {
  if (outsideBound) return;
  outsideBound = true;
  document.addEventListener("click", e => {
    const more = $opt("#dmore"), pop = $opt("#dmenu");
    if (more && pop && !pop.hidden && !more.contains(e.target as Node) && !pop.contains(e.target as Node)) { pop.hidden = true; more.setAttribute("aria-expanded", "false"); }
  });
}

function bindDock(): void {
  const dock = $("#dock");
  bindOutside();
  $("#drail").onclick = () => setCollapsed(false);
  $("#dcollapse").onclick = () => setCollapsed(true);
  const more = $opt("#dmore"), pop = $opt("#dmenu");
  if (more && pop) {
    const items = () => [...pop.querySelectorAll<HTMLButtonElement>("button:not([disabled])")];
    const close = (focus = true) => { pop.hidden = true; more.setAttribute("aria-expanded", "false"); if (focus) more.focus(); };
    more.onclick = () => {
      const open = pop.hidden; pop.hidden = !open; more.setAttribute("aria-expanded", String(open));
      if (open) items()[0]?.focus();
    };
    pop.onkeydown = e => {
      const list = items(), i = list.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === "Escape") { e.preventDefault(); close(); }
      else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); list[(i + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length]?.focus(); }
      else if (e.key === "Tab") close(false);
    };
    pop.onclick = e => {
      const b = (e.target as Element).closest<HTMLElement>("[data-dact]"); if (!b) return;
      if (b.dataset.dact === "clear") clearList(); else resetHaveAll();
      ($opt("#dmore") || $opt("#dock h2"))?.focus();
    };
  }
  const sh = $opt("#dshare"); if (sh) sh.onclick = () => shareLink(sh);
  dock.querySelectorAll<HTMLInputElement>("[data-dhave]").forEach(inp => inp.onchange = () => {
    const n = inp.dataset.dhave!, v = Math.max(0, Math.round(+inp.value || 0));
    if (v) CALC.have[n] = v; else delete CALC.have[n];
    saveCalc();
    // jak na pełnej stronie: po przerysowaniu fokus wraca do odpowiednika elementu, na który przeszedł
    setTimeout(() => {
      const a = document.activeElement as HTMLElement | null;
      const key = a && dock.contains(a) && a.dataset.dhave != null ? a.dataset.dhave : null;
      refreshList();
      const el = key != null ? $opt<HTMLInputElement>(`#dock [data-dhave="${CSS.escape(key)}"]`) : null;
      if (el) { el.focus(); el.select(); }
    }, 0);
  });
}

/* ---------- toast ---------- */
// Jeden komunikat naraz (role=status, aria-live=polite w index.html). Z „Cofnij” zostaje 8 s, inne 6 s;
// najechanie albo fokus wstrzymuje zniknięcie.
interface ToastOpts { undo?: () => void }
let toastTimer = 0;
export function toast(msg: string, o: ToastOpts = {}): void {
  const el = $("#toast");
  const hide = () => { el.classList.remove("show"); toastTimer = window.setTimeout(() => { if (!el.classList.contains("show")) el.innerHTML = ""; }, 400); };
  window.clearTimeout(toastTimer);
  const action = o.undo
    ? `<button class="btn sm" data-undo>${icon("undo", 14)}${t("toast.undo")}</button>`
    : V.view === "list" ? "" : `<a class="btn sm" href="#list">${t("toast.open")}</a>`;
  el.innerHTML = `<span class="msg">${o.undo ? "" : icon("check", 16)}${msg}</span>${action}<button class="btn sm ghost ico" data-dismiss aria-label="${esc(t("toast.close"))}">${icon("close", 14)}</button>`;
  requestAnimationFrame(() => el.classList.add("show"));
  const ms = o.undo ? 8000 : 6000;
  const arm = () => { window.clearTimeout(toastTimer); toastTimer = window.setTimeout(hide, ms); };
  arm();
  el.onmouseenter = () => window.clearTimeout(toastTimer);
  el.onmouseleave = arm;
  el.querySelectorAll<HTMLElement>("a, button").forEach(b => { b.onfocus = () => window.clearTimeout(toastTimer); b.onblur = arm; });
  el.onclick = e => {
    const b = (e.target as Element).closest("button, a"); if (!b) return;
    if (b.hasAttribute("data-undo") && o.undo) {
      o.undo();
      // fokus nie może zostać na znikającym komunikacie: wraca do akcji Listy (dok albo pełna strona)
      ($opt("#cclear") || $opt(dockCollapsed() ? "#drail" : "#dmore") || $opt("#main"))?.focus();
      return;
    }
    hide();
  };
}
