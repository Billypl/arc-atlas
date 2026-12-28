/* ---------- a place with ARC loot (#place-<id>): how to get in, what to break, who defends it, loot ---------- */
// places.json ładuje się dopiero tutaj. Opisy wejścia są w i18n (place.<id>.*), łup w data.json.
import type { Place, PlaceModel, Places } from "../game/place-types";
import { getLang, t } from "../shared/i18n";
import { lootList, loadEnemies, loadFailed, loading, scrollSide, sideList } from "./arcs";
import { $opt, esc, fmt, help, link, wikiUrl } from "../shared/common";
import { bindGun, gun, gunPicker, killCells } from "./gun";
import { icon } from "../shared/icons";
import { showModel, stageHtml, viewer } from "../shared/viewer/stage";
import { seek, slideAt, SPAN, SPAN_ALL } from "../game/motion";
import type { Tone } from "../shared/viewer/viewer";
import { CAM, type Cam, cam, saveCam } from "../shared/settings/options";
import { V, idx } from "../shared/view";

type Key = Parameters<typeof t>[0];
let data: Places | null = null;
let models: PlaceModel[] = [];
/** Części wyróżnione na modelu (puste: wszystkie zwyczajnie). */
let sel = new Set<number>();
/** Te z nich, które są w oglądanym pokoju i układzie. */
let lit = new Set<number>();
/** Cały model bez kadłuba. */
let xray = false;
/** Wybrane warianty (cesarz): rodzaj → "route:1A". Zostają przy przejściu między miejscami. */
const pick: Record<string, string> = {};
/** Oglądane pomieszczenie (indeks w rooms, null: cały model) i czy kamera stoi w środku. */
let room: number | null = null, inside = false, plan = false;
/** Oglądany krok przy przyciskach. */
let step: number | null = null;
/** Ruch maszyn. W pokoju startuje sam, chyba że system prosi o ograniczenie ruchu; cały model rusza dopiero po kliknięciu. */
const calm = (): boolean => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const motion = { beams: true, path: true, room: !calm(), all: false, rate: 1 };
const RATES = [.25, .5, 1];
/** Części, które się ruszają, i maszyny ARC stojące w miejscu na stałe. */
const MOVING = ["press", "magnet", "piston", "carrier", "tower"], FOES = ["hydra", "turret", "fireball", "pop", "shredder"];

