/* ---------- a place with ARC loot (#place-<id>): how to get in, what to break, who defends it, loot ---------- */
// places.json ładuje się dopiero tutaj. Opisy wejścia są w i18n (place.<id>.*), łup w data.json.
import type { Place, PlaceModel, Places } from "../data/types";
import { getLang, t } from "../i18n";
import { lootList, loadEnemies, loadFailed, loading, scrollSide, sideList } from "./arcs";
import { $opt, esc, fmt, help, link, wikiUrl } from "./common";
import { bindGun, gun, gunPicker, killCells } from "./gun";
import { icon } from "./icons";
import { showModel, stageHtml, viewer } from "./stage";
import type { Tone } from "./arc3d";
import { V, idx } from "./view";

type Key = Parameters<typeof t>[0];
let data: Places | null = null;
let models: PlaceModel[] = [];
/** Co świeci na modelu: numer części, "xray" (wszystko poza kadłubem) albo nic. */
let sel: number | "xray" | null = null;
/** Wybrane warianty (cesarz): rodzaj → "route:1A". Zostają przy przejściu między miejscami. */
const pick: Record<string, string> = {};
/** Oglądane pomieszczenie (indeks w rooms, null: cały model) i czy kamera stoi w środku. */
let room: number | null = null, inside = false;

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

export const TONE: Record<string, Tone> = { hull: "body", shield: "crit", yellow: "weak", signal: "weak", unstable: "crit", loot: "loot", breach: "loot", latch: "use", button: "use", slot: "use", entrance: "use", trap: "crit", final: "weak", cargo: "armor", inside: "armor", pillar: "armor", lift: "armor" };
/** Gdy model pokazuje coś innego, niż sugeruje nazwa miejsca. */
const NOTE: Record<string, Key> = { "harvester-payload": "place.model.relay", emperor: "place.model.emperor", probe: "place.model.probe" };
const modelOf = (p: Place): PlaceModel | undefined => models.find(m => m.id === p.id);
const partName = (k: string): string => k === "shield" || k === "yellow" ? t(`place.t.${k}`) : t(`place.p.${k}` as Key);

