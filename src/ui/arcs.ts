/* ---------- ARC view (#arcs, #arc-<id>): every machine, its parts with HP, and its model ---------- */
// enemies.json i three.js ładują się dopiero tutaj. Wiersz tabeli i część modelu to jedno: wskazanie jednego podświetla
// drugie, a wybranie zostawia na modelu tylko tę część (reszta przezroczysta).
import { outlasts, roleOf, rows, unbreakable, type PartRole } from "../calc/enemies";
import { gunAt, killPart, type Gun } from "../calc/ttk";
import type { Enemies, Enemy, EnemyPart } from "../data/types";
import { getLang, t, tn } from "../i18n";
import { ARCGUN, saveArcGun } from "../state/options";
import { $, $opt, esc, fmt, help, link } from "./common";
import { icon } from "./icons";
import type { Tone, Viewer } from "./arc3d";
import { V, idx } from "./view";

type Key = Parameters<typeof t>[0];
let data: Enemies | null = null;
let viewer: Viewer | null = null;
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

/* ---------- strzały i czas wybraną bronią ---------- */
const ROMAN = ["I", "II", "III", "IV"];
const levelsOf = (w: string): number => ROMAN.filter(l => idx.ITEMS[`${w} ${l}`]).length || 1;
function gun(): Gun | null {
  const ws = idx.D.weapons || {}, w = ws[ARCGUN.w] ? ARCGUN.w : Object.keys(ws)[0];
  if (!w) return null;
  const n = levelsOf(w);
  return gunAt(ws[w], Math.min(ARCGUN.lv, n), n);
}
const secs = (s: number | null): string => s === null ? "–" : t("arc.secs", { n: fmt(s >= 20 ? Math.round(s) : Math.round(s * 10) / 10) });
function killCells(p: EnemyPart, g: Gun | null): [string, string] {
  const k = g && killPart(g, p);
  return k ? [fmt(k.shots), secs(k.secs)] : ["–", "–"];
}
const gunLine = (g: Gun | null): string => g ? t("arc.gun.line", { d: fmt(g.shot), a: fmt(g.armor), w: fmt(g.weak) }) : "";
const levelOpts = (): string => { const n = levelsOf(ARCGUN.w), cur = Math.min(ARCGUN.lv, n); return n === 1 ? "<option>–</option>" : ROMAN.slice(0, n).map((l, i) => `<option value="${i + 1}"${i + 1 === cur ? " selected" : ""}>${l}</option>`).join(""); };
function gunPicker(): string {
  const ws = Object.keys(idx.D.weapons || {}).filter(w => gunAt(idx.D.weapons![w], 1, levelsOf(w))).sort((a, b) => a.localeCompare(b));
  if (!ws.length) return "";
  const box = (id: string, label: string, opts: string, off = false) => `<label class="ctl" for="${id}">${label} <span class="selw"><select class="field" id="${id}"${off ? " disabled" : ""}>${opts}</select>${icon("chevron", 12, "cv")}</span></label>`;
  return `<div class="arc-gun">${box("arc-w", t("arc.gun"), ws.map(w => `<option${w === ARCGUN.w ? " selected" : ""}>${esc(w)}</option>`).join(""))}${box("arc-lv", t("arc.lvl"), levelOpts(), levelsOf(ARCGUN.w) === 1)}
    <p class="note"><span id="arc-gun-line">${gunLine(gun())}</span><br>${t("arc.gun.est")}</p></div>`;
}
/** Po zmianie broni: tylko komórki, żeby nie ruszać modelu. */
function paintGun(e: Enemy): void {
  const g = gun();
  for (const tr of document.querySelectorAll<HTMLElement>(".arc-t tr[data-part]")) {
    const [a, b] = killCells(e.parts[Number(tr.dataset.part)], g);
    tr.querySelector(".k-n")!.textContent = a;
    tr.querySelector(".k-s")!.textContent = b;
  }
  $("#arc-gun-line").textContent = gunLine(g);
  tip(null);
}