const arcLink = (id: string, label?: string): string => `<a class="wl" href="#arc-${id}">${esc(label ?? idx.D.arcs?.find(a => a.id === id)?.name[getLang()] ?? id)}</a>`;
/** [[Przedmiot]], [[arc:id|odmieniona nazwa]] i [[place:id|…]] w tekstach i18n. Teksty są nasze, więc HTML zostaje. */
export const rich = (s: string): string => s.replace(/\[\[(?:(arc|place):)?([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, kind: string | undefined, id: string, label?: string) =>
  kind === "arc" ? arcLink(id, label) : kind === "place" ? `<a class="wl" href="#place-${id}">${esc(label ?? id)}</a>` : link(id));

/** Kroki i zagrożenia: jeden punkt na linię; brak tekstu to pusty klucz. */
function points(id: string, kind: "how" | "danger", tag: "ol" | "ul"): string {
  const rows = t(`place.${id}.${kind}` as Key).split("\n").filter(Boolean);
  if (rows.length === 1) tag = "ul"; // jeden krok to nie kolejność
  return rows.length ? `<section class="arc-atk" aria-labelledby="pl-${kind}"><h2 id="pl-${kind}">${t(`place.${kind}`)}</h2><${tag} class="pl-steps">${rows.map(r => `<li>${rich(r)}</li>`).join("")}</${tag}></section>` : "";
}

const times = (a: number, b: number): string => a === b ? `${a}×` : `${a}–${b}×`;
type Group = [string, number, number][];
/** Przy wielu składach sama lista maszyn z zakresem sztuk; kto może nie przyjść, ma 0. */
export function mix(groups: Group[]): Group {
  const ids = [...new Set(groups.flat().map(k => k[0]))];
  return ids.map(id => {
    const n = groups.map(g => g.find(k => k[0] === id));
    return [id, Math.min(...n.map(k => k?.[1] ?? 0)), Math.max(...n.map(k => k?.[2] ?? 0))];
  });
}
const group = (g: Group): string => g.map(([id, a, b]) => `<span class="pl-m"><b>${times(a, b)}</b> ${arcLink(id)}</span>`).join(" ");
function defenders(p: Place): string {
  if (!p.guards && !p.waves) return "";
  const waves = (p.waves || []).map(w => {
    const many = w.groups.length > 3;
    const note = many ? t("place.wave.mix") : w.groups.length > 1 ? t("place.wave.one") : "";
    return `<div class="pl-wave"><h3>${t(`place.wave.${w.k}` as Key)}${note ? ` <span class="m">${note}</span>` : ""}</h3><ul>${(many ? [mix(w.groups)] : w.groups).map(g => `<li>${group(g)}</li>`).join("")}</ul></div>`;
  }).join("");
  return `<section class="arc-atk" aria-labelledby="pl-def"><h2 id="pl-def">${t("place.defenders")}</h2>
    ${p.guards ? `<p>${t("place.guards")} ${p.guards.map(g => arcLink(g)).join(", ")}</p>` : ""}${waves}</section>`;
}

/** Cele nie mają klas części jak maszyny, więc liczą się ×1. */
const target = (x: NonNullable<Place["targets"]>[number]) => ({ cls: "Normal" as const, hp: x.hp });
function targets(p: Place): string {
  if (!p.targets) return "";
  const hp = p.targets.some(x => x.hp), g = gun();
  const rows = p.targets.map((x, i) => { const [n, s] = killCells(target(x), g); return `<tr data-t="${i}"><td>${t(`place.t.${x.k}`)} <span class="arc-x">${x.n}×</span></td><td class="num"><b>${fmt(x.hp)}</b></td><td class="num k-n">${n}</td><td class="num k-s">${s}</td></tr>`; }).join("");
  return `<section class="arc-atk" aria-labelledby="pl-t"><h2 id="pl-t">${t("place.targets")}</h2>${hp ? gunPicker() : ""}
    ${hp ? `<div class="tblwrap"><table class="arc-t pl-t"><thead><tr><th>${t("place.th.target")}</th><th class="num">${t("arc.th.hp")}</th><th class="num">${t("arc.th.shots")}</th><th class="num">${t("arc.th.time")}</th></tr></thead><tbody>${rows}</tbody></table></div>`
      : `<ul>${p.targets.map(x => `<li><b>${x.n}×</b> ${t(`place.t.${x.k}`)} <span class="m">· ${t("place.noHp")}</span></li>`).join("")}</ul>`}</section>`;
}

export const TONE: Record<string, Tone> = { hull: "body", shield: "crit", yellow: "weak", signal: "weak", unstable: "crit", loot: "loot", breach: "loot", latch: "use", button: "use", slot: "use", entrance: "use", press: "crit", magnet: "crit", piston: "use", carrier: "use", tower: "use", hydra: "weak", turret: "weak", fireball: "weak", pop: "weak", shredder: "weak", cover: "use", final: "weak", cargo: "armor", inside: "armor", pillar: "armor", lift: "armor" };
/** Gdy model pokazuje coś innego, niż sugeruje nazwa miejsca. */
const NOTE: Record<string, Key> = { "harvester-payload": "place.model.relay", emperor: "place.model.emperor", probe: "place.model.probe" };
const modelOf = (p: Place): PlaceModel | undefined => models.find(m => m.id === p.id);
const partName = (k: string): string => FOES.includes(k) ? idx.D.arcs?.find(a => a.id === k)?.name[getLang()] ?? k : k === "shield" || k === "yellow" ? t(`place.t.${k}`) : t(`place.p.${k}` as Key);

/** Rodzaje wariantów w kolejności z pliku: [["route", ["route:1A", …]], …]. */
export function slots(m: PlaceModel): [string, string[]][] {
  const out = new Map<string, string[]>();
  for (const v of m.vars || []) { const s = v.k.split(":")[0]; out.set(s, [...out.get(s) || [], v.k]); }
  return [...out];
}
/** Zasady wybranej trasy (labirynty, maszyny, kolejność sal). */
export function ruleOf(m: PlaceModel, picked: Record<string, string> = pick): NonNullable<PlaceModel["routes"]>[string] | undefined {
  const all = slots(m).find(([s]) => s === "route")?.[1] || [];
  return m.routes?.[all.includes(picked.route) ? picked.route : all[0]];
}
/** Warianty rodzaju dostępne przy wybranej trasie: sala z celami (1A, 2B) nie ma labiryntu, 2A losuje tylko 2 i 3. */
const allowed = (m: PlaceModel, s: string, ks: string[], picked: Record<string, string>): string[] => s === "maze" ? ruleOf(m, picked)?.mazes ?? ks : ks;
/** Numery wybranych wariantów (od 1, jak klucze `by`); bez wyboru pierwszy dostępny z rodzaju. */
export function chosen(m: PlaceModel, picked: Record<string, string> = pick): number[] {
  return slots(m).map(([s, all]) => allowed(m, s, all, picked)).filter(ks => ks.length)
    .map(ks => m.vars!.findIndex(v => v.k === (ks.find(k => Object.values(picked).includes(k)) ?? ks[0])) + 1);
}
/** Pokoje po kolei: wspólny początek, środek trasy, ostatnia sala; na końcu te, do których ta trasa nie wpuszcza. */
const START = ["corridor", "piston", "shaft"];
export function roomOrder(m: PlaceModel, picked: Record<string, string> = pick): { on: number[]; off: number[] } {
  const all = m.rooms!.map((_, i) => i), rule = ruleOf(m, picked);
  if (!rule) return { on: all, off: [] };
  const on = [...START, ...rule.path, "final"].map(k => m.rooms!.findIndex(r => r.k === k));
  return { on, off: all.filter(i => !on.includes(i)) };
}
/** Sztuki części przy wybranych wariantach; 0: części teraz nie ma na modelu. */
export function countOf(m: PlaceModel, i: number, on: number[] = chosen(m)): number {
  const x = m.parts[i], extra = on.reduce((n, v) => n + (x.by?.[v]?.n ?? 0), 0);
  const there = m.model.groups.some(g => g[0] === i) || on.some(v => m.vars![v - 1].groups.some(g => g[0] === i));
  return there ? Math.max(x.n + extra, 1) : 0;
}
/** Części do wyróżnienia. Wnętrze to widok „Bez kadłuba”, a ostatnia sala jest na liście pomieszczeń, więc tu ich nie ma. */
export const marks = (m: PlaceModel): number[] => m.parts.flatMap((x, i) => !i || x.k === "inside" || m.rooms && x.k === "final" ? [] : [i]);

/* Cztery rodzaje kontrolek, każdy w swoim miejscu i o swoim wyglądzie:
   lista obok modelu: gdzie jesteś; ramka modelu: jak patrzysz; listy rozwijane: układ z rajdu; pola wyboru: co wyróżnić. */
const chip = (m: PlaceModel, i: number): string => {
  const x = m.parts[i], n = countOf(m, i), on = sel.has(i);
  return `<span class="box" aria-hidden="true">${on ? icon("check", 12) : ""}</span><span class="arc-sw ${TONE[x.k]}" aria-hidden="true"></span><span class="cn">${partName(x.k)}</span>${n > 1 ? `<span class="cc">${n}×</span>` : ""}`;
};
const picker = (id: string, label: string, opts: [string, string, boolean][], attr = ""): string =>
  `<label class="ctl" for="${id}">${label} <span class="selw"><select class="field" id="${id}"${attr}>${opts.map(([v, l, on]) => `<option value="${v}"${on ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>${icon("chevron", 12, "cv")}</span></label>`;
const roomName = (k: string, mazes?: string[]): string => t(`place.room.${k === "maze" && mazes && !mazes.length ? "targets" : k}` as Key);
const nameAt = (m: PlaceModel, i: number | null): string => i === null ? t("place.room.all") : roomName(m.rooms![i].k, ruleOf(m)?.mazes);
function roomList(m: PlaceModel): string {
  const { on, off } = roomOrder(m), b = (i: number | null) => `<li><button data-room="${i ?? ""}"${i === room ? ` aria-current="true"` : ""}>${nameAt(m, i)}</button></li>`;
  return `<ul>${b(null)}</ul><ol>${on.map(b).join("")}</ol>${off.length ? `<h3>${t("place.rooms.off")}</h3><ul>${off.map(b).join("")}</ul>` : ""}`;
}
function roomPick(m: PlaceModel): string {
  const { on, off } = roomOrder(m), o = (i: number): string => `<option value="${i}"${i === room ? " selected" : ""}>${esc(nameAt(m, i))}</option>`;
  return `<option value="">${t("place.room.all")}</option>${on.map(o).join("")}${off.length ? `<optgroup label="${esc(t("place.rooms.off"))}">${off.map(o).join("")}</optgroup>` : ""}`;
}
const routeKey = (m: PlaceModel, picked: Record<string, string> = pick): string => m.vars![chosen(m, picked)[0] - 1].k;
/** Maszyny stojące na stałe w trasie (i pokoju): [id, od, do, ile grup, z ilu miejsc]. Grupy mieszane dokładają się do każdej maszyny z osobna. */
export function foes(m: PlaceModel, route: string, k?: string): [string, number, number, number, number][] {
  const out = new Map<string, [number, number, number, number]>();
  for (const s of m.spawns || []) {
    const [n, of] = s.n[route] || [0, 0];
    if (!n || k && s.room !== k) continue;
    for (const [id, a, b] of s.mix) {
      const x = out.get(id) || [0, 0, 0, 0], own = id === s.k;
      out.set(id, [x[0] + a * n, x[1] + b * n, x[2] + (own ? n : 0), x[3] + (own ? of : 0)]);
    }
  }
  return [...out].map(([id, x]) => [id, ...x]);
}
function foeFacts(m: PlaceModel): string {
  const key = routeKey(m), here = room === null ? null : m.rooms![room].k;
  const list = (h: string, l: ReturnType<typeof foes>): string => `<h3>${h}</h3>${l.length ? `<dl class="pl-facts">${l.map(([id, a, b, n, of]) =>
    `<div><dt>${arcLink(id)}${of > n ? ` <span>${t("place.foes.spots", { n: of })}</span>` : ""}</dt><dd>${a === b ? a : `${a}–${b}`}</dd></div>`).join("")}</dl>` : `<p class="note">${t("place.foes.none")}</p>`}`;
  return (here ? list(t("place.foes.here"), foes(m, key, here)) : "") + list(t("place.foes.all"), foes(m, key));
}
/** Wybór układu i to, co z niego wynika. Labirynty tylko te, które ta trasa losuje. */
function raidPicks(m: PlaceModel): string {
  const on = chosen(m).map(v => m.vars![v - 1].k);
  return slots(m).map(([s, all]) => {
    const ks = allowed(m, s, all, pick);
    return picker(`pl-var-${s}`, t(`place.var.${s}` as Key), ks.length ? ks.map(k => [k, k.split(":")[1], on.includes(k)]) : [["", t("place.var.none"), true]], ` data-var="${s}"${ks.length > 1 ? "" : " disabled"}`);
  }).join("") + (m.spawns ? `<div id="pl-foes">${foeFacts(m)}</div>` : "");
}
const raid = (m: PlaceModel): string => `<section class="pl-raid" aria-labelledby="pl-raid"><h2 id="pl-raid">${t("place.raid")}</h2><p class="note">${t("place.raid.note")}</p><div id="pl-picks">${raidPicks(m)}</div></section>`;
/** Graf tras: wspólny początek, tor na trasę, wspólny koniec. */
function routeMap(m: PlaceModel): string {
  const cur = chosen(m)[0], node = (k: string, sub = "", route = "", mazes?: string[]): string => {
    const i = m.rooms!.findIndex(r => r.k === k);
    return `<button class="pl-node" data-k="${k}" data-go="${i}" data-route="${route}"${i === room && (!route || route === m.vars![cur - 1].k) ? ` aria-current="true"` : ""}><b>${roomName(k, mazes)}</b>${sub ? `<small>${sub}</small>` : ""}</button>`;
  };
  const who = (k: string, key: string): string => foes(m, key, k).map(f => `${partName(f[0])} ${f[1] === f[2] ? f[1] : `${f[1]}–${f[2]}`}`).join(", ");
  const lanes = Object.entries(m.routes!).map(([key, r]) => {
    const sub = (k: string): string => k === "maze" ? r.mazes.length ? t("place.map.mazes", { v: r.mazes.map(x => x.split(":")[1]).join(", ") }) : t("place.map.targets") : k === "lasers" ? t("place.map.cover", { n: r.cover }) : "";
    const name = key.split(":")[1], on = m.vars![cur - 1].k === key;
    return `<li class="pl-lane${on ? " on" : ""}"><button class="pl-lane-n" data-route="${key}" aria-pressed="${on}" aria-label="${t("place.var.route")} ${name}">${name}</button><ol>${r.path.filter(k => k !== "tunnels").map(k => `<li>${node(k, [sub(k), who(k, key)].filter(Boolean).join("</small><small>"), key, r.mazes)}</li>`).join("")}</ol></li>`;
  }).join("");
  return `<div class="pl-map-in"><ol class="pl-ends">${START.map(k => `<li>${node(k, who(k, routeKey(m)))}</li>`).join("")}</ol><ul class="pl-lanes">${lanes}</ul><div class="pl-ends">${node("final")}</div></div>`;
}
const inLasers = (m: PlaceModel): boolean => !!m.lasers && room !== null && m.rooms![room].k === m.lasers.room;
const runs = (): boolean => room === null ? motion.all : motion.room;
const span = (m: PlaceModel): number => inLasers(m) ? SPAN : SPAN_ALL;
const dec = (n: number): string => n.toLocaleString(getLang(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** Promienie wewnętrzne w chwili t: odległość od osi w metrach i czy się zbliżają. */
function innerAt(m: PlaceModel, t: number): { r: number; closing: boolean } {
  const keys = (m.lasers!.movers.find(x => "slide" in x) as { keys: number[] }).keys;
  return { r: FAR - (FAR - NEAR) * slideAt(t, keys), closing: t % keys[2] < keys[1] };
}
const FAR = 7, NEAR = 1.3; // m od osi
/** Opis chwili: czas, a w sali laserów także położenie promieni. */
function say(m: PlaceModel, time: number): string {
  const secs = `${dec(Math.floor((time % span(m)) * 10) / 10)} s`;
  if (!inLasers(m)) return secs;
  const { r, closing } = innerAt(m, time);
  return `${secs} · ${t(closing ? "place.laser.in" : "place.laser.out", { r: dec(r) })}${viewer?.cover.length ? ` · ${t("place.laser.cover", { n: viewer.blocked, all: m.lasers!.beams.length })}` : ""}`;
}
const playBtn = (): string => `${icon(runs() ? "pause" : "play", 14)}<span>${t(runs() ? "place.motion.pause" : "place.motion.play")}</span>`;
/** Oś czasu. W sali laserów krzywa nad suwakiem to odległość promieni wewnętrznych od osi sali. */
function timeLine(m: PlaceModel): string {
  const W = 480, y = (r: number): number => 4 + (FAR - r) / (FAR - NEAR) * 32, lz = inLasers(m), at = viewer?.time ?? 0, max = span(m);
  const pts = lz ? Array.from({ length: SPAN * 5 + 1 }, (_, i) => `${i / (SPAN * 5) * W},${y(innerAt(m, i / 5).r).toFixed(1)}`).join(" ") : "";
  return `<div class="pl-time${lz ? " lz" : ""}">${lz ? `<div class="pl-time-y" aria-hidden="true"><span>${FAR} m</span><span>${dec(NEAR)} m</span></div>` : ""}
    <div class="pl-time-t">${lz ? `<svg viewBox="0 0 ${W} 40" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}"/><line id="pl-now" x1="0" x2="0" y1="0" y2="40"/></svg>` : ""}
    <input type="range" id="pl-t" min="0" max="${max}" step="0.1" value="${at % max}" aria-label="${t("place.motion.time")}"></div></div>
    <p class="pl-say" id="pl-say">${say(m, at)}</p>`;
}
/** Panel ruchu pod modelem; moving: ruchome części, które widać w tym miejscu. */
function motionBox(m: PlaceModel, moving: number[]): string {
  const box = (k: string, on: boolean, name: string): string => `<li><button class="chip" data-motion="${k}" aria-pressed="${on}"><span class="box" aria-hidden="true">${on ? icon("check", 12) : ""}</span><span class="cn">${name}</span></button></li>`;
  const lz = inLasers(m), all = moving.length > 0 && moving.every(i => sel.has(i));
  return `<div class="pl-lz-h"><button class="btn sm" data-motion="play">${playBtn()}</button>
    <div class="seg" role="group" aria-label="${t("place.motion.rate")}">${RATES.map(r => `<button data-rate="${r}" aria-pressed="${motion.rate === r}">${r.toLocaleString(getLang())}×</button>`).join("")}</div>
    <ul class="chips">${lz ? box("beams", motion.beams, t("place.laser.beams")) : ""}${box("path", motion.path, t("place.motion.path"))}${moving.length ? box("mark", all, t("place.motion.mark")) : ""}</ul></div>
    ${timeLine(m)}${lz ? `<ul class="pl-mv"><li>${t("place.laser.dmg")}</li><li>${t("place.laser.block")}</li></ul><p class="note">${t("place.laser.note")}</p>` : ""}
    ${moving.length ? `<ul class="pl-mv">${moving.map(i => { const k = m.parts[i].k; return `<li><b>${partName(k)}</b> ${t(`place.mv.${k}` as Key)}</li>`; }).join("")}</ul>` : ""}`;
}
/** Suwak, kreska i opis po zmianie czasu. */
function timeNow(m: PlaceModel, time: number): void {
  const r = $opt("#pl-t") as HTMLInputElement | null, l = $opt("#pl-now"), s = $opt("#pl-say"), at = time % span(m), text = say(m, time);
  if (r) { r.value = String(at); r.setAttribute("aria-valuetext", text); }
  if (l) l.setAttribute("transform", `translate(${at / SPAN * 480} 0)`);
  if (s && s.textContent !== text) s.textContent = text;
}
/** Części, które w danym kroku zostają pełne; reszta jest przezroczysta. */
export const STEP_PARTS: Record<string, string[]> = { lift: ["button"], three: ["button", "shield"], pair: ["shield"], bridge: ["button"], ladder: ["button"], deck: ["shield"], doors: ["yellow"], inner: ["shield", "latch"], latch: ["latch"], drum: ["latch"] };
/** Kroki przy przyciskach: pasek pod modelem i lista na stronie. */
const people = (n: number): string => `<span class="pl-who" data-n="${n}">${t(n === 1 ? "place.step.one" : "place.step.many", { n })}</span>`;
const stepText = (k: string): string => `<p>${rich(t(`place.step.${k}.do` as Key))}</p><p class="pl-opens"><b>${t("place.step.opens")}</b> ${rich(t(`place.step.${k}.opens` as Key))}</p>`;
function stepBox(m: PlaceModel): string {
  const l = m.steps!, s = step === null ? null : l[step], go = (d: number, ic: "prev" | "next"): string => { const to = step! + d; return `<button class="btn sm" data-step="${to}"${l[to] ? "" : " disabled"}>${t(`place.step.${ic}`)}</button>`; };
  if (!s) return "";
  return `<div class="pl-lz-h"><b>${step! + 1}/${l.length} ${t(`place.step.${s.k}` as Key)}</b>${people(s.who)}<span class="pl-step-b">${go(-1, "prev")}${go(1, "next")}<button class="btn sm ghost" data-step="">${t("place.step.close")}</button></span></div>${stepText(s.k)}`;
}
const stepList = (m: PlaceModel): string => `<section class="arc-atk" aria-labelledby="pl-steps"><h2 id="pl-steps">${t("place.steps")}</h2><p class="note">${t("place.steps.note")}</p><ol class="pl-steps pl-steplist" id="pl-steplist">${
  m.steps!.map((s, i) => `<li><button class="pl-stepb" data-step="${i}" aria-pressed="${i === step}"><b>${t(`place.step.${s.k}` as Key)}</b>${people(s.who)}</button>${stepText(s.k)}</li>`).join("")}</ol></section>`;
function goStep(p: Place, next: number | null): void {
  const m = modelOf(p)!, box = $opt("#pl-step"), had = box?.contains(document.activeElement);
  if (next !== null) { sel.clear(); if (room !== null) goTo(p, null, false); }
  step = next;
  if (box) { box.hidden = next === null; box.innerHTML = stepBox(m); }
  each("#pl-steplist [data-step]", b => b.setAttribute("aria-pressed", String(Number(b.dataset.step) === step)));
  mark(p);
  viewer?.showStep(next === null ? null : m.steps![next]);
  if (next === null) viewer?.reset();
  if (had) (box!.querySelector<HTMLElement>("[data-step]:not([disabled])") ?? $opt("#arc-reset"))?.focus({ preventScroll: true });
}
type Look = "out" | "xray" | "top" | "plan" | "inside";
/** Sposoby patrzenia. Zawsze te same: „przekrój” i „od środka” z całego modelu wchodzą do pierwszego pokoju. */
const looks = (m: PlaceModel): [Look, boolean][] => [["out", room === null && !xray], ["xray", room === null && xray],
  ...(m.rooms ? [["top", room !== null && !inside && !plan], ["plan", plan], ["inside", inside]] as [Look, boolean][] : [])];
const lookSeg = (m: PlaceModel): string => looks(m).map(([k, on]) => `<button data-look="${k}" aria-pressed="${on}">${t(`place.look.${k}`)}</button>`).join("");
const pct = (k: keyof Cam): string => `${Math.round(cam[k] * 100)}%`;
const camSet = (m: PlaceModel): string => `<details class="pl-cam"><summary>${t("place.cam")}${icon("chevron", 12)}</summary><div>${
  (["turn", "zoom", ...(m.rooms ? ["walk"] : [])] as (keyof Cam)[]).map(k => `<label class="pl-cam-${k}"><span>${t(`place.cam.${k}`)}</span><input type="range" data-cam="${k}" min="20" max="300" step="10" value="${Math.round(cam[k] * 100)}"><output>${pct(k)}</output></label>`).join("")}
  <button class="btn sm ghost" id="pl-cam0">${t("place.cam.reset")}</button></div></details>`;
const hint = (big = true): string => t(inside ? "place.hint.inside" : room !== null ? "place.hint.room" : big ? "place.hint.all" : "place.hint.small");
function modelView(p: Place): string {
  const m = modelOf(p);
  if (!m) return "";
  sel = new Set(); lit = new Set(); xray = inside = plan = false; room = step = null;
  const [w, , d] = m.model.size.map(s => s / 100), size = Math.max(w, d), ms = marks(m), look = m.parts.length > 2;
  return `<div class="pl-view${m.rooms ? " has-rooms" : ""}">
    <div class="pl-frame">
      ${look ? `<div class="pl-head">
        ${m.rooms ? `<strong class="pl-where" id="pl-where">${t("place.room.all")}</strong><label class="ctl" for="pl-room">${t("place.rooms")} <span class="selw"><select class="field" id="pl-room">${roomPick(m)}</select>${icon("chevron", 12, "cv")}</span></label>` : ""}
        <label class="pl-cut" hidden>${t("place.cut")} <input type="range" id="pl-cut" min="5" max="100" value="100"></label>
        <div class="pl-look" role="group" aria-labelledby="pl-look"><span id="pl-look">${t("place.look")}</span><div class="seg" id="pl-seg">${lookSeg(m)}</div></div>
      </div>` : ""}
      ${stageHtml()}
      ${m.movers ? `<section class="pl-lz" id="pl-motion" aria-label="${t("place.motion")}" hidden></section>` : ""}
      ${m.steps ? `<section class="pl-lz" id="pl-step" aria-label="${t("place.steps")}" aria-live="polite" hidden></section>` : ""}
      <div class="pl-foot"><p class="note" id="pl-hint">${hint(m.parts.some(x => x.at))}</p><button class="btn sm ghost" id="arc-reset">${t("arc.reset")}</button></div>
      ${camSet(m)}
    </div>
    ${m.rooms || m.vars ? `<div class="pl-side">${m.rooms ? `<nav class="pl-rooms" aria-labelledby="pl-rooms"><h2 id="pl-rooms">${t("place.rooms")}</h2><div id="pl-roomlist">${roomList(m)}</div></nav>` : ""}${m.vars ? raid(m) : ""}</div>` : ""}
    <div class="pl-marks">
      ${ms.length ? `<h2 id="pl-marks">${t("place.marks")}</h2><ul class="chips" aria-labelledby="pl-marks">${ms.map(i => `<li${countOf(m, i) ? "" : " hidden"}><button class="chip" data-part="${i}" aria-pressed="false">${chip(m, i)}</button></li>`).join("")}</ul>` : ""}
      <p class="note">${t("place.model.size", { n: fmt(size < 10 ? Math.round(size * 10) / 10 : Math.round(size)) })}${NOTE[p.id] ? ` ${t(NOTE[p.id])}` : ""}</p>
    </div>
    ${m.routes ? `<section class="pl-map" aria-labelledby="pl-map"><h2 id="pl-map">${t("place.map")}</h2><p class="note">${t("place.map.note")}</p><div class="pl-map-s" id="pl-mapbox">${routeMap(m)}</div></section>` : ""}</div>`;
}
/** Etykieta na modelu: wskazana część, a bez wskazania wybrana. */
function tip(p: Place, part: number | null): void {
  const el = $opt("#arc-tip"), i = part ?? (lit.size === 1 ? [...lit][0] : null);
  if (!el) return;
  el.hidden = !i;
  if (!i) return;
  const m = modelOf(p)!, x = m.parts[i], hp = p.targets?.find(y => y.k === x.k)?.hp, n = countOf(m, i);
  el.innerHTML = `<span class="arc-sw ${TONE[x.k]}" aria-hidden="true"></span><span>${partName(x.k)}</span>${hp ? `<span><b>${fmt(hp)}</b> HP</span>` : ""}${n > 1 && room === null ? `<span class="m">${n}×</span>` : ""}`; // liczba jest dla całego modelu
}
const each = (q: string, f: (b: HTMLElement) => void): void => document.querySelectorAll<HTMLElement>(`.pl-view ${q}`).forEach(f);
/** Stan kontrolek i modelu po zmianie wyróżnienia albo prześwietlenia. */
function mark(p: Place): void {
  const m = modelOf(p)!, here = room === null ? null : viewer?.here;
  const there = (i: number): boolean => countOf(m, i) > 0 && (!here || here.has(i));
  lit = new Set([...sel].filter(there)); // zaznaczenie zostaje, gdy pokój go nie ma: wróci w następnym
  viewer?.focus(lit.size ? lit : step !== null && room === null ? new Set(m.parts.flatMap((x, i) => STEP_PARTS[m.steps![step!].k].includes(x.k) ? [i] : [])) : xray && room === null ? new Set(m.parts.map((_, i) => i).slice(1)) : null);
  each("[data-part]", b => {
    const i = Number(b.dataset.part);
    b.innerHTML = chip(m, i);
    b.setAttribute("aria-pressed", String(sel.has(i)));
    b.parentElement!.hidden = !there(i);
  });
  $opt("#pl-marks")?.toggleAttribute("hidden", !marks(m).some(there));
  markMotion(m);
  tip(p, null);
}
/** Wybrane warianty na model; pola wyróżnienia pokazują, ile sztuk jest teraz. */
function applyVars(p: Place): void {
  const m = modelOf(p)!, on = chosen(m), picks = $opt("#pl-picks"), had = document.activeElement?.id;
  if (!m.vars) return;
  if (picks) { picks.innerHTML = raidPicks(m); if (had) picks.querySelector<HTMLElement>(`#${CSS.escape(had)}`)?.focus({ preventScroll: true }); }
  redrawRooms(m);
  const files = new Map(m.vars.map((v, j) => [v.k, { file: `place-${p.id}-${v.k.replace(":", "-")}`, chunk: v, dots: m.parts.map(x => x.by?.[j + 1]?.at) }]));
  void viewer?.show(new Set(on.map(v => m.vars![v - 1].k)), files).then(() => { if (V.place === p.id && $opt("#pl-marks")) mark(p); }); // nowy układ mógł dołożyć coś do pokoju
  mark(p);
}
/** Lista pokoi, lista rozwijana i graf po zmianie pokoju albo trasy; fokus wraca na ten sam przycisk. */
function redrawRooms(m: PlaceModel): void {
  if (!m.rooms) return;
  const a = document.activeElement as HTMLElement | null, box = a?.closest<HTMLElement>("#pl-roomlist, #pl-mapbox")?.id, d = a?.dataset;
  const l = $opt("#pl-roomlist"), s = $opt("#pl-room") as HTMLSelectElement | null, g = $opt("#pl-mapbox"), w = $opt("#pl-where");
  if (l) l.innerHTML = roomList(m);
  if (s) { s.innerHTML = roomPick(m); s.value = String(room ?? ""); }
  if (g && m.routes) g.innerHTML = routeMap(m);
  if (w) w.textContent = nameAt(m, room);
  if (box && d) document.querySelector<HTMLElement>(d.room !== undefined ? `#${box} [data-room="${d.room}"]` : `#${box} [data-route="${d.route}"]${d.go ? `[data-go="${d.go}"]` : ".pl-lane-n"}`)?.focus({ preventScroll: true });
}
const movingHere = (m: PlaceModel): number[] => { const here = room === null ? null : viewer?.here; return m.parts.flatMap((x, i) => MOVING.includes(x.k) && countOf(m, i) > 0 && (!here || here.has(i)) ? [i] : []); };
/** Panel ruchu: jest tam, gdzie coś się rusza, a promienie tylko w sali laserów. */
function markMotion(m: PlaceModel): void {
  const box = $opt("#pl-motion"), d = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>("#pl-motion button")?.dataset;
  if (!box) return;
  const moving = movingHere(m), on = moving.length > 0 || inLasers(m);
  box.hidden = !on;
  if (on) box.innerHTML = motionBox(m, moving);
  if (d) box.querySelector<HTMLElement>(d.rate ? `[data-rate="${d.rate}"]` : `[data-motion="${d.motion}"]`)?.focus({ preventScroll: true });
  if (viewer && m.lasers?.cover && m.routes) viewer.cover = m.lasers.cover[m.routes[routeKey(m)].cover - 1];
  if (viewer) viewer.onTime = on ? time => timeNow(m, time) : null;
  viewer?.showMotion(on ? { lasers: inLasers(m), beams: motion.beams, path: motion.path, move: runs(), rate: motion.rate } : null);
}
/** Sala laserów to zamknięta rura, więc przekrój zaczyna się od połowy. */
const startCut = (m: PlaceModel): number => m.lasers && room !== null && m.rooms![room].k === m.lasers.room ? .5 : 1;
/** Gdzie jesteś i jak patrzysz; kamerę ustawia goTo. */
function markRoom(p: Place): void {
  const m = modelOf(p)!, h = $opt("#pl-hint"), c = $opt("#pl-cut") as HTMLInputElement | null;
  redrawRooms(m);
  const foe = $opt("#pl-foes");
  if (foe) foe.innerHTML = foeFacts(m);
  const seg = $opt("#pl-seg"), had = seg?.contains(document.activeElement);
  if (seg) seg.innerHTML = lookSeg(m);
  if (had) seg?.querySelector<HTMLElement>("[aria-pressed=true]")?.focus({ preventScroll: true });
  if (c) { c.closest("label")!.hidden = room === null || inside; c.value = String(startCut(m) * 100); } // nowy pokój i wejście do środka zaczynają od całości
  if (h) h.textContent = hint();
  $opt(".pl-view")?.classList.toggle("in-room", room !== null); // liczby sztuk są dla całego modelu
}
function goTo(p: Place, next: number | null, within: boolean): void {
  room = next;
  inside = within && next !== null;
  if (inside || room === null) plan = false;
  viewer?.enterRoom(room === null ? null : modelOf(p)!.rooms![room], inside, plan);
  if (room !== null && !inside) viewer?.cut(startCut(modelOf(p)!));
  mark(p);
  markRoom(p);
}
function bindModel(p: Place): void {
  const m = modelOf(p);
  if (!m) return;
  const ms = marks(m), rs = $opt("#pl-room") as HTMLSelectElement | null, cut = $opt("#pl-cut") as HTMLInputElement | null, r = $opt("#arc-reset");
  const to = (v: string): void => goTo(p, v ? Number(v) : null, inside);
  const list = $opt("#pl-roomlist"), graph = $opt("#pl-mapbox"), mv = $opt("#pl-motion");
  if (list) list.onclick = e => { const b = (e.target as HTMLElement).closest<HTMLElement>("[data-room]"); if (b) to(b.dataset.room!); };
  if (graph) {
    graph.onclick = e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>("[data-route]");
      if (!b) return;
      if (b.dataset.route && b.dataset.route !== m.vars![chosen(m)[0] - 1].k) { pick.route = b.dataset.route; applyVars(p); }
      if (!b.dataset.go) return;
      to(b.dataset.go);
      $opt(".pl-frame")?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    };
    // ta sama sala we wszystkich trasach
    const same = (e: Event, on: boolean): void => { const k = (e.target as HTMLElement).closest<HTMLElement>("[data-k]")?.dataset.k; each(".pl-node", n => n.classList.toggle("same", on && n.dataset.k === k)); };
    graph.onpointerover = e => same(e, true);
    graph.onpointerleave = e => same(e, false);
  }
  if (mv) {
    mv.onclick = e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>("button"), k = b?.dataset.motion;
      if (!b) return;
      if (b.dataset.rate) motion.rate = Number(b.dataset.rate);
      else if (k === "beams" || k === "path") motion[k] = !motion[k];
      else if (k === "play") motion[room === null ? "all" : "room"] = !runs();
      else { const l = movingHere(m), all = l.every(i => sel.has(i)); for (const i of l) if (all) sel.delete(i); else sel.add(i); mark(p); return; }
      markMotion(m);
    };
    mv.oninput = e => {
      const at = Number((e.target as HTMLInputElement).value); // przed pauzą, bo ona ustawia suwak na bieżący czas
      // przewijanie zatrzymuje ruch, inaczej suwak uciekałby spod palca
      if (runs()) { // bez przerysowania panelu, bo palec trzyma suwak
        motion[room === null ? "all" : "room"] = false;
        const play = mv.querySelector("[data-motion=play]");
        if (play) play.innerHTML = playBtn();
        viewer?.showMotion({ lasers: inLasers(m), beams: motion.beams, path: motion.path, move: false, rate: motion.rate });
      }
      viewer?.timeAt(seek(viewer.time, at, span(m)));
    };
  }
  if (rs) rs.onchange = () => to(rs.value);
  for (const box of [$opt("#pl-step"), $opt("#pl-steplist")]) if (box) box.onclick = e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-step]");
    if (!b) return;
    goStep(p, b.dataset.step ? Number(b.dataset.step) : null);
    if (box.id === "pl-steplist") $opt(".pl-frame")?.scrollIntoView({ block: "center", behavior: calm() ? "auto" : "smooth" });
  };
  const seg = $opt("#pl-seg");
  if (seg) seg.onclick = e => {
    const k = (e.target as HTMLElement).closest<HTMLElement>("[data-look]")?.dataset.look as Look | undefined;
    if (!k) return;
    if (k === "out" || k === "xray") {
      xray = k === "xray";
      if (room !== null) goTo(p, null, false); else { mark(p); markRoom(p); }
      return;
    }
    if (looks(m).some(([x, on]) => x === k && on)) return;
    plan = k === "plan";
    goTo(p, room ?? 0, k === "inside");
    if (inside) viewer?.canvas.focus({ preventScroll: true });
  };
  if (cut) cut.oninput = () => viewer?.cut(Number(cut.value) / 100);
  const picks = $opt("#pl-picks");
  if (picks) picks.onchange = e => { const b = e.target as HTMLSelectElement; pick[b.dataset.var!] = b.value; applyVars(p); };
  const setCam = (k: keyof Cam, v: number): void => { cam[k] = v; saveCam(); viewer?.speed(); };
  each("[data-cam]", b => {
    const k = b.dataset.cam as keyof Cam, r = b as HTMLInputElement;
    r.oninput = () => { setCam(k, Number(r.value) / 100); r.nextElementSibling!.textContent = pct(k); };
  });
  const r0 = $opt("#pl-cam0");
  if (r0) r0.onclick = () => each("[data-cam]", b => {
    const k = b.dataset.cam as keyof Cam;
    setCam(k, CAM[k]); (b as HTMLInputElement).value = String(CAM[k] * 100); b.nextElementSibling!.textContent = pct(k);
  });
  const hover = (i: number | null): void => { viewer?.highlight(i || null); tip(p, i); };
  each("[data-part]", b => {
    const i = Number(b.dataset.part);
    b.onclick = () => { if (!sel.delete(i)) sel.add(i); mark(p); };
    b.onpointerenter = () => hover(i);
    b.onpointerleave = () => hover(null);
  });
  if (r) r.onclick = () => viewer?.reset();
  void showModel({ file: `place-${p.id}`, name: p.name[getLang()], model: m.model, tones: m.parts.map(y => TONE[y.k]), dots: m.parts.map(y => y.at), movers: m.movers, ready: () => { if (viewer) { viewer.walls = new Set(m.parts.flatMap((y, i) => y.k === "inside" || y.k === "final" ? [i] : [])); viewer.pins = new Set(m.parts.flatMap((y, i) => FOES.includes(y.k) ? [i] : [])); } applyVars(p); if (m.lasers) void viewer?.loadLasers(m.lasers, `place-${p.id}-lasers`); if (room !== null) goTo(p, room, inside); },
    off: [".pl-view button", ".pl-view select", ".pl-stepb"] },
    { hover, inside: on => { inside = on; plan = false; if (!on) viewer?.cut(startCut(m)); markRoom(p); },
      // klik w część na modelu wyróżnia tylko ją, drugi klik albo klik w tło pokazuje wszystko
      pick: i => { sel = i && ms.includes(i) && !(lit.size === 1 && lit.has(i)) ? new Set([i]) : new Set(); mark(p); } });
}

