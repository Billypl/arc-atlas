/* ---------- render, routing, header controls ---------- */
// Trasy: bez hasha albo nieznany hash: strona główna; #<przedmiot> (strona przedmiotu z zakładkami),
// #amp-<amplifikacja>, #map (mapa wszystkiego), #list (pełna Lista), #calc=… (Lista z linku; po wczytaniu hash
// przechodzi na #list), #arcs i #arc-<id> (przeciwnicy), #place-<id> (miejsca z łupem).
import { buildIndex } from "../data/index";
import type { Data } from "../data/types";
import { slug } from "../data/util";
import { LANGS, getLang, numLocale, setLang, t, tn, type Lang } from "../i18n";
import { DISPLAYS, getDisplay, setDisplay, type Display } from "../state/display";
import { setHelpOpen } from "../state/help";
import { TABS, saveTab, type Tab } from "../state/options";
import { RECENT, noteRecent } from "../state/recent";
import { isLight, toggleTheme } from "../state/theme";
import { renderAmpPage } from "./amp";
import { bindArcs, renderArcs } from "./arcs";
import { repaintArc } from "./stage";
import { bindPlace, renderPlace } from "./places";
import { bindBasePanel, renderBase } from "./base";
import { bindCalc, importCalc, renderCalc } from "./calc";
import { $, $opt, esc } from "./common";
import { renderDock, renderListCount, toast } from "./dock";
import { bindFilters, renderFilters } from "./filters";
import { bindGraph, renderGraphShell } from "./graph";
import { applyLoadout, bindGear, gearKind, renderGear } from "./gear";
import { renderHead } from "./head";
import { bindHome, renderHome } from "./home";
import { icon } from "./icons";
import { bindMap, renderMapShell } from "./map";
import { bindSearch } from "./search";
import { bindOverview, renderOverview } from "./overview";
import { bindTreeToggle, type PanelMode } from "./uses";
import { V, idx, setIndex } from "./view";

export function renderPanel(mode?: PanelMode): void {
  const panel = $("#panel");
  if (V.view === "home") { panel.innerHTML = renderHome(); bindHome(); return; }
  if (V.view === "map") { panel.innerHTML = renderMapShell(); bindMap(); return; }
  if (V.view === "list") { panel.innerHTML = renderCalc(); bindCalc(); return; }
  if (V.view === "arcs" && V.place) { panel.innerHTML = renderPlace(); bindPlace(() => renderPanel()); return; }
  if (V.view === "arcs") { panel.innerHTML = renderArcs(); bindArcs(() => renderPanel()); return; }
  if (V.view === "amp") { renderAmpPage(); return; }
  const tab = curTab();
  if (tab === "graph") { panel.innerHTML = renderGraphShell(); bindGraph(); }
  else if (tab === "gear") { panel.innerHTML = renderGear(V.cur); bindGear(panel); }
  else { panel.innerHTML = renderOverview(mode); bindOverview(panel); }
}

// Zakładka „Uzbrojenie” jest tylko dla broni i modów: wybrana na innym przedmiocie pokazuje Przegląd,
// ale zostaje zapamiętana na następną broń.
const tabOn = (tab: Tab): boolean => tab !== "gear" || !!gearKind(V.cur);
const curTab = (): Tab => tabOn(V.tab) ? V.tab : "overview";

function paintTabs(): void {
  const cur = curTab();
  for (const el of document.querySelectorAll<HTMLElement>(".tab")) {
    el.hidden = !tabOn(el.dataset.tab as Tab);
    const on = el.dataset.tab === cur;
    el.setAttribute("aria-selected", String(on));
    el.tabIndex = on ? 0 : -1;
  }
  $("#panel").setAttribute("aria-labelledby", "tab-" + cur);
}

export function renderHeadOnly(): void { if (V.view === "item") renderHead(); }

export function render(): void {
  const view = V.view, panel = $("#panel"), head = $("#head");
  document.body.dataset.view = view;
  // Strona główna i pełna Lista mają Listę w treści: dok znika, przycisk „Lista” wraca do paska.
  document.body.dataset.dock = view === "home" || view === "list" || view === "arcs" ? "off" : "on";
  panel.removeAttribute("aria-busy");
  const item = view === "item";
  $("#tabs").hidden = !item;
  if (item) panel.setAttribute("role", "tabpanel"); else { panel.removeAttribute("role"); panel.removeAttribute("aria-labelledby"); }
  head.hidden = view === "arcs" || view === "map" || view === "list" || view === "home";
  if (view === "home") document.title = "ARC Raiders Crafting Atlas";
  $opt("#nav-map")?.toggleAttribute("aria-current", false);
  if (view === "arcs") { $("#nav-arcs").setAttribute("aria-current", "page"); document.title = `${t("arc.title")} · ARC Raiders Crafting Atlas`; }
  else $("#nav-arcs").removeAttribute("aria-current");
  if (view === "map") $("#nav-map").setAttribute("aria-current", "page");
  for (const id of ["#listbtn", "#nav-list"]) if (view === "list") $(id).setAttribute("aria-current", "page"); else $(id).removeAttribute("aria-current");
  if (view === "map") document.title = `${t("map.title")} · ARC Raiders Crafting Atlas`;
  if (view === "list") document.title = `${t("list.title")} · ARC Raiders Crafting Atlas`;
  if (item) {
    renderHead();
    paintTabs();
  }
  renderPanel();
  renderDock();
  renderListCount();
}

