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
import { CAM, type Cam, cam, saveCam } from "../state/options";
import { V, idx } from "./view";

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
/** Trasa z salą celów: jej cele stoją tam, gdzie ściany labiryntu, więc labiryntu w niej nie ma. */
export const hasTargets = (m: PlaceModel, k: string): boolean => {
  const v = (m.vars || []).findIndex(x => x.k === k) + 1;
  return m.parts.some(x => x.k === "signal" && !!x.by?.[v]);
};
/** Numery wybranych wariantów (od 1, jak klucze `by`); bez wyboru pierwszy z rodzaju. */
export function chosen(m: PlaceModel, picked: Record<string, string> = pick): number[] {
  const ks = slots(m).map(([s, all]) => all.includes(picked[s]) ? picked[s] : all[0]);
  return ks.filter(k => !k.startsWith("maze:") || !ks.some(r => hasTargets(m, r))).map(k => m.vars!.findIndex(v => v.k === k) + 1);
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
const targetsRoom = (m: PlaceModel): boolean => chosen(m).some(v => hasTargets(m, m.vars![v - 1].k));
const roomNames = (m: PlaceModel): [string, string][] => [["", t("place.room.all")], ...m.rooms!.map((r, i): [string, string] => [String(i), t(`place.room.${r.k === "maze" && targetsRoom(m) ? "targets" : r.k}` as Key)])];
const roomList = (m: PlaceModel): string => `<nav class="pl-rooms" aria-labelledby="pl-rooms"><h2 id="pl-rooms">${t("place.rooms")}</h2><ul>${
  roomNames(m).map(([v, l]) => `<li><button data-room="${v}"${v ? "" : ` aria-current="true"`}>${l}</button></li>`).join("")}</ul></nav>`;
/** W trasie z salą celów wybór labiryntu nic nie zmienia, więc jest wyłączony. */
function raidPicks(m: PlaceModel): string {
  const on = chosen(m).map(v => m.vars![v - 1].k), none = targetsRoom(m);
  return slots(m).map(([s, ks]) => {
    const off = s === "maze" && none;
    return picker(`pl-var-${s}`, t(`place.var.${s}` as Key), off ? [["", t("place.var.none"), true]] : ks.map(k => [k, k.split(":")[1], on.includes(k)]), ` data-var="${s}"${off ? " disabled" : ""}`);
  }).join("");
}
const raid = (m: PlaceModel): string => `<section class="pl-raid" aria-labelledby="pl-raid"><h2 id="pl-raid">${t("place.raid")}</h2><p class="note">${t("place.raid.note")}</p><div id="pl-picks">${raidPicks(m)}</div></section>`;
type Look = "out" | "xray" | "top" | "inside";
/** Sposoby patrzenia. Zawsze te same: „przekrój” i „od środka” z całego modelu wchodzą do pierwszego pokoju. */
const looks = (m: PlaceModel): [Look, boolean][] => [["out", room === null && !xray], ["xray", room === null && xray],
  ...(m.rooms ? [["top", room !== null && !inside], ["inside", inside]] as [Look, boolean][] : [])];
const lookSeg = (m: PlaceModel): string => looks(m).map(([k, on]) => `<button data-look="${k}" aria-pressed="${on}">${t(`place.look.${k}`)}</button>`).join("");
const pct = (k: keyof Cam): string => `${Math.round(cam[k] * 100)}%`;
const camSet = (m: PlaceModel): string => `<details class="pl-cam"><summary>${t("place.cam")}${icon("chevron", 12)}</summary><div>${
  (["turn", "zoom", ...(m.rooms ? ["walk"] : [])] as (keyof Cam)[]).map(k => `<label class="pl-cam-${k}"><span>${t(`place.cam.${k}`)}</span><input type="range" data-cam="${k}" min="20" max="300" step="10" value="${Math.round(cam[k] * 100)}"><output>${pct(k)}</output></label>`).join("")}
  <button class="btn sm ghost" id="pl-cam0">${t("place.cam.reset")}</button></div></details>`;
const hint = (big = true): string => t(inside ? "place.hint.inside" : room !== null ? "place.hint.room" : big ? "place.hint.all" : "place.hint.small");
function modelView(p: Place): string {
  const m = modelOf(p);
  if (!m) return "";
  sel = new Set(); lit = new Set(); xray = inside = false; room = null;
  const [w, , d] = m.model.size.map(s => s / 100), size = Math.max(w, d), ms = marks(m), look = m.parts.length > 2;
  return `<div class="pl-view${m.rooms ? " has-rooms" : ""}">
    <div class="pl-frame">
      ${look ? `<div class="pl-head">
        ${m.rooms ? `<strong class="pl-where" id="pl-where">${t("place.room.all")}</strong>${picker("pl-room", t("place.rooms"), roomNames(m).map(([v, l]) => [v, l, !v]))}` : ""}
        <label class="pl-cut" hidden>${t("place.cut")} <input type="range" id="pl-cut" min="5" max="100" value="100"></label>
        <div class="pl-look" role="group" aria-labelledby="pl-look"><span id="pl-look">${t("place.look")}</span><div class="seg" id="pl-seg">${lookSeg(m)}</div></div>
      </div>` : ""}
      ${stageHtml()}
      <div class="pl-foot"><p class="note" id="pl-hint">${hint(m.parts.some(x => x.at))}</p><button class="btn sm ghost" id="arc-reset">${t("arc.reset")}</button></div>
      ${camSet(m)}
    </div>
    ${m.rooms || m.vars ? `<div class="pl-side">${m.rooms ? roomList(m) : ""}${m.vars ? raid(m) : ""}</div>` : ""}
    <div class="pl-marks">
      ${ms.length ? `<h2 id="pl-marks">${t("place.marks")}</h2><ul class="chips" aria-labelledby="pl-marks">${ms.map(i => `<li${countOf(m, i) ? "" : " hidden"}><button class="chip" data-part="${i}" aria-pressed="false">${chip(m, i)}</button></li>`).join("")}</ul>` : ""}
      <p class="note">${t("place.model.size", { n: fmt(size < 10 ? Math.round(size * 10) / 10 : Math.round(size)) })}${NOTE[p.id] ? ` ${t(NOTE[p.id])}` : ""}</p>
    </div></div>`;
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
  viewer?.focus(lit.size ? lit : xray && room === null ? new Set(m.parts.map((_, i) => i).slice(1)) : null);
  each("[data-part]", b => {
    const i = Number(b.dataset.part);
    b.innerHTML = chip(m, i);
    b.setAttribute("aria-pressed", String(sel.has(i)));
    b.parentElement!.hidden = !there(i);
  });
  $opt("#pl-marks")?.toggleAttribute("hidden", !marks(m).some(there));
  tip(p, null);
}
/** Wybrane warianty na model; pola wyróżnienia pokazują, ile sztuk jest teraz. */
function applyVars(p: Place): void {
  const m = modelOf(p)!, on = chosen(m), picks = $opt("#pl-picks"), had = document.activeElement?.id;
  if (!m.vars) return;
  if (picks) { picks.innerHTML = raidPicks(m); if (had) picks.querySelector<HTMLElement>(`#${CSS.escape(had)}`)?.focus({ preventScroll: true }); }
  if (m.rooms) for (const [v, l] of roomNames(m)) {
    each(`[data-room="${v}"], #pl-room option[value="${v}"]`, b => { b.textContent = l; });
    if (v === String(room ?? "")) each("#pl-where", b => { b.textContent = l; });
  }
  const files = new Map(m.vars.map((v, j) => [v.k, { file: `place-${p.id}-${v.k.replace(":", "-")}`, chunk: v, dots: m.parts.map(x => x.by?.[j + 1]?.at) }]));
  void viewer?.show(new Set(on.map(v => m.vars![v - 1].k)), files).then(() => { if (V.place === p.id && $opt("#pl-marks")) mark(p); }); // nowy układ mógł dołożyć coś do pokoju
  mark(p);
}
/** Gdzie jesteś i jak patrzysz; kamerę ustawia goTo. */
function markRoom(p: Place): void {
  const m = modelOf(p)!, h = $opt("#pl-hint"), c = $opt("#pl-cut") as HTMLInputElement | null, at = String(room ?? "");
  each("[data-room]", b => { if (b.dataset.room === at) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current"); });
  const s = $opt("#pl-room") as HTMLSelectElement | null, w = $opt("#pl-where");
  if (s) s.value = at;
  if (w) w.textContent = roomNames(m).find(([v]) => v === at)![1];
  const seg = $opt("#pl-seg"), had = seg?.contains(document.activeElement);
  if (seg) seg.innerHTML = lookSeg(m);
  if (had) seg?.querySelector<HTMLElement>("[aria-pressed=true]")?.focus({ preventScroll: true });
  if (c) { c.closest("label")!.hidden = room === null || inside; c.value = "100"; } // nowy pokój i wejście do środka zaczynają od całości
  if (h) h.textContent = hint();
  $opt(".pl-view")?.classList.toggle("in-room", room !== null); // liczby sztuk są dla całego modelu
}
function goTo(p: Place, next: number | null, within: boolean): void {
  room = next;
  inside = within && next !== null;
  viewer?.enterRoom(room === null ? null : modelOf(p)!.rooms![room], inside);
  mark(p);
  markRoom(p);
}
function bindModel(p: Place): void {
  const m = modelOf(p);
  if (!m) return;
  const ms = marks(m), rs = $opt("#pl-room") as HTMLSelectElement | null, cut = $opt("#pl-cut") as HTMLInputElement | null, r = $opt("#arc-reset");
  const to = (v: string): void => goTo(p, v ? Number(v) : null, inside);
  each("[data-room]", b => { b.onclick = () => to(b.dataset.room!); });
  if (rs) rs.onchange = () => to(rs.value);
  const seg = $opt("#pl-seg");
  if (seg) seg.onclick = e => {
    const k = (e.target as HTMLElement).closest<HTMLElement>("[data-look]")?.dataset.look as Look | undefined;
    if (!k) return;
    if (k === "out" || k === "xray") {
      xray = k === "xray";
      if (room !== null) goTo(p, null, false); else { mark(p); markRoom(p); }
      return;
    }
    if (room !== null && (k === "inside") === inside) return;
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
  void showModel({ file: `place-${p.id}`, name: p.name[getLang()], model: m.model, tones: m.parts.map(y => TONE[y.k]), dots: m.parts.map(y => y.at), ready: () => { if (viewer) viewer.walls = new Set(m.parts.flatMap((y, i) => y.k === "inside" || y.k === "final" ? [i] : [])); applyVars(p); if (room !== null) goTo(p, room, inside); },
    off: [".pl-view button", ".pl-view select"] },
    { hover, inside: on => { inside = on; markRoom(p); },
      // klik w część na modelu wyróżnia tylko ją, drugi klik albo klik w tło pokazuje wszystko
      pick: i => { sel = i && ms.includes(i) && !(lit.size === 1 && lit.has(i)) ? new Set([i]) : new Set(); mark(p); } });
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