function loot(e: Enemy): string {
  const l = idx.D.arcs?.find(a => a.id === e.id)?.loot || [];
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

export function renderArcs(): string {
  if (!data) return `<div class="state"><p class="state-h">${t("load.loading")}</p><span class="state-bar" aria-hidden="true"></span></div>`;
  const e = current(), weak = weakSet(e), g = gun();
  return `<div class="arcs">
    <nav class="arc-list" aria-label="${esc(t("arc.list"))}"><ul>${list().map(x => `<li><a href="#arc-${x.id}"${x === e ? ' aria-current="page"' : ""}><span>${esc(name(x))}</span><span class="hp">${hpText(x)}</span></a></li>`).join("")}</ul></nav>
    <div class="arc-main">
      <header class="arc-h"><h1>${esc(name(e))}</h1>${e.hp === undefined ? "" : `<p class="arc-hp"><b>${hpText(e)}</b> <span>${unbreakable(e) ? t("arc.hp.never") : t("arc.hp")}</span></p>`}</header>
      <div class="arc-cols">
        <div class="arc-view">
          <div class="arc-stage" id="arc-stage"><p class="arc-msg note" id="arc-msg" role="status">${t("arc.model.loading")}</p><p class="arc-tip" id="arc-tip" hidden></p></div>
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
          ${loot(e)}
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

async function showModel(e: Enemy): Promise<void> {
  const stage = $("#arc-stage"), msg = $("#arc-msg");
  try {
    if (!viewer) { const { Viewer } = await import("./arc3d"); viewer ??= new Viewer(); }
    if (!stage.isConnected) return;
    const c = viewer.canvas;
    c.tabIndex = 0; c.setAttribute("role", "img"); c.setAttribute("aria-label", t("arc.model.aria", { n: name(e) }));
    viewer.mount(stage, { hover: mark, pick: p => choose(e, p) });
    if (await viewer.load(e, e.parts.map(p => tone(roleOf(e, p)))) && stage.isConnected) msg.hidden = true;
  } catch (err) {
    console.warn(err);
    if (!stage.isConnected) return;
    viewer?.canvas.remove();
    msg.textContent = t("arc.model.missing");
    $opt("#arc-weak")?.setAttribute("disabled", "");
    $("#arc-reset").setAttribute("disabled", "");
  }
}

export function bindArcs(redraw: () => void): void {
  if (!data) {
    import("../../enemies.json").then(m => { data = m.default as unknown as Enemies; if (V.view === "arcs") redraw(); })
      .catch((err: Error) => { $("#panel").innerHTML = `<p class="empty" role="alert">${t("load.error")} (${esc(err.message)})</p>`; });
    return;
  }
  const e = current();
  sel = null;
  document.title = `${name(e)} · ${t("arc.title")} · ARC Raiders Crafting Atlas`;
  const here = $opt('.arc-list [aria-current="page"]'), box = $opt(".arc-list ul");
  if (here && box) { box.scrollLeft = here.offsetLeft - box.clientWidth / 2 + here.offsetWidth / 2; box.scrollTop = here.offsetTop - box.clientHeight / 2; }
  for (const tr of document.querySelectorAll<HTMLElement>(".arc-t tr[data-part]")) {
    const i = Number(tr.dataset.part);
    tr.onpointerenter = () => mark(i);
    tr.onpointerleave = () => mark(null);
  }
  for (const b of document.querySelectorAll<HTMLElement>("[data-pick]")) b.onclick = () => choose(e, Number(b.dataset.pick));
  const sw = $opt<HTMLSelectElement>("#arc-w"), sl = $opt<HTMLSelectElement>("#arc-lv");
  if (sw && sl) {
    sw.onchange = () => { ARCGUN.w = sw.value; saveArcGun(); sl.innerHTML = levelOpts(); sl.disabled = levelsOf(ARCGUN.w) === 1; paintGun(e); };
    sl.onchange = () => { ARCGUN.lv = Number(sl.value); saveArcGun(); paintGun(e); };
  }
  const w = $opt<HTMLElement>("#arc-weak");
  if (w) w.onclick = () => choose(e, "weak");
  $("#arc-reset").onclick = () => { if (sel !== null) choose(e, sel); viewer?.reset(); };
  void showModel(e);
}
/** Po zmianie motywu: model bierze kolory ze zmiennych CSS. */
export const repaintArc = (): void => viewer?.paint();