/* ---------- routing ---------- */
// Mapa i Lista pokazują „bieżący” przedmiot: bez otwartego żadnego to ostatnio oglądany albo Chemicals.
const ensureCur = () => { if (!V.cur) V.cur = RECENT.find(n => idx.SLUG.get(slug(n)) === n) || idx.SLUG.get("chemicals") || idx.NAMES[0]; };
function route(): void {
  let s = decodeURIComponent(location.hash.slice(1));
  closeMenu();
  // #kettle-v;lo=… : broń z dodatkami z linku (zakładka Uzbrojenie); po wczytaniu hash wraca do samej broni
  let lo: string | null = null;
  const li = s.indexOf(";lo=");
  if (li > 0) { lo = s.slice(li + 4); s = s.slice(0, li); }
  if (s.startsWith("calc=")) { importCalc(s.slice(5)); V.view = "list"; }
  else if (s === "list") V.view = "list";
  else if (s === "map") V.view = "map";
  else if (s === "arcs" || (s.startsWith("arc-") && !idx.SLUG.has(s))) { V.view = "arcs"; V.place = ""; V.arc = s === "arcs" ? "" : s.slice(4); }
  else if (s.startsWith("place-") && idx.D.places?.some(p => p.id === s.slice(6))) { V.view = "arcs"; V.place = s.slice(6); }
  else if (idx.AMPSLUG.has(s)) { V.view = "amp"; V.ampCur = idx.AMPSLUG.get(s)!; }
  else if (idx.SLUG.has(s)) {
    V.view = "item"; V.ampCur = null;
    const n = idx.SLUG.get(s)!;
    if (n !== V.cur) { V.cur = n; V.uncap.clear(); V.treeFilter = ""; V.keepAll = false; }
    if (lo != null && gearKind(n) === "weapon") {
      const bad = applyLoadout(n, lo);
      V.tab = "gear"; saveTab("gear");
      try { history.replaceState(null, "", "#" + s); } catch { /* zostaje hash z linkiem */ }
      if (bad) setTimeout(() => toast(t("lo.linkBad", { n: bad })), 0);
    }
    noteRecent(n);
  } else V.view = "home";
  if (V.view !== "amp") V.ampCur = null;
  ensureCur();
  render();
  window.scrollTo({ top: 0 });
}
export function go(n: string): void { if (slug(n) === location.hash.slice(1)) route(); else location.hash = slug(n); }

/* ---------- tabs: ARIA tablist with arrow keys, Home and End ---------- */
function selectTab(tab: Tab, focus = false): void {
  V.tab = tab; saveTab(tab); paintTabs(); renderPanel();
  if (focus) $(`#tab-${tab}`).focus();
}
function bindTabs(): void {
  for (const el of document.querySelectorAll<HTMLElement>(".tab")) {
    el.onclick = () => selectTab(el.dataset.tab as Tab);
    el.onkeydown = e => {
      const tabs = TABS.filter(tabOn), i = tabs.indexOf(curTab());
      const next = e.key === "ArrowRight" ? (i + 1) % tabs.length : e.key === "ArrowLeft" ? (i - 1 + tabs.length) % tabs.length
        : e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : -1;
      if (next < 0) return;
      e.preventDefault(); selectTab(tabs[next], true);
    };
  }
}

/* ---------- phone menu (⋯): the header tools as a pop-over ---------- */
function closeMenu(): void {
  const tools = $opt("#tools"); if (!tools || !tools.classList.contains("open")) return;
  tools.classList.remove("open"); $("#menubtn").setAttribute("aria-expanded", "false");
}
function bindMenu(): void {
  const btn = $("#menubtn"), tools = $("#tools");
  btn.innerHTML = icon("more", 18);
  btn.onclick = () => { const open = !tools.classList.contains("open"); tools.classList.toggle("open", open); btn.setAttribute("aria-expanded", String(open)); if (open) tools.querySelector<HTMLElement>("a, button")?.focus(); };
  document.addEventListener("click", e => { if (!btn.contains(e.target as Node) && !tools.contains(e.target as Node)) closeMenu(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && tools.classList.contains("open")) { closeMenu(); btn.focus(); } });
  // My base / Filters open their panels under the bar: the menu steps aside
  for (const id of ["#bbtn", "#fbtn"]) $(id).addEventListener("click", closeMenu);
}

