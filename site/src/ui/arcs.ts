/* ---------- ARC view (#arcs: the list, #arc-<id>: one machine): every machine, its parts with HP, and its model ---------- */
// enemies.json i three.js ładują się dopiero tutaj. Wiersz tabeli i część modelu to jedno: wskazanie jednego podświetla
// drugie, a wybranie zostawia na modelu tylko tę część (reszta przezroczysta).
import { outlasts, roleOf, rows, unbreakable, type PartRole } from "../game/machine-parts";
import { killPart, type Gun } from "../game/time-to-kill";
import type { Enemies, Enemy, EnemyPart } from "../game/machine-types";
import { getLang, t, tn } from "../shared/i18n";
import { ARCGUN } from "../shared/settings/options";
import { $, $opt, esc, fmt, help, link } from "../shared/common";
import { sideNav } from "./catalog";
import { bindGun, gun, gunPicker, killCells, secs } from "./gun";
import type { Tone } from "../shared/viewer/viewer";
import { showModel, stageHtml, viewer } from "../shared/viewer/stage";
import { V, idx } from "../shared/view";

type Key = Parameters<typeof t>[0];
let data: Enemies | null = null;
/** wybrana część (numer), "weak": tylko słabe punkty */
let sel: number | "weak" | null = null;

const name = (e: Enemy): string => e.name[getLang()];
const tone = (r: PartRole): Tone => r === "weak" || r === "crit" || r === "armor" ? r : "body";
const list = (): Enemy[] => [...data!.enemies].sort((a, b) => name(a).localeCompare(name(b), getLang()));
const current = (): Enemy => data!.enemies.find(e => e.id === V.arc) ?? data!.enemies.find(e => e.id === "bastion") ?? data!.enemies[0];
const weakSet = (e: Enemy): Set<number> => new Set(e.parts.flatMap((p, i) => ["weak", "crit"].includes(roleOf(e, p)) && !p.nogeo ? [i] : []));

function partName(p: EnemyPart): string {
  if (p.k === "Leg" && p.pos) return t(p.pos === "Upper" ? "arc.k.LegUpper" : "arc.k.LegLower");
  const base = t(`arc.k.${p.k}` as Key);
  return p.sub ? t("arc.kSub", { k: base, sub: t(`arc.s.${p.sub}` as Key) }) : base;
}
const hpText = (e: Enemy): string => e.hp === undefined ? "–" : unbreakable(e) ? "∞" : fmt(e.hp);

/** Po zmianie broni: tylko komórki, żeby nie ruszać modelu. */
function paintGun(e: Enemy): void {
  const g = gun();
  for (const tr of document.querySelectorAll<HTMLElement>(".arc-t tr[data-part]")) {
    const [a, b] = killCells(e.parts[Number(tr.dataset.part)], g);
    tr.querySelector(".k-n")!.textContent = a;
    tr.querySelector(".k-s")!.textContent = b;
  }
  tip(null);
}

export function lootList(l: string[]): string {
  return l.length ? `<section class="arc-atk" aria-labelledby="arc-loot-h"><h2 id="arc-loot-h">${t("arc.loot")}</h2><ul class="arc-loot">${l.map(n => `<li>${link(n)}</li>`).join("")}</ul><p class="note">${t("arc.loot.note")}</p></section>` : "";
}

function row(e: Enemy, i: number, g: Gun | null): string {
  const p = e.parts[i], r = roleOf(e, p), tough = outlasts(e, p) && r !== "body", [kn, ks] = killCells(p, g);
  const notes = [
    r === "weak" ? p.k === "Weakpoint" ? "" : `<span class="arc-tag weak">${t("arc.weak")}</span>` : r === "crit" ? `<span class="arc-tag crit">${t("arc.crit")}</span>` : "",
    p.breaks?.length ? t("arc.breaks", { list: esc([...new Set(p.breaks.map(b => partName(e.parts[b]).toLowerCase()))].join(", ")) }) : "",
    unbreakable(e) ? "" : p.ind ? t("arc.ind") : tough ? t("arc.tough") : "",
  ].filter(Boolean).join(" ");
  return `<tr data-part="${i}" class="${r}">
    <td><button class="arc-p" data-pick="${i}" aria-pressed="false"${p.nogeo ? " disabled" : ""}><span class="arc-sw ${tone(r)}" aria-hidden="true"></span><span><span class="nm">${esc(partName(p))}</span>${p.n > 1 ? ` <span class="arc-x">${p.n}×</span>` : ""}</span></button>${notes ? `<div class="arc-n">${notes}</div>` : ""}</td>
    <td class="num"><b>${p.hp! >= 999999 ? "∞" : fmt(p.hp)}</b></td><td class="num k-n">${kn}</td><td class="num k-s">${ks}</td></tr>`;
}

