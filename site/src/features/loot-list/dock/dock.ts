/*
 * Dok po prawej (od 1200 px): skrót pełnej Listy, czyli co zbierać najpierw, cele i album materiałów. Wpisanie „mam”
 * w albumie działa tak samo jak na pełnej stronie. Dok można zwinąć do wąskiej szyny; cała szyna jest przyciskiem,
 * który go rozwija.
 */
import { calcRun, type Raw } from "../../../game/crafting";
import { albumSlots, type Slot } from "../../../game/list-progress";
import type { Qty } from "../../../game/types";
import { addToList } from "../../../shared/add-to-list";
import { $, $opt, esc } from "../../../shared/dom";
import { fmt } from "../../../shared/format";
import { icon } from "../../../shared/icons";
import { lack, recipe } from "../../../shared/items";
import { link } from "../../../shared/links";
import { nextBand } from "../../../shared/next-band";
import { dockCollapsed, setDockCollapsed } from "../../../shared/settings/dock";
import { CALC } from "../../../shared/settings/list";
import { opt } from "../../../shared/settings/options";
import { shareLink } from "../../../shared/share";
import { V, idx } from "../../../shared/view";
import { albumLegend, bindOwned, missingLine, ownedField, slotMark } from "../album";
import { t, tn } from "../texts";
import { bindMenu, menu } from "./menu";

/* ---------- HTML ---------- */

/** Szyna zwiniętego doku: pionowy napis i liczba celów. */
function rail(): string {
  const count = CALC.list.length;
  const label = esc(t("dock.expand"));
  const targets = count ? ` · ${esc(tn("list.targets", count))}` : "";
  return `<button class="drail" id="drail" aria-expanded="false" aria-controls="dpanel" aria-label="${label}${targets}" title="${label}">
    ${icon("chevron", 16, "flip")}<span class="rl">${t("list.title")}</span>${count ? `<span class="n">${count}</span>` : ""}</button>`;
}

function head(): string {
  const count = CALC.list.length;
  const hasMenu = count > 0 || Object.keys(CALC.have).length > 0;
  const label = esc(t("dock.collapse"));
  const collapse = `<button class="btn ico sm" id="dcollapse" aria-expanded="${!dockCollapsed()}" aria-controls="dpanel"`
    + ` aria-label="${label}" title="${label}">${icon("chevron", 16)}</button>`;
  const title = t("list.title") + (count ? ` <span>· ${tn("list.targets", count)}</span>` : "");
  return `<div class="lh"><h2>${title}</h2>${hasMenu ? menu() : ""}${collapse}</div>`;
}

/** Pusta Lista na stronie przedmiotu proponuje dodanie go. */
function emptyPanel(): string {
  const canAdd = V.view === "item" && idx.byOut.has(V.cur);
  const add = canAdd ? `<button class="btn pri" id="dadd">${icon("plus", 14)}<span>${esc(V.cur)}</span></button>` : "";
  return `${head()}<div class="dbody"><div class="dempty">
      <ul class="slots" aria-hidden="true">${'<li class="slot"></li>'.repeat(3)}</ul>
      <p>${t("list.empty")}</p>
      ${add}</div></div>
      <div class="dfoot"><a class="btn" href="#list">${t("list.open")}</a></div>`;
}

/** Ostrzeżenie pod celem: brakujący stół albo blueprint (gdy „moja baza” jest włączona). */
function warning(name: string): string {
  const made = recipe(name);
  const missing = made && lack(made);
  if (!missing) return "";
  const parts: string[] = [];
  if (missing.bp) parts.push(t("list.warn.bp", { bp: esc(missing.bp) }));
  if (missing.st) parts.push(t("list.warn.st", { st: esc(missing.st) }));
  return `<span class="w">${icon("warn", 12)}${parts.join(" · ")}</span>`;
}

const target = ([name, qty]: Qty): string => `<li>${link(name)}<span class="q">×${fmt(qty)}</span>${warning(name)}</li>`;

const slot = ({ n: name, need, full }: Slot): string =>
  `<li class="slot${full ? " full" : ""}">${slotMark(name, full)}${link(name, "", true)}`
  + `<span class="h">${ownedField(name, need, "dhave")}</span><span class="nd">${fmt(need)}</span></li>`;

function album(raw: Raw[]): string {
  const columns = [t("th.item"), t("th.have"), t("th.need")].map(name => `<span>${name}</span>`).join("");
  return `<section class="album" aria-labelledby="dalbum-h">
    <div class="ah"><h3 id="dalbum-h">${t("calc.raw")}</h3>${missingLine(raw)}</div>
    <div class="cols cap" aria-hidden="true"><span></span>${columns}</div>
    <ul class="slots">${albumSlots(raw).map(slot).join("")}</ul>
    ${albumLegend()}</section>`;
}

function listPanel(): string {
  const { raw } = calcRun(idx, CALC, opt.raid);
  const targets = `<div class="dsec"><span class="cap">${t("list.targetsH")}</span>`
    + `<ul class="dtargets">${CALC.list.map(target).join("")}</ul></div>`;
  const share = `<button class="btn" id="dshare">${icon("link", 14)}<span>${t("list.share")}</span></button>`;
  return `${head()}${nextBand(raw)}<div class="dbody">${targets}${album(raw)}</div>
    <div class="dfoot">${share}<a class="btn pri" href="#list">${t("list.open")}</a></div>`;
}

/* ---------- rysowanie ---------- */

/** Zwija albo rozwija dok; fokus przechodzi na przycisk, który cofa zmianę. */
function setCollapsed(isCollapsed: boolean): void {
  setDockCollapsed(isCollapsed);
  $("#dcollapse").setAttribute("aria-expanded", String(!isCollapsed));
  $(isCollapsed ? "#drail" : "#dcollapse").focus();
}

function bindDock(dock: HTMLElement): void {
  $("#drail").onclick = () => setCollapsed(false);
  $("#dcollapse").onclick = () => setCollapsed(true);
  bindMenu();
  bindOwned(dock, "dhave");
  const share = $opt("#dshare");
  if (share) share.onclick = () => shareLink(share);
  const add = $opt("#dadd");
  if (add) add.onclick = () => addToList([[V.cur, 1]], V.cur);
}

/** Fokus na przełączniku zwijania przeżywa przerysowanie. */
function focusedSwitch(dock: HTMLElement): string {
  const { activeElement } = document;
  const isSwitch = activeElement && dock.contains(activeElement) && ["drail", "dcollapse"].includes(activeElement.id);
  return isSwitch ? `#${activeElement.id}` : "";
}

export function renderDock(): void {
  const dock = $opt("#dock");
  if (!dock || !idx) return;
  const focused = focusedSwitch(dock);
  dock.innerHTML = `${rail()}<div class="dpanel" id="dpanel">${CALC.list.length ? listPanel() : emptyPanel()}</div>`;
  bindDock(dock);
  if (focused) $opt(focused)?.focus();
}