/* ---------- "How does this work?" and "More options": remember open / closed ---------- */
// toggle nie bąbelkuje: jeden nasłuch w fazie przechwytywania na cały dokument.
function bindDisclosures(): void {
  document.addEventListener("toggle", e => {
    const d = e.target;
    if (!(d instanceof HTMLDetailsElement)) return;
    if (d.dataset.help) setHelpOpen(d.dataset.help, d.open);
    else if (d.dataset.more) { if (d.open) V.more.add(d.dataset.more); else V.more.delete(d.dataset.more); }
  }, true);
}

/* ---------- static texts and language ---------- */
// Teksty w index.html: data-i18n (treść), data-i18n-placeholder / -title / -aria-label (atrybuty).
type StaticKey = Parameters<typeof t>[0];
function applyStatic(): void {
  document.documentElement.lang = getLang();
  for (const el of document.querySelectorAll<HTMLElement>("[data-i18n]")) el.textContent = t(el.dataset.i18n as StaticKey);
  for (const [attr, ds] of [["placeholder", "i18nPlaceholder"], ["title", "i18nTitle"], ["aria-label", "i18nAriaLabel"]] as const)
    for (const el of document.querySelectorAll<HTMLElement>(`[data-i18n-${attr}]`)) el.setAttribute(attr, t(el.dataset[ds] as StaticKey));
  for (const b of document.querySelectorAll<HTMLElement>("[data-lang]")) b.setAttribute("aria-pressed", String(b.dataset.lang === getLang()));
  for (const b of document.querySelectorAll<HTMLElement>("[data-display]")) b.setAttribute("aria-pressed", String(b.dataset.display === getDisplay()));
  paintTheme();
}
// Przycisk motywu pokazuje motyw, na który przełącza (słońce w ciemnym, księżyc w jasnym).
function paintTheme(): void {
  const b = $("#thm"), light = isLight();
  b.innerHTML = `${icon(light ? "moon" : "sun", 16)}<span class="lbl">${light ? t("theme.toDark") : t("theme.toLight")}</span>`;
  b.setAttribute("aria-label", t("theme.aria"));
  b.setAttribute("aria-pressed", String(light));
}
function footer(data: Data): string {
  return t("foot", {
    source: `<a href="${esc(data.source)}" target="_blank" rel="noopener">ARC Raiders Wiki</a>`,
    items: tn("foot.items", idx.NAMES.length), recipes: tn("foot.recipes", data.recipes.length),
    recycle: tn("foot.recycle", data.recycle.length), fetched: esc(data.fetched),
  });
}
// „2026-11-26 16:25 UTC” → „26 Nov 2026” / „26 lis 2026”; inny zapis zostaje bez zmian.
function dataDate(s: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (!m) return s;
  return new Intl.DateTimeFormat(numLocale(), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])));
}
function renderChrome(): void {
  applyStatic();
  $("#stamp").textContent = t("stamp", { date: dataDate(idx.D.fetched) });
  $("#foot").innerHTML = `<p>${footer(idx.D)}</p>`;
  renderFilters();
  renderBase();
}

function init(data: Data): void {
  setIndex(buildIndex(data));
  renderChrome();
  route();
}

/** Podpina nagłówek i zdarzenia, potem wczytuje data.json. */
export function start(): void {
  applyStatic();
  $("#stamp").textContent = t("stamp.loading");
  bindFilters();
  bindBasePanel();
  bindTreeToggle();
  bindSearch();
  bindTabs();
  bindMenu();
  bindDisclosures();
  $("#thm").onclick = () => {
    toggleTheme(); paintTheme();
    if (idx && ((V.view === "item" && V.tab === "graph") || V.view === "map")) renderPanel();
    repaintArc();
  };
  document.querySelectorAll<HTMLElement>("[data-lang]").forEach(b => b.onclick = () => {
    const l = b.dataset.lang as Lang;
    if (!LANGS.includes(l) || l === getLang()) return;
    setLang(l);
    if (idx) { renderChrome(); render(); } else applyStatic();
  });
  // Wygląd przedmiotów: ikony albo uproszczone znaczki; przerysowuje stronę bez zmiany przewijania.
  document.querySelectorAll<HTMLElement>("[data-display]").forEach(b => b.onclick = () => {
    const d = b.dataset.display as Display;
    if (!DISPLAYS.includes(d) || d === getDisplay()) return;
    setDisplay(d); applyStatic();
    if (idx) { const y = window.scrollY; render(); window.scrollTo({ top: y }); }
  });
  window.addEventListener("hashchange", () => { if (idx) route(); });
  fetch("data.json").then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() as Promise<Data>; }).then(init).catch((err: Error) => {
    document.body.dataset.view = "error";
    $("#stamp").textContent = t("stamp.noData");
    $("#tabs").hidden = true;
    const panel = $("#panel"); panel.removeAttribute("aria-busy");
    panel.innerHTML = `<div class="state err" role="alert"><h1 class="state-h">${t("load.error")}</h1><p>${t("load.error.sub")}</p>
      <p><button class="btn pri" id="reload">${t("load.retry")}</button></p>
      <p class="dev">${t("load.error.dev", { err: esc(err.message) })}</p></div>`;
    $("#reload").onclick = () => location.reload();
  });
}