function attacks(e: Enemy): string {
  const seen = new Map<string, string>();
  for (const a of e.attacks) {
    const from = [...new Set(a.parts.map(i => partName(e.parts[i]).toLowerCase()))].join(", ");
    seen.set(`${a.dmg}|${a.type}|${from}`, `<li><b>${fmt(a.dmg)}</b> ${t(`arc.d.${a.type}` as Key)}${from ? ` <span class="m">· ${esc(from)}</span>` : ""}</li>`);
  }
  return seen.size ? `<section class="arc-atk" aria-labelledby="arc-atk-h"><h2 id="arc-atk-h">${t("arc.attacks")}</h2><ul>${[...seen.values()].join("")}</ul><p class="note">${t("arc.attacks.note")}</p></section>` : "";
}

export const loading = (): string => `<div class="state"><p class="state-h">${t("load.loading")}</p><span class="state-bar" aria-hidden="true"></span></div>`;
/** Lista po lewej: miejsca na stronie miejsca, maszyny na stronie maszyny. */
export function sideList(kind: "arc" | "place", cur: string): string {
  return kind === "place" ? sideNav(t("place.title"), t("place.title"), (idx.D.places || []).map(p => [`place-${p.id}`, p.name[getLang()], p.id === cur]))
    : sideNav(t("arc.list"), t("arc.title"), list().map(x => [`arc-${x.id}`, name(x), x.id === cur, hpText(x)]));
}
/** #arcs: wszystkie maszyny z HP kadłuba i liczbą słabych punktów. */
export function renderMachines(): string {
  if (!data) return loading();
  const weak = (e: Enemy): number => [...weakSet(e)].reduce((n, i) => n + e.parts[i].n, 0);
  return `<header class="arc-h"><h1>${t("arc.title")}</h1></header><ul class="srows cat-l">${list().map(e => {
    const n = weak(e);
    return `<li><a class="srow" href="#arc-${e.id}"><span class="sn">${esc(name(e))}</span><span class="ss">${n ? tn("arc.over.weak", n) : t("arc.over.none")}</span><span class="st-q">${hpText(e)}${e.hp === undefined ? "" : ` <small>HP</small>`}</span></a></li>`;
  }).join("")}</ul>`;
}
export function bindMachines(redraw: () => void): void {
  if (!data) loadEnemies().then(() => { if (V.view === "machines") redraw(); }).catch(loadFailed);
}
/** Przewija listę do otwartej pozycji: w bok na telefonie, w dół na komputerze. */
export function scrollSide(): void {
  const here = $opt('.arc-list [aria-current="page"]'), ul = here?.closest("ul"), box = $opt(".arc-scroll");
  if (!here || !ul || !box) return;
  ul.scrollLeft = here.offsetLeft - ul.clientWidth / 2 + here.offsetWidth / 2;
  box.scrollTop = here.offsetTop - box.clientHeight / 2;
}
/** enemies.json: potrzebuje go też strona miejsca (lista po lewej pokazuje HP maszyn). */
export async function loadEnemies(): Promise<void> {
  data ??= (await import("../../../data/enemies.json")).default as unknown as Enemies;
}