/** Rodzaje wariantów w kolejności z pliku: [["route", ["route:1A", …]], …]. */
export function slots(m: PlaceModel): [string, string[]][] {
  const out = new Map<string, string[]>();
  for (const v of m.vars || []) { const s = v.k.split(":")[0]; out.set(s, [...out.get(s) || [], v.k]); }
  return [...out];
}
/** Numery wybranych wariantów (od 1, jak klucze `by`); bez wyboru pierwszy z rodzaju. */
export function chosen(m: PlaceModel, picked: Record<string, string> = pick): number[] {
  return slots(m).map(([s, ks]) => (m.vars || []).findIndex(v => v.k === (ks.includes(picked[s]) ? picked[s] : ks[0])) + 1);
}
/** Sztuki części przy wybranych wariantach; 0: części teraz nie ma na modelu. */
export function countOf(m: PlaceModel, i: number, on: number[] = chosen(m)): number {
  const x = m.parts[i], extra = on.reduce((n, v) => n + (x.by?.[v]?.n ?? 0), 0);
  const there = m.model.groups.some(g => g[0] === i) || on.some(v => m.vars![v - 1].groups.some(g => g[0] === i));
  return there ? Math.max(x.n + extra, 1) : 0;
}
const chip = (m: PlaceModel, i: number): string => {
  const x = m.parts[i], n = countOf(m, i);
  return `<span class="arc-sw ${TONE[x.k]}" aria-hidden="true"></span>${partName(x.k)}${n > 1 ? ` <span class="arc-x">${n}×</span>` : ""}`;
};
function varBar(m: PlaceModel): string {
  const on = chosen(m).map(v => m.vars![v - 1].k);
  return slots(m).map(([s, ks]) => `<div class="pl-var" role="group" aria-labelledby="pl-var-${s}"><span id="pl-var-${s}">${t(`place.var.${s}` as Key)}</span>${
    ks.map(k => `<button class="btn sm" data-var="${k}" aria-pressed="${on.includes(k)}">${esc(k.split(":")[1])}</button>`).join("")}</div>`).join("");
}
function roomBar(m: PlaceModel): string {
  const b = (i: string, label: string, on: boolean) => `<button class="btn sm" data-room="${i}" aria-pressed="${on}">${label}</button>`;
  return `<div class="pl-var pl-rooms" role="group" aria-labelledby="pl-rooms"><span id="pl-rooms">${t("place.rooms")}</span>${b("", t("place.room.all"), true)}${m.rooms!.map((r, i) => b(String(i), t(`place.room.${r.k}` as Key), false)).join("")}</div>`;
}
const hint = (): string => t(inside ? "place.hint.inside" : room !== null ? "place.hint.room" : "place.hint.all");
function modelView(p: Place): string {
  const m = modelOf(p);
  if (!m) return "";
  const [w, , d] = m.model.size.map(s => s / 100), size = Math.max(w, d);
  return `<div class="pl-view">${stageHtml()}
    ${m.rooms ? `<p class="note" id="pl-hint">${hint()}</p><div class="arc-bar pl-vars">${roomBar(m)}<button class="btn sm" id="pl-inside" aria-pressed="false">${t("place.inside")}</button>
      <label class="pl-cut" hidden>${t("place.cut")} <input type="range" id="pl-cut" min="5" max="100" value="100"></label></div>` : ""}
    ${m.vars ? `<div class="arc-bar pl-vars">${varBar(m)}</div>` : ""}
    <div class="arc-bar">
      ${m.parts.length > 2 ? `<button class="btn sm" id="pl-xray" aria-pressed="false">${t("place.xray")}</button>` : ""}
      ${m.parts.map((_, i) => i ? `<button class="btn sm" data-part="${i}" aria-pressed="false"${countOf(m, i) ? "" : " hidden"}>${chip(m, i)}</button>` : "").join("")}
      <button class="btn sm ghost" id="arc-reset">${t("arc.reset")}</button>
    </div>
    <p class="note">${t("place.model.size", { n: fmt(size < 10 ? Math.round(size * 10) / 10 : Math.round(size)) })}${m.parts.length > 1 ? ` ${t("place.model.pick")}` : ""}${NOTE[p.id] ? ` ${t(NOTE[p.id])}` : ""}</p></div>`;
}
/** Etykieta na modelu: wskazana część, a bez wskazania wybrana. */
function tip(p: Place, part: number | null): void {
  const el = $opt("#arc-tip"), i = part ?? (typeof sel === "number" ? sel : null);
  if (!el) return;
  el.hidden = !i;
  if (!i) return;
  const m = modelOf(p)!, x = m.parts[i], hp = p.targets?.find(y => y.k === x.k)?.hp, n = countOf(m, i);
  el.innerHTML = `<span class="arc-sw ${TONE[x.k]}" aria-hidden="true"></span><span>${partName(x.k)}</span>${hp ? `<span><b>${fmt(hp)}</b> HP</span>` : ""}${n > 1 ? `<span class="m">${n}×</span>` : ""}`;
}
function choose(p: Place, next: typeof sel): void {
  sel = next === sel ? null : next;
  viewer?.focus(sel === null ? null : sel === "xray" ? new Set(modelOf(p)!.parts.map((_, i) => i).slice(1)) : new Set([sel]));
  for (const b of document.querySelectorAll<HTMLElement>(".pl-view [data-part]")) b.setAttribute("aria-pressed", String(b.dataset.part === String(sel)));
  $opt("#pl-xray")?.setAttribute("aria-pressed", String(sel === "xray"));
  tip(p, null);
}
/** Wybrane warianty na model; przyciski części pokazują, ile sztuk jest teraz. */
function applyVars(p: Place): void {
  const m = modelOf(p)!, on = chosen(m);
  if (!m.vars) return;
  for (const b of document.querySelectorAll<HTMLElement>(".pl-view [data-var]")) b.setAttribute("aria-pressed", String(on.some(v => m.vars![v - 1].k === b.dataset.var)));
  for (const b of document.querySelectorAll<HTMLElement>(".pl-view [data-part]")) {
    const i = Number(b.dataset.part);
    b.innerHTML = chip(m, i);
    b.hidden = !countOf(m, i);
  }
  if (typeof sel === "number" && !countOf(m, sel)) choose(p, sel);
  const files = new Map(m.vars.map((v, j) => [v.k, { file: `place-${p.id}-${v.k.replace(":", "-")}`, chunk: v, dots: m.parts.map(x => x.by?.[j + 1]?.at) }]));
  void viewer?.show(new Set(on.map(v => m.vars![v - 1].k)), files);
  tip(p, null);
}
/** Stan przycisków pomieszczeń; kamerę ustawia goTo. */
function markRoom(): void {
  for (const b of document.querySelectorAll<HTMLElement>(".pl-view [data-room]")) b.setAttribute("aria-pressed", String(b.dataset.room === String(room ?? "")));
  $opt("#pl-inside")?.setAttribute("aria-pressed", String(inside));
  const h = $opt("#pl-hint"), x = $opt("#pl-xray");
  const c = $opt("#pl-cut") as HTMLInputElement | null;
  if (c) { c.closest("label")!.hidden = room === null || inside; c.value = "100"; } // nowy pokój i wejście do środka zaczynają od całości
  if (h) h.textContent = hint();
  if (x) x.hidden = room !== null; // w pokoju kadłuba nie ma
}
function goTo(p: Place, next: number | null, within: boolean): void {
  const rooms = modelOf(p)!.rooms!;
  room = within ? next ?? 0 : next;
  inside = within;
  if (sel === "xray" && room !== null) choose(p, "xray");
  viewer?.enterRoom(room === null ? null : rooms[room], inside);
  markRoom();
}
function bindModel(p: Place): void {
  const m = modelOf(p);
  if (!m) return;
  sel = null; room = null; inside = false;
  const rbtns = [...document.querySelectorAll<HTMLElement>(".pl-view [data-room]")], ins = $opt("#pl-inside");
  for (const b of rbtns) b.onclick = () => goTo(p, b.dataset.room ? Number(b.dataset.room) : null, inside && !!b.dataset.room);
  const cut = $opt("#pl-cut") as HTMLInputElement | null;
  if (cut) cut.oninput = () => viewer?.cut(Number(cut.value) / 100);
  if (ins) ins.onclick = () => { goTo(p, room, !inside); if (inside) viewer?.canvas.focus({ preventScroll: true }); };
  const vbtns = [...document.querySelectorAll<HTMLElement>(".pl-view [data-var]")];
  for (const b of vbtns) b.onclick = () => { pick[b.dataset.var!.split(":")[0]] = b.dataset.var!; applyVars(p); };
  const mark = (i: number | null): void => { viewer?.highlight(i || null); tip(p, i); };
  const btns = [...document.querySelectorAll<HTMLElement>(".pl-view [data-part]")];
  for (const b of btns) {
    const i = Number(b.dataset.part);
    b.onclick = () => choose(p, i);
    b.onpointerenter = () => mark(i);
    b.onpointerleave = () => mark(null);
  }
  const x = $opt("#pl-xray"), r = $opt("#arc-reset");
  if (x) x.onclick = () => choose(p, "xray");
  if (r) r.onclick = () => { if (sel !== null) choose(p, sel); viewer?.reset(); };
  void showModel({ file: `place-${p.id}`, name: p.name[getLang()], model: m.model, tones: m.parts.map(y => TONE[y.k]), dots: m.parts.map(y => y.at), ready: () => { if (viewer) viewer.walls = new Set(m.parts.flatMap((y, i) => y.k === "inside" || y.k === "final" ? [i] : [])); applyVars(p); },
    off: ["#pl-xray", "#arc-reset", ...btns.map(b => `.pl-view [data-part="${b.dataset.part}"]`), ...vbtns.map(b => `.pl-view [data-var="${b.dataset.var}"]`), ...rbtns.map(b => `.pl-view [data-room="${b.dataset.room}"]`), "#pl-inside"] },
    { hover: mark, inside: on => { inside = on; markRoom(); }, pick: i => { if (i) choose(p, i); else if (sel !== null) choose(p, sel); } });
}