const current = (): Place => data!.places.find(p => p.id === V.place) ?? data!.places[0];

export function renderPlace(): string {
  if (!data) return loading();
  const p = current(), info = idx.D.places?.find(x => x.id === p.id), l = getLang();
  return `<div class="arcs">${sideList("place", p.id)}
    <div class="arc-main">
      <header class="arc-h"><h1>${esc(p.name[l])}</h1><p class="arc-hp">${p.maps.map(m => esc(data!.maps[m][l])).join(", ")}</p></header>
      <p class="pl-lead">${rich(t(`place.${p.id}.lead` as Key))}</p>
      ${modelView(p)}
      <div class="arc-cols pl-cols">
        <div class="arc-data">${modelOf(p)?.steps ? stepList(modelOf(p)!) : points(p.id, "how", "ol")}${points(p.id, "danger", "ul")}</div>
        <div class="arc-data">${lootList(info?.loot || [])}${targets(p)}${defenders(p)}</div>
      </div>
      <div>${help("places", t("place.line", { v: esc(data.version) }), t("place.how.note"))}
      ${info?.wiki ? `<p><a class="btn sm" href="${wikiUrl(info.wiki)}" target="_blank" rel="noopener">${t("head.wiki")}${icon("external", 14)}</a></p>` : ""}</div>
    </div></div>`;
}