export function renderArcs(): string {
  if (!data) return loading();
  const e = current(), weak = weakSet(e), g = gun();
  return `<div class="arcs">
    ${sideList("arc", e.id)}
    <div class="arc-main">
      <header class="arc-h"><h1>${esc(name(e))}</h1>${e.hp === undefined ? "" : `<p class="arc-hp"><b>${hpText(e)}</b> <span>${unbreakable(e) ? t("arc.hp.never") : t("arc.hp")}</span></p>`}</header>
      <div class="arc-cols">
        <div class="arc-view">
          ${stageHtml()}
          <div class="arc-bar">
            ${weak.size ? `<button class="btn sm" id="arc-weak" aria-pressed="false">${t("arc.onlyWeak")}</button>` : `<span class="note">${t("arc.noWeak")}</span>`}
            <button class="btn sm ghost" id="arc-reset">${t("arc.reset")}</button>
          </div>
          <p class="legend arc-leg">${(["weak", "crit", "armor", "body"] as const).map(k => `<span><span class="arc-sw ${k}" aria-hidden="true"></span>${t(`arc.leg.${k}` as Key)}</span>`).join("")}</p>
        </div>
        <div class="arc-data">
          ${gunPicker()}
          <div class="tblwrap"><table class="arc-t"><thead><tr><th>${t("arc.th.part")}</th><th class="num">${t("arc.th.hp")}</th><th class="num">${t("arc.th.shots")}</th><th class="num">${t("arc.th.time")}</th></tr></thead><tbody>${rows(e).map(i => row(e, i, g)).join("")}</tbody></table></div>
          ${attacks(e)}
          ${lootList(idx.D.arcs?.find(a => a.id === e.id)?.loot || [])}
          ${help("arcs", t("arc.line", { v: esc(data.version) }), t("arc.how"))}
        </div>
      </div>
    </div></div>`;
}

/** Etykieta na modelu: wskazana część, a bez wskazania wybrana (na telefonie: dotknięta). */
function tip(part: number | null): void {
  const el = $opt("#arc-tip"), e = current(), i = part ?? (typeof sel === "number" ? sel : null);
  if (!el) return;
  el.hidden = i === null;
  if (i === null) return;
  const p = e.parts[i], r = roleOf(e, p);
  const hp = p.hp === undefined ? t("arc.tip.noHp") : `<b>${p.hp >= 999999 ? "∞" : fmt(p.hp)}</b> HP`;
  const g = gun(), k = g && killPart(g, p);
  el.innerHTML = `<span class="arc-sw ${tone(r)}" aria-hidden="true"></span><span>${esc(partName(p))}</span><span>${hp}</span>${p.n > 1 ? `<span class="m">${p.n}×</span>` : ""}${k ? `<span class="m">${esc(ARCGUN.w)}: ${tn("arc.shots", k.shots)}${k.secs === null ? "" : `, ${secs(k.secs)}`}</span>` : ""}`;
}
function mark(part: number | null): void {
  viewer?.highlight(part);
  tip(part);
  for (const tr of document.querySelectorAll<HTMLElement>(".arc-t tr[data-part]")) tr.classList.toggle("hot", tr.dataset.part === String(part));
}
function choose(e: Enemy, next: typeof sel): void {
  sel = next === sel ? null : next;
  viewer?.focus(sel === null ? null : sel === "weak" ? weakSet(e) : new Set([sel]));
  for (const b of document.querySelectorAll<HTMLElement>("[data-pick]")) b.setAttribute("aria-pressed", String(b.dataset.pick === String(sel)));
  $opt("#arc-weak")?.setAttribute("aria-pressed", String(sel === "weak"));
  tip(null);
}

export const loadFailed = (err: Error): void => { $("#panel").innerHTML = `<p class="empty" role="alert">${t("load.error")} (${esc(err.message)})</p>`; };

export function bindArcs(redraw: () => void): void {
  if (!data) {
    loadEnemies().then(() => { if (V.view === "arcs") redraw(); }).catch(loadFailed);
    return;
  }
  const e = current();
  sel = null;
  document.title = `${name(e)} · ${t("arc.title")} · ARC Raiders Crafting Atlas`;
  scrollSide();
  for (const tr of document.querySelectorAll<HTMLElement>(".arc-t tr[data-part]")) {
    const i = Number(tr.dataset.part);
    tr.onpointerenter = () => mark(i);
    tr.onpointerleave = () => mark(null);
  }
  for (const b of document.querySelectorAll<HTMLElement>("[data-pick]")) b.onclick = () => choose(e, Number(b.dataset.pick));
  bindGun(() => paintGun(e));
  const w = $opt<HTMLElement>("#arc-weak");
  if (w) w.onclick = () => choose(e, "weak");
  $("#arc-reset").onclick = () => { if (sel !== null) choose(e, sel); viewer?.reset(); };
  void showModel({ file: e.id, name: name(e), model: e.model, tones: e.parts.map(p => tone(roleOf(e, p))), off: ["#arc-weak", "#arc-reset"] }, { hover: mark, pick: p => choose(e, p) });
}