const current = (): Place => data!.places.find(p => p.id === V.place) ?? data!.places[0];

export function renderPlace(): string {
  if (!data) return loading();
  const p = current(), info = idx.D.places?.find(x => x.id === p.id), l = getLang();
  return `<div class="arcs">${sideList(p.id)}
    <div class="arc-main">
      <header class="arc-h"><h1>${esc(p.name[l])}</h1><p class="arc-hp">${p.maps.map(m => esc(data!.maps[m][l])).join(", ")}</p></header>
      <p class="pl-lead">${rich(t(`place.${p.id}.lead` as Key))}</p>
      ${modelView(p)}
      <div class="arc-cols pl-cols">
        <div class="arc-data">${points(p.id, "how", "ol")}${points(p.id, "danger", "ul")}</div>
        <div class="arc-data">${lootList(info?.loot || [])}${targets(p)}${defenders(p)}</div>
      </div>
      <div>${help("places", t("place.line", { v: esc(data.version) }), t("place.how.note"))}
      ${info?.wiki ? `<p><a class="btn sm" href="${wikiUrl(info.wiki)}" target="_blank" rel="noopener">${t("head.wiki")}${icon("external", 14)}</a></p>` : ""}</div>
    </div></div>`;
}

export function bindPlace(redraw: () => void): void {
  if (!data) {
    Promise.all([import("../../places.json"), import("../../place-models.json"), loadEnemies()])
      .then(([m, g]) => { data = m.default as unknown as Places; models = g.default as unknown as PlaceModel[]; if (V.view === "arcs" && V.place) redraw(); }).catch(loadFailed);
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