/** W repo opis modeli jest bez położeń stałych maszyn (EXTRACTING.md §8). Pełny, z data/local/, widać tylko w serwerze deweloperskim. */
const local = import.meta.env.DEV ? import.meta.glob<{ default: unknown }>("../../../data/local/place-models.json") : {};
const placeModels = (): Promise<{ default: unknown }> => (Object.values(local)[0] ?? (() => import("../../../data/place-models.json")))();
const load = async (): Promise<void> => {
  const [m, g] = await Promise.all([import("../../../data/places.json"), placeModels(), loadEnemies()]);
  data = m.default as unknown as Places; models = g.default as unknown as PlaceModel[];
};
/** #places: wszystkie miejsca z mapami, na których stoją. */
export function renderPlaces(): string {
  if (!data) return loading();
  const l = getLang(), plain = (s: string): string => s.replace(/\[\[(?:\w+:)?([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, id: string, label?: string) => label ?? id);
  return `<header class="arc-h"><h1>${t("place.title")}</h1></header><ul class="pl-all">${data.places.map(p =>
    `<li><a href="#place-${p.id}"><b>${esc(p.name[l])}</b><span class="hp">${p.maps.map(m => esc(data!.maps[m][l])).join(", ")}</span><span class="d">${plain(t(`place.${p.id}.lead` as Key))}</span></a></li>`).join("")}</ul>`;
}
export function bindPlaces(redraw: () => void): void {
  if (!data) load().then(() => { if (V.view === "places") redraw(); }).catch(loadFailed);
}

export function bindPlace(redraw: () => void): void {
  if (!data) {
    load().then(() => { if (V.view === "arcs" && V.place) redraw(); }).catch(loadFailed);
    return;
  }
  const p = current();
  document.title = `${p.name[getLang()]} · ${t("place.title")} · ARC Raiders Crafting Atlas`;
  scrollSide();
  bindModel(p);
  bindGun(() => {
    for (const tr of document.querySelectorAll<HTMLElement>("tr[data-t]")) {
      const [n, s] = killCells(target(p.targets![Number(tr.dataset.t)]), gun());
      $opt(`tr[data-t="${tr.dataset.t}"] .k-n`)!.textContent = n;
      $opt(`tr[data-t="${tr.dataset.t}"] .k-s`)!.textContent = s;
    }
  });
}
