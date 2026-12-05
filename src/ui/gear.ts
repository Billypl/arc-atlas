/* ---------- Loadout tab: mods and amplifications of a weapon, or what a mod does and where it fits ---------- */
// Zakładka „Uzbrojenie” jest tylko na stronie broni (sloty, pasujące mody, amplifikacje na V z efektami
// i konfliktami) i moda (efekty, porównanie poziomów I–III, bronie, do których pasuje).
// Efekty są w brzmieniu wiki („20% Reduced Horizontal Recoil”); tu pokazujemy je jako „−20% Horizontal Recoil”
// z oznaczeniem, czy to zaleta, czy wada.
import { LOWER_FX, LOWER_KEYS, STAT_KEYS, computeStats, levelOf, type Modifier, type Source, type StatKey, type StatRow, type Warn } from "../calc/loadout";
import { weaponBase } from "../data/index";
import type { Amp, AmpFx, GameLvKey, Mod, Qty, WeaponInfo } from "../data/types";
import { slug } from "../data/util";
import { numLocale, t, tn } from "../i18n";
import { ampLink } from "./amp";
import { renderPanel } from "./app";
import { shareLink } from "./calc";
import { addToList } from "./dock";
import { esc, fmt, link, stamp, typeOf } from "./common";
import { icon } from "./icons";
import { idx } from "./view";

type Kind = "weapon" | "mod";
/** Czy przedmiot ma zakładkę „Uzbrojenie” (i jaką). */
export function gearKind(n: string): Kind | null {
  if (idx.MODS.has(n)) return "mod";
  if (typeOf(n) !== "Weapon") return null;
  const b = weaponBase(n);
  return idx.modsFor.has(b) || idx.ampFx.has(`${b} V`) || !!idx.D.weapons?.[b] ? "weapon" : null;
}

/* ---------- effects ---------- */
export interface Fx { val: string; stat: string; good: boolean | null }
export function parseFx(s: string): Fx {
  let m = s.match(/^\+?([\d.,]+%?)\s+(Increased|Reduced)\s+(.+)$/i);
  let dir = 0, val = "", stat = s;
  if (m) { dir = /^inc/i.test(m[2]) ? 1 : -1; val = m[1]; stat = m[3]; }
  else if ((m = s.match(/^([+-])\s?([\d.,]+(?:%|\/s|s)?)\s+(.+)$/i))) { dir = m[1] === "-" ? -1 : 1; val = m[2]; stat = m[3]; }
  if (!dir) return { val: "", stat: s, good: null };
  return { val: (dir > 0 ? "+" : "−") + val, stat, good: dir * (LOWER_FX.test(stat) ? -1 : 1) > 0 };
}
const fxItem = (f: Fx): string => f.good === null
  ? `<li class="fx">${esc(f.stat)}</li>`
  : `<li class="fx ${f.good ? "up" : "dn"}" title="${esc(f.good ? t("gear.fx.good") : t("gear.fx.bad"))}"><span class="fxm" aria-hidden="true"></span><b>${esc(f.val)}</b> ${esc(f.stat)}<span class="vh">, ${esc(f.good ? t("gear.fx.good") : t("gear.fx.bad"))}</span></li>`;
/** Lista efektów: najpierw zalety, potem wady (kolejność z wiki w obrębie grupy).
 *  `shown`: efekt -> inny opis w grze (wartość pochodzi z kodu gry), dopisek z gwiazdką. */
export function fxList(fx: string[], shown?: Map<string, string>): string {
  if (!fx.length) return "";
  const p = fx.map(parseFx), rank = (f: Fx) => f.good === true ? 0 : f.good === null ? 1 : 2;
  const item = (f: Fx, i: number) => {
    const s = shown?.get(fx[i]);
    return s ? fxItem(f).replace(/<\/li>$/, `<span class="lo-w" title="${esc(t("gear.amp.shown", { x: s }))}">*</span></li>`) : fxItem(f);
  };
  return `<ul class="fxs">${p.map((f, i) => [f, i] as const).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([f, i]) => item(f, i)).join("")}</ul>`;
}

/* ---------- slots ---------- */
const SLOTS = ["Muzzle", "Shotgun-Muzzle", "Underbarrel", "Light-Mag", "Medium-Mag", "Shotgun-Mag", "Stock"];
const slotRank = (s: string) => { const i = SLOTS.indexOf(s); return i < 0 ? SLOTS.length : i; };
export function slotName(s: string | null): string {
  const k = `slot.${s}`;
  return s && k in DICT_KEYS ? t(k as "slot.Muzzle") : esc(s || "—");
}
// Klucze slotów do sprawdzenia, czy tłumaczenie istnieje (nowy slot na wiki pokazuje się w brzmieniu wiki).
const DICT_KEYS: Record<string, true> = Object.fromEntries(SLOTS.map(s => [`slot.${s}`, true]));
/** „Magazine Mod” z Conflicts: czy dotyczy slotu („Light-Mag”, „Shotgun-Mag”…). */
export function blocksSlot(conflict: string, slot: string | null): boolean {
  const m = conflict.match(/^(.+?)\s+Mod$/i);
  if (!m || !slot) return false;
  const k = m[1].toLowerCase() === "magazine" ? "mag" : m[1].toLowerCase();
  return slot.toLowerCase().split("-").includes(k);
}
const isSlotConflict = (c: string): boolean => /\sMod$/i.test(c);
/** „Magazine Mod” -> „slot magazynka” (nieznana grupa: w brzmieniu wiki). */
export function conflictText(c: string): string {
  const key = `slotgrp.${c.replace(/\s+Mod$/i, "").toLowerCase()}`;
  return key in GRP_KEYS ? t(key as "slotgrp.magazine") : c;
}
const conflictLabel = (c: string): string => isSlotConflict(c) ? `<span class="gslotc">${esc(conflictText(c))}</span>` : ampLink(c);
const GRP_KEYS: Record<string, true> = { "slotgrp.magazine": true, "slotgrp.stock": true, "slotgrp.muzzle": true, "slotgrp.underbarrel": true };

/** Konflikty amplifikacji na jednej broni w obie strony (wiki czasem wpisuje je tylko po jednej stronie). */
function conflictsOf(a: AmpFx, all: AmpFx[]): string[] {
  const s = new Set(a.conflicts);
  for (const b of all) if (b !== a && b.conflicts.includes(a.amp)) s.add(b.amp);
  return [...s].sort((x, y) => Number(isSlotConflict(x)) - Number(isSlotConflict(y)) || x.localeCompare(y));
}

/** Przedmiot, na który prowadzi nazwa broni bez poziomu: najniższy poziom, jaki jest w danych. */
function weaponItem(base: string): string | null {
  for (const l of ["I", "II", "III", "IV", "V"]) if (idx.ITEMS[`${base} ${l}`]) return `${base} ${l}`;
  return idx.ITEMS[base] ? base : null;
}
const LEVELS = ["", "I", "II", "III", "IV", "V"];

/* ---------- weapon: stats panel and clickable loadout ---------- */
// Założone dodatki żyją tylko w pamięci strony: znikają po odświeżeniu albo po przejściu na inną broń
// (poziomy tej samej broni je zachowują: mody pasują do każdego poziomu, amplifikacje liczą się tylko na V).
interface LoadoutState { base: string; mods: Map<string, string>; amps: string[] }
let LO: LoadoutState = { base: "", mods: new Map(), amps: [] };
const loFor = (base: string): LoadoutState => LO.base === base ? LO : (LO = { base, mods: new Map(), amps: [] });
const cloneLo = (s: LoadoutState): LoadoutState => ({ base: s.base, mods: new Map(s.mods), amps: [...s.amps] });

// Link do konfiguracji: #kettle-v;lo=angled-grip-iii,x-rounds (slugi modów, potem amplifikacji w kolejności zakładania,
// żeby „Increased Burst” przyszło po „Charged Burst”). Po wczytaniu hash wraca do samego przedmiotu.
const loCode = (s: LoadoutState): string => [...s.mods.values(), ...s.amps].map(slug).join(",");
const loUrl = (n: string, s: LoadoutState): string => {
  const code = loCode(s);
  return location.href.split("#")[0] + "#" + slug(n) + (code ? ";lo=" + code : "");
};
/** Zakłada dodatki z linku na broń `n`; zwraca, ilu nie dało się założyć (nie pasują albo się wykluczają). */
export function applyLoadout(n: string, code: string): number {
  const c = { ...ctxOf(n), isV: true };
  let st: LoadoutState = { base: c.base, mods: new Map(), amps: [] }, bad = 0;
  for (const k of code.split(",").filter(Boolean)) {
    const mod = c.mods.find(m => slug(m.name) === k), amp = c.amps.find(a => slug(a.amp) === k);
    const kind = mod ? "mod" : amp ? "amp" : null, name = mod?.name || amp?.amp;
    if (!kind || !name || isOn(st, kind, name) || blockReason(c, st, kind, name)) { bad++; continue; }
    st = toggled(c, st, kind, name);
  }
  LO = st;
  return bad;
}
/** Do Listy: broń na tym poziomie, założone mody i materiały amplifikacji (tylko na V). */
function loadoutItems(c: Ctx, s: LoadoutState): Qty[] {
  const out: Qty[] = [[c.n, 1], ...[...s.mods.values()].map((m): Qty => [m, 1])];
  if (c.isV) for (const a of s.amps) for (const r of c.ampRows.filter(x => x.amp === a)) out.push([r.item, r.qty]);
  return out;
}

interface Ctx { n: string; base: string; vName: string; isV: boolean; level: number; levels: number; info?: WeaponInfo; mods: Mod[]; amps: AmpFx[]; ampRows: Amp[] }
let CTX: Ctx | null = null;
function ctxOf(n: string): Ctx {
  const base = weaponBase(n), vName = `${base} V`;
  const levels = ["I", "II", "III", "IV", "V"].filter(l => idx.ITEMS[`${base} ${l}`]).length || 1;
  return { n, base, vName, isV: n === vName, level: levelOf(n), levels, info: idx.D.weapons?.[base], mods: idx.modsFor.get(base) || [], amps: idx.ampFx.get(vName) || [], ampRows: idx.ampOf.get(vName) || [] };
}
const requiresOf = (c: Ctx, amp: string): string | null => c.ampRows.find(x => x.amp === amp && x.requires)?.requires || null;
const slotOf = (mod: string): string => idx.MODS.get(mod)?.slot || "—";

function sources(c: Ctx, s: LoadoutState): Source[] {
  const out: Source[] = [...s.mods.values()].map(m => ({ name: m, kind: "mod" as const, fx: idx.MODS.get(m)?.fx || [] }));
  if (c.isV) for (const a of s.amps) { const f = c.amps.find(x => x.amp === a); if (f) out.push({ name: a, kind: "amp", fx: f.fx }); }
  return out;
}
/** Stan po kliknięciu „Załóż”/„Zdejmij”: mod zastępuje inny w tym samym slocie; amplifikacja zdejmuje mody
 * ze slotów, które blokuje; zdjęta amplifikacja zabiera te, które jej wymagały. */
function toggled(c: Ctx, s: LoadoutState, kind: "mod" | "amp", name: string): LoadoutState {
  const n = cloneLo(s);
  if (kind === "mod") {
    const slot = slotOf(name);
    if (n.mods.get(slot) === name) n.mods.delete(slot); else n.mods.set(slot, name);
  } else if (n.amps.includes(name)) {
    const drop = new Set([name]);
    for (let grew = true; grew;) { grew = false; for (const a of n.amps) if (!drop.has(a) && drop.has(requiresOf(c, a) || "")) { drop.add(a); grew = true; } }
    n.amps = n.amps.filter(a => !drop.has(a));
  } else {
    n.amps.push(name);
    const f = c.amps.find(x => x.amp === name);
    for (const slot of [...n.mods.keys()]) if (f?.conflicts.some(x => blocksSlot(x, slot))) n.mods.delete(slot);
  }
  return n;
}
/** Dlaczego nie da się tego założyć (null: da się). */
function blockReason(c: Ctx, s: LoadoutState, kind: "mod" | "amp", name: string): string | null {
  if (kind === "mod") {
    if (!c.isV) return null;
    const slot = slotOf(name);
    const by = s.amps.filter(a => c.amps.find(x => x.amp === a)?.conflicts.some(x => blocksSlot(x, slot)));
    return by.length ? t("lo.slotTaken", { x: by.join(", ") }) : null;
  }
  if (s.amps.includes(name)) return null;
  const f = c.amps.find(x => x.amp === name);
  const con = f ? conflictsOf(f, c.amps).filter(x => s.amps.includes(x)) : [];
  if (con.length) return t("lo.conflictsWith", { x: con.join(", ") });
  const req = requiresOf(c, name);
  return req && !s.amps.includes(req) ? t("lo.needs", { x: req }) : null;
}
const isOn = (s: LoadoutState, kind: "mod" | "amp", name: string): boolean => kind === "mod" ? s.mods.get(slotOf(name)) === name : s.amps.includes(name);

function eqBtn(c: Ctx, kind: "mod" | "amp", name: string): string {
  const s = loFor(c.base);
  if (kind === "amp" && !c.isV) return `<a class="btn sm lo-btn" href="#${slug(c.vName)}" data-eqv="${esc(name)}" title="${esc(t("lo.equipOnV.title", { weapon: c.vName }))}">${icon("plus", 12)}${t("lo.equipOnV")}</a>`;
  const on = isOn(s, kind, name), why = on ? null : blockReason(c, s, kind, name);
  return `<button type="button" class="btn sm lo-btn${on ? " on" : ""}" data-eq="${kind}" data-name="${esc(name)}" aria-pressed="${on}"${why ? ` disabled title="${esc(why)}"` : ""}>${icon(on ? "check" : "plus", 12)}${on ? t("lo.equipped") : t("lo.equip")}</button>${why ? `<span class="lo-why">${esc(why)}</span>` : ""}`;
}

/* ---------- stats panel ---------- */
// Jak łączyć procenty z kilku źródeł: gra tego nie podaje, więc użytkownik wybiera (zapamiętane w przeglądarce).
let MUL = (() => { try { return localStorage.getItem("arc-lo-mul") === "1"; } catch { return false; } })();
const setMul = (v: boolean) => { MUL = v; try { localStorage.setItem("arc-lo-mul", v ? "1" : "0"); } catch { /* bez zapisu */ } };
const stats = (c: Ctx, s: LoadoutState) => computeStats(c.info!, c.level, c.levels, sources(c, s), { mul: MUL });

const STAT_LABEL = (k: StatKey, perShot = false): string => k === "damage" && perShot ? t("stat.damage.per") : t(`stat.${k}` as "stat.damage");
function fmtVal(v: number, unit: string): string {
  const s = v.toLocaleString(numLocale(), { maximumFractionDigits: 2 });
  return unit === "s" ? `${s} s` : unit === "kg" ? `${s} kg` : unit === "m" ? `${s} m` : s + unit;
}
const signed = (v: number, unit = ""): string => (v > 0 ? "+" : "−") + Math.abs(v).toLocaleString(numLocale(), { maximumFractionDigits: 2 }) + (unit === "s" ? " s" : unit);
const tone = (g: boolean | null): string => g === null ? "" : g ? "up" : "dn";

/** Tekst ostrzeżenia (albo dopisku) z kodu i argumentów obliczeń. */
export function warnText(w: Warn): string {
  const a = w.args || {};
  switch (w.code) {
    case "levelMismatch": return t("warn.levelMismatch", { wiki: fmtVal(+a.wiki, String(a.unit)), calc: fmtVal(+a.calc, String(a.unit)) });
    case "perRound": return t("warn.perRound", { s: fmtVal(+a.s, "s") });
    case "pctOver": return t("warn.pctOver", { x: (STAT_KEYS as readonly string[]).includes(String(a.x)) ? STAT_LABEL(a.x as StatKey) : String(a.x) });
    case "pellets": return t("warn.pellets", { raw: String(a.raw), n: fmtVal(+a.n, ""), d: fmtVal(+a.d, "") });
    default: return t(`warn.${w.code}` as "warn.levelV", Object.fromEntries(Object.entries(a).map(([k, v]) => [k, String(v)])));
  }
}
const warnMark = (ws: Warn[]): string => ws.length ? ` <span class="lo-w" title="${esc(ws.map(warnText).join("\n"))}" aria-hidden="true">⚠</span>` : "";

function equippedList(c: Ctx, s: LoadoutState): string {
  const chip = (kind: "mod" | "amp", name: string, sub: string, off = false) => `<li class="lo-chip${off ? " off" : ""}"><span class="lo-cs">${sub}</span><span class="lo-cn">${esc(name)}</span><button type="button" class="lo-x" data-uneq="${kind}" data-name="${esc(name)}" aria-label="${esc(t("lo.remove", { x: name }))}" title="${esc(t("lo.remove", { x: name }))}">${icon("close", 12)}</button></li>`;
  const mods = [...s.mods].sort((a, b) => slotRank(a[0]) - slotRank(b[0])).map(([slot, m]) => chip("mod", m, slotName(slot)));
  const amps = s.amps.map(a => chip("amp", a, c.isV ? t("lo.amp") : t("lo.ampOnlyV"), !c.isV));
  if (!mods.length && !amps.length) return `<p class="lo-empty">${t("lo.empty")}</p>`;
  return `<ul class="lo-eq">${mods.join("")}${amps.join("")}</ul>`;
}

/** Panel: statystyki z założonymi dodatkami; z `preview` pokazuje stan po kliknięciu i co się zmieni. */
function panelBody(c: Ctx, preview?: { st: LoadoutState; kind: "mod" | "amp"; name: string }): string {
  const s = loFor(c.base);
  const info = c.info;
  const cur = info ? stats(c, s) : null;
  const shown = info && preview ? stats(c, preview.st) : cur;
  const out: string[] = [];
  out.push(`<div class="lo-top"><h2 id="lo-h">${t("lo.title")}</h2>${s.mods.size || s.amps.length ? `<button type="button" class="btn sm ghost" id="lo-clear">${t("lo.clear")}</button>` : ""}</div>`);
  if (preview) {
    const adding = !isOn(s, preview.kind, preview.name);
    const lost = [...[...s.mods.values()].filter(m => ![...preview.st.mods.values()].includes(m)), ...s.amps.filter(a => !preview.st.amps.includes(a))].filter(x => x !== preview.name);
    out.push(`<p class="lo-pv" role="status"><span class="cap">${t("lo.preview")}</span> <b>${adding ? "+" : "−"} ${esc(preview.name)}</b>${lost.length ? ` <span class="lo-lost">${t("lo.removes", { x: lost.map(esc).join(", ") })}</span>` : ""}</p>`);
  } else out.push(equippedList(c, s));
  out.push(`<div class="lo-acts"><button type="button" class="btn sm" id="lo-add" title="${esc(t("lo.add.title"))}">${icon("plus", 14)}<span>${t("lo.add")}</span></button><button type="button" class="btn sm ghost" id="lo-link" title="${esc(t("lo.link.title"))}">${icon("link", 14)}<span>${t("lo.link")}</span></button></div>`);
  if (shown && cur) {
    const curBy = new Map(cur.rows.map(r => [r.key, r]));
    const perShot = shown.rows.some(r => r.key === "projectiles");
    const warnsOf = (k: StatKey) => shown.warns.filter(w => w.key === k);
    const row = (r: StatRow) => {
      const ws = warnsOf(r.key), bad = ws.filter(w => !w.info), infos = ws.filter(w => w.info);
      const label = `<dt>${STAT_LABEL(r.key, perShot)}${warnMark(bad)}</dt>`;
      const sub = infos.map(w => esc(warnText(w)));
      const note = r.note ? ` <span class="lo-nn">${esc(r.note)}</span>` : "";
      const subHtml = sub.length ? `<small class="lo-n">${sub.join(" · ")}</small>` : "";
      if (r.value == null) return `${label}<dd><span class="lo-txt">${esc(r.text || "—")}</span>${subHtml}</dd>`;
      const unit = unitOf(r);
      const was = curBy.get(r.key)?.value, chg = preview && was != null && Math.abs(was - r.value) > 1e-9;
      const delta = chg ? `<span class="lo-d ${tone(goodDelta(r.key, r.value - was!))}">${signed(round2(r.value - was!))}</span>` : "";
      const fv = (v: number) => fmtVal(v, unit);
      const moved = r.base != null && Math.abs(r.base - r.value) > 1e-9;
      const alts = r.alts.map(a => `<span class="lo-alt">${Math.abs(a.base - a.value) > 1e-9 ? `<s class="lo-was">${fv(a.base)}</s> ` : ""}<b>${fv(a.value)}</b>${a.note ? ` <span class="lo-nn">${esc(a.note)}</span>` : ""}</span>`).join("");
      return `${label}<dd class="${chg ? "lo-chg" : ""}" title="${esc(r.by.join(", "))}">${moved ? `<s class="lo-was">${fv(r.base!)}</s>` : ""}<b class="lo-v ${moved ? tone(r.good) : ""}">${fv(r.value)}</b>${note}${delta}${subHtml}${alts}</dd>`;
    };
    const main = shown.rows.filter(r => !TIME_KEYS.has(r.key)), time = shown.rows.filter(r => TIME_KEYS.has(r.key));
    out.push(`<dl class="lo-stats">${main.map(row).join("")}</dl>`);
    if (time.length) out.push(`<h3 class="lo-h3">${t("lo.time")}</h3><dl class="lo-stats">${time.map(row).join("")}</dl>`);
    // ostrzeżenia: co jest założeniem albo czego wiki nie podaje
    const ws = shown.warns.filter(w => !w.info);
    if (ws.length) out.push(`<ul class="lo-warns" aria-label="${esc(t("lo.warns"))}">${ws.map(w => `<li><span class="lo-w" aria-hidden="true">⚠</span> ${w.key ? `<b>${STAT_LABEL(w.key, perShot)}:</b> ` : ""}${esc(warnText(w))}</li>`).join("")}</ul>`);
    // modyfikatory bez wartości bazowej (odrzut, prędkość pocisku…): suma z poziomu, modów i amplifikacji
    const curMods = new Map(cur.mods.map(m => [m.stat.toLowerCase(), m])), shownMods = new Map(shown.mods.map(m => [m.stat.toLowerCase(), m]));
    const keys = [...new Set([...shownMods.keys(), ...(preview ? curMods.keys() : [])])];
    const modVal = (m: Modifier) => [m.pct ? signed(m.pct, "%") : "", m.flat ? signed(m.flat, m.unit) : ""].filter(Boolean).join(" ");
    const chips = keys.map(k => {
      const m = shownMods.get(k), was = curMods.get(k);
      if (!m) return `<li class="fx gone" title="${esc(was!.by.join(", "))}"><s><b>${modVal(was!)}</b> ${esc(was!.stat)}</s></li>`;
      const chg = preview && (!was || was.pct !== m.pct || was.flat !== m.flat);
      return `<li class="fx ${tone(m.good)}${chg ? " lo-chg" : ""}" title="${esc(m.by.join(", "))}"><span class="fxm" aria-hidden="true"></span><b>${modVal(m)}</b> ${esc(m.stat)}</li>`;
    });
    // efekty, których nie da się zamienić na liczbę: jako tekst, żeby nic nie znikało
    const curOther = new Set(cur.other.map(o => o.text));
    chips.push(...shown.other.map(o => `<li class="fx${preview && !curOther.has(o.text) ? " lo-chg" : ""}" title="${esc(o.by.join(", "))}">${esc(o.text)}</li>`));
    if (chips.length) out.push(`<h3 class="lo-h3">${t("lo.modifiers")}</h3><ul class="fxs lo-mods">${chips.join("")}</ul>`);
    const meta = [info!.type, info!.ammo, info!.mode, info!.arc ? `${t("lo.arc")}: ${info!.arc}` : "", info!.trait].filter(Boolean).map(x => esc(x!));
    const mode = (v: boolean, label: string) => `<button type="button" class="lo-seg${MUL === v ? " on" : ""}" data-mul="${v ? 1 : 0}" aria-pressed="${MUL === v}">${label}</button>`;
    out.push(`<p class="lo-meta">${meta.join(`<span class="m"> · </span>`)}</p>`);
    out.push(`<div class="lo-mode"><span class="m" id="lo-mode-l">${t("lo.mode")}</span><span role="group" aria-labelledby="lo-mode-l">${mode(false, t("lo.mode.add"))}${mode(true, t("lo.mode.mul"))}</span></div>`);
    out.push(`<p class="lo-note">${t("lo.note")}</p>`);
  } else out.push(`<p class="note">${t("lo.noStats")}</p>`);
  return out.join("");
}
const round2 = (n: number): number => Math.round(n * 100) / 100;
const TIME_KEYS = new Set<StatKey>(["dps", "sustained", "magdamage"]);
/** Wytrzymałość na wiki to liczba strzałów do zepsucia broni. */
const unitOf = (r: StatRow): string => r.key === "durability" ? " " + t("lo.shots") : r.unit;
const goodDelta = (k: StatKey, d: number): boolean | null => Math.abs(d) < 1e-9 ? null : (d > 0) !== LOWER_KEYS.has(k);

/** Wiersz „Statystyki” pod nazwą broni (wartości z wiki na tym poziomie, bez dodatków). */
export function weaponFacts(n: string): string {
  if (typeOf(n) !== "Weapon") return "";
  const c = ctxOf(n);
  if (!c.info) return "";
  const r = computeStats(c.info, c.level, c.levels, []);
  const get = (k: StatKey) => r.rows.find(x => x.key === k);
  const pick: StatKey[] = ["damage", "dps", "firerate", "magsize", "reloadtime", "range", "headshotmultiplier", "durability"];
  const proj = get("projectiles"), shot = get("shotdamage");
  const val = (x: StatRow): string => {
    // śrut: obrażenia strzału (pociski × obrażenia pocisku)
    if (x.key === "damage" && proj && shot && x.value != null) return `${fmtVal(shot.value!, "")} <span class="m">(${fmtVal(proj.value!, "")}×${fmtVal(x.value, "")})</span>`;
    return x.value != null ? fmtVal(x.value, unitOf(x)) : esc(x.text!);
  };
  const items = pick.map(get).filter((x): x is StatRow => !!x && (x.value != null || (!!x.text && x.text !== "?")))
    .map(x => `<span class="wst"><span class="m">${STAT_LABEL(x.key)}</span> <b>${val(x)}</b>${warnMark(r.warns.filter(w => w.key === x.key && !w.info))}</span>`);
  const meta = [c.info.type, c.info.ammo, c.info.mode].filter(Boolean).map(x => esc(x!));
  return `<div class="wsts">${items.join("")}</div>${meta.length ? `<div class="m">${meta.join(" · ")}</div>` : ""}`;
}

function renderWeapon(n: string): string {
  const c = CTX = ctxOf(n);
  const { base, vName, isV, amps } = c;
  const mods = c.mods.slice();
  const s = loFor(base);
  const main: string[] = [];

  // poziomy broni (I–V): mody pasują do każdego, amplifikacje tylko na V
  const levels = LEVELS.map(l => l ? `${base} ${l}` : base).filter(x => idx.ITEMS[x] && typeOf(x) === "Weapon");
  if (levels.length > 1) main.push(`<nav class="glv" aria-label="${esc(t("gear.levels"))}"><span class="cap">${t("gear.levels")}</span>${levels.map(x => `<a class="glvl${x === n ? " on" : ""}" href="#${slug(x)}"${x === n ? ` aria-current="page"` : ""}>${esc(x === base ? base : x.slice(base.length + 1))}</a>`).join("")}</nav>`);

  // mody, pogrupowane po slotach
  const bySlot = new Map<string, Mod[]>();
  for (const m of mods) { const sl = m.slot || "—"; if (!bySlot.has(sl)) bySlot.set(sl, []); bySlot.get(sl)!.push(m); }
  const slots = [...bySlot].sort((a, b) => slotRank(a[0]) - slotRank(b[0]));
  const modRow = (m: Mod) => `<li class="gmod${isOn(s, "mod", m.name) ? " on" : ""}" data-pv="mod" data-name="${esc(m.name)}"><div class="gmod-h"><a class="srow" href="#${slug(m.name)}" title="${esc(m.name)}">${stamp(m.name, "row")}<span class="sn">${esc(m.name)}</span></a><div class="lo-act">${eqBtn(c, "mod", m.name)}</div></div>${fxList(m.fx) || `<span class="note">${t("gear.noFx")}</span>`}</li>`;
  const slotBlk = ([sl, list]: [string, Mod[]]) => {
    const by = amps.filter(a => a.conflicts.some(x => blocksSlot(x, sl)));
    return `<section class="gslot" aria-labelledby="gs-${slug(sl)}">
      <h3 id="gs-${slug(sl)}">${slotName(sl)}<span class="c">${tn("gear.modsN", list.length)}</span></h3>
      ${by.length ? `<p class="gwarn">${t(isV ? "gear.slotBlocked" : "gear.slotBlockedV", { amps: by.map(a => ampLink(a.amp)).join(", ") })}</p>` : ""}
      <ul class="gmods">${list.map(modRow).join("")}</ul></section>`;
  };
  main.push(`<section class="sec gsec" aria-labelledby="g-mods"><h2 id="g-mods">${t("gear.mods")}</h2>
    <p class="sub">${mods.length ? t("gear.mods.sub", { weapon: esc(base), n: slots.length }) : t("gear.mods.none")}</p>
    ${slots.length ? `<div class="gslots">${slots.map(slotBlk).join("")}</div>` : ""}</section>`);

  // amplifikacje (broń V)
  if (amps.length) {
    const ampCard = (a: AmpFx) => {
      const rows = c.ampRows.filter(x => x.amp === a.amp), req = requiresOf(c, a.amp);
      const con = conflictsOf(a, amps);
      const meta = [
        con.length ? `<span class="gm-x"><b>${t("gear.conflicts")}:</b> ${con.map(conflictLabel).join(", ")}</span>` : `<span class="note">${t("gear.noConflicts")}</span>`,
        req ? `<span><b>${t("th.requires")}:</b> ${ampLink(req)}</span>` : "",
        rows.length ? `<span><b>${t("th.materials")}:</b> ${rows.map(x => `<span class="nw">${fmt(x.qty)}× ${link(x.item)}</span>`).join(" ")}</span>` : "",
      ].filter(Boolean);
      return `<li class="gamp${isV && isOn(s, "amp", a.amp) ? " on" : ""}"${isV ? ` data-pv="amp" data-name="${esc(a.amp)}"` : ""}>
        <div class="gamp-h"><h3><a class="wl" href="#amp-${slug(a.amp)}">${esc(a.amp)}</a></h3><div class="lo-act">${eqBtn(c, "amp", a.amp)}</div></div>
        ${a.desc ? `<p class="gdesc">${esc(a.desc)}</p>` : ""}
        ${fxList(a.fx, new Map((a.game?.changed || []).map(([shown, code]) => [code, shown]))) || `<p class="note">${t("gear.noFxAmp")}</p>`}
        ${a.game?.hidden?.length ? `<p class="gcode">${t("gear.amp.hidden")}</p>${fxList(a.game.hidden)}` : ""}
        <p class="gmeta">${meta.join("")}</p></li>`;
    };
    main.push(`<section class="sec gsec" aria-labelledby="g-amps"><h2 id="g-amps">${t("gear.amps")}</h2>
      <p class="sub">${isV ? t("gear.amps.sub") : t("gear.amps.subLower", { weapon: link(vName, "", true) })}</p>
      <ul class="gamps">${amps.map(ampCard).join("")}</ul></section>`);
  }
  if (levels.length > 1 && c.info) main.push(upgradePath(c, levels));
  if (c.info?.game) main.push(gameSection(c, levels));
  return `<div class="lo-wrap"><div class="lo">
    <aside class="lo-side" aria-labelledby="lo-h"><div class="lo-card" id="lo-panel">${panelBody(c)}</div></aside>
    <div class="lo-main gear">${main.join("")}</div></div></div>`;
}

/* ---------- upgrade path I → IV (V) ---------- */
// Wartości, których wiki nie podaje, z plików gry: spadek obrażeń z odległością i zużycie paska na strzał.
const pct = (x: number, d = 2): string => fmt(Math.round(x * 100 * 10 ** d) / 10 ** d) + "%";
function falloffText(f: [number, number][]): string {
  // punkty zwrotne krzywej: odcinki stałe i przejścia (czas w metrach, wartość to mnożnik obrażeń)
  const same = (a: number, b: number) => Math.abs(a - b) < 0.005, x = (v: number) => fmt(Math.round(v * 100) / 100);
  // pierwszy odcinek: „×1,2 do 5 m”, kolejne: „×1 od 15 m” (między punktami obrażenia zmieniają się liniowo)
  let j = 0; while (j + 1 < f.length && same(f[j + 1][1], f[0][1])) j++;
  const out = [t("gear.game.at", { m: fmt(f[j][0]), x: x(f[0][1]) })];
  for (let i = j + 1; i < f.length; i++) if (!same(f[i - 1][1], f[i][1])) out.push(t("gear.game.from", { m: fmt(f[i][0]), x: x(f[i][1]) }));
  return out.join(" → ");
}
const deg = (x: number): string => `${fmt(x)}°`;
// wiersze tabeli poziomów: klucz w game.lv, statystyka do porównania z wiki, format
const GAME_LV: { k: GameLvKey; stat?: StatKey; f: (x: number) => string }[] = [
  { k: "rpm", stat: "firerate", f: x => fmt(x) },
  { k: "mag", stat: "magsize", f: x => fmt(x) },
  { k: "reload", stat: "reloadtime", f: x => `${fmt(x)} s` },
  ...(["hrecoil", "dispGain", "dispMax"] as const).map(k => ({ k, f: (x: number) => `×${fmt(x)}` })),
  { k: "dispRec", f: x => fmt(x) },
  // przesunięcia względem wartości bazowej (poziom II), bez bazy w plikach
  { k: "cooldown", f: x => x ? `${x > 0 ? "+" : "−"}${fmt(Math.abs(x))} s` : "0" },
  { k: "velocity", f: x => x ? `${x > 0 ? "+" : "−"}${fmt(Math.abs(x))} m/s` : "0" },
];
function gameSection(c: Ctx, levels: string[]): string {
  const g = c.info!.game!;
  const kv: string[] = [];
  const row = (label: string, html: string) => kv.push(`<tr><th scope="row">${label}</th><td>${html}</td></tr>`);
  if (g.falloff?.length) row(t("gear.game.falloff"), falloffText(g.falloff));
  if (g.burst && g.burst > 1 && g.rpm) row(t("gear.game.burst"), t("gear.game.burstV", { n: g.burst, rpm: fmt(g.rpm) }));
  const r = g.recoil;
  if (r) {
    const parts = [t(r.n > 1 ? "gear.game.recoilV" : "gear.game.recoilV1", { v: deg(r.v), n: r.n }), t("gear.game.recoilH", { h: deg(r.h) })];
    if (r.ads != null) parts.push(t("gear.game.ads", { x: fmt(r.ads) }));
    row(t("gear.game.recoil"), parts.map(x => `<span class="nw">${x}</span>`).join(" · "));
  }
  const d = g.disp;
  if (d) {
    const pose: [string, number | undefined][] = [["stand", d.stand], ["crouch", d.crouch], ["move", d.move !== d.stand ? d.move : undefined], ["sprint", d.sprint]];
    const hip = pose.filter(([, v]) => v != null).map(([k, v]) => `<span class="nw">${t(`gear.game.pose.${k}` as "gear.game.pose.stand")} ${deg(v!)}</span>`);
    if (hip.length) row(t("gear.game.hip"), hip.join(" · "));
    const fire: string[] = [];
    if (d.gain != null) fire.push(t("gear.game.gain", { x: deg(d.gain) }));
    if (d.max != null) fire.push(t("gear.game.max", { x: deg(d.max) }));
    if (d.rec != null) fire.push(t("gear.game.rec", { x: fmt(d.rec) }));
    if (d.ads != null) fire.push(t("gear.game.ads", { x: fmt(d.ads) }));
    if (fire.length) row(t("gear.game.fire"), fire.map(x => `<span class="nw">${x}</span>`).join(" · "));
  }
  // poziomy I–IV (V ma te same zestawy co IV, więc go nie powtarzamy)
  const cols = levels.length > 1 ? levels.map(name => ({ name, lv: levelOf(name), roman: name.slice(c.base.length + 1) })).filter(x => x.lv >= 1 && x.lv <= 4) : [];
  const lvRows: string[] = [];
  if (cols.length) {
    const res = cols.map(x => computeStats(c.info!, x.lv, c.levels, []));
    const cell = (i: number, html: string) => `<td class="num${cols[i].name === c.n ? " cur" : ""}">${html}</td>`;
    if (g.burn?.length) lvRows.push(`<tr><th scope="row">${t("gear.game.burn")}</th>${cols.map((x, i) => cell(i, g.burn![x.lv - 1] != null ? pct(g.burn![x.lv - 1], 3) : "—")).join("")}</tr>`);
    else if (g.burnMissing) lvRows.push(`<tr><th scope="row">${t("gear.game.burn")}</th>${cols.map((_, i) => cell(i, `<span class="gmiss" title="${esc(t("gear.game.burnMissing"))}">${t("gear.game.missing")}</span>`)).join("")}</tr>`);
    for (const { k, stat, f } of GAME_LV) {
      const vals = g.lv?.[k];
      if (!vals?.length) continue;
      lvRows.push(`<tr><th scope="row">${t(`gear.game.lv.${k}` as "gear.game.lv.rpm")}</th>${cols.map((x, i) => {
        const v = vals[x.lv - 1];
        if (v == null) return cell(i, "—");
        // inna wartość na wiki (to, co liczy panel obok): gwiazdka z wartością wiki
        const w = stat ? res[i].rows.find(rw => rw.key === stat)?.base : null;
        const off = w != null && Math.abs(w - v) > Math.max(0.05, Math.abs(v) * 0.01);
        return cell(i, `${f(v)}${off ? `<span class="lo-w" title="${esc(t("gear.game.wiki", { x: fmt(w) }))}">*</span>` : ""}`);
      }).join("")}</tr>`);
    }
  } else if (g.burn?.length) row(t("gear.game.burn"), pct(g.burn[0], 3));
  else if (g.burnMissing) row(t("gear.game.burn"), `<span class="gmiss" title="${esc(t("gear.game.burnMissing"))}">${t("gear.game.missing")}</span>`);
  if (!kv.length && !lvRows.length) return "";
  const lvTable = lvRows.length ? `<div class="tblwrap"><table class="gtiers"><thead><tr><th>${t("gear.up.level")}</th>${cols.map(x => `<th class="num${x.name === c.n ? " cur" : ""}">${esc(x.roman || x.name)}</th>`).join("")}</tr></thead><tbody>${lvRows.join("")}</tbody></table></div>
    <p class="sub">${t("gear.game.lvNote")}</p>` : "";
  return `<section class="sec gsec" aria-labelledby="g-game"><h2 id="g-game">${t("gear.game")}</h2>
    <p class="sub">${t("gear.game.sub", { ver: esc(g.ver || "?") })}</p>
    ${kv.length ? `<div class="tblwrap"><table class="gtiers"><tbody>${kv.join("")}</tbody></table></div>` : ""}${lvTable}</section>`;
}
// Co daje każdy poziom (statystyki z wiki i bonusy z ulepszeń), ile kosztuje ulepszenie z poprzedniego
// i naprawa. „Dodaj” wrzuca broń na tym poziomie do Listy; Lista sama rozpisuje poprzednie poziomy.
// pasek ma zawsze 100 pkt: ulepszenia zmniejszają zużycie na strzał (pliki gry), a nie wydłużają pasek
const MAX_DUR = 100;
function upgradePath(c: Ctx, levels: string[]): string {
  const info = c.info!;
  const cols = levels.map(name => ({ name, lv: levelOf(name), roman: name.slice(c.base.length + 1) }));
  const res = cols.map(x => computeStats(info, x.lv, c.levels, []));
  const pickKeys: StatKey[] = ["shotdamage", "damage", "dps", "firerate", "magsize", "reloadtime", "durability"];
  const rowsHtml: string[] = [];
  const seen = new Set<StatKey>();
  for (const k of pickKeys) {
    if (k === "damage" && seen.has("shotdamage")) continue;
    const vals = res.map(r => r.rows.find(x => x.key === k));
    if (!vals.some(v => v?.value != null)) continue;
    // tylko to, co zmienia się między poziomami (reszta jest w panelu obok)
    if (new Set(vals.map(v => v?.value ?? v?.text)).size < 2) continue;
    seen.add(k);
    const cells = vals.map((v, i) => {
      if (!v || v.value == null) return `<td class="num gnone">${esc(v?.text || "—")}</td>`;
      const prev = i ? vals[i - 1]?.value : null, up = prev != null && Math.abs(prev - v.value) > 1e-9;
      const est = res[i].warns.some(w => w.key === k && (w.code === "durEstimate" || w.code === "levelV"));
      return `<td class="num${cols[i].name === c.n ? " cur" : ""}"><span class="gv ${up ? tone(goodDelta(k, v.value - prev!)) : ""}">${fmtVal(v.value, unitOf(v))}</span>${est ? `<span class="lo-w" title="${esc(t(k === "durability" && cols[i].lv < 5 ? "warn.durEstimate" : "warn.levelV"))}">*</span>` : ""}</td>`;
    });
    rowsHtml.push(`<tr><th scope="row">${STAT_LABEL(k)}</th>${cells.join("")}</tr>`);
  }
  const perks = cols.map(x => x.lv === 1 ? `<span class="note">${t("gear.up.base")}</span>` : x.lv >= 5 ? `<span>${t("gear.up.v")}</span>` : fxList(info.perks?.[String(x.lv)] || []) || "—");
  const costs = cols.map(x => {
    const r = idx.byOut.get(x.name)?.[0];
    if (!r) return `<span class="note">${t("gear.up.noRecipe")}</span>`;
    const ins = r.in.filter(([n]) => weaponBase(n) !== c.base || n === x.name);
    return `<ul class="gup-l">${ins.map(([n, q]) => `<li><span class="nw">${fmt(q)}× ${link(n)}</span></li>`).join("")}</ul><span class="m">${esc(r.stations.join(", "))}</span>`;
  });
  const repairs = cols.map(x => {
    const rp = info.repair?.[x.roman || "I"];
    if (!rp) return "—";
    const pts = parseFloat(rp.dur.replace(/[^\d.]/g, ""));
    const shots = res[cols.indexOf(x)].rows.find(r => r.key === "durability")?.value;
    const approx = Number.isFinite(pts) && shots != null && x.lv < 5 ? ` <span class="m" title="${esc(t("gear.up.repairNote"))}">(≈${fmt(Math.round(pts / MAX_DUR * shots))} ${t("lo.shots")})</span>` : "";
    return `<ul class="gup-l">${rp.in.map(([n, q]) => `<li><span class="nw">${fmt(q)}× ${link(n)}</span></li>`).join("")}</ul><span class="m">${esc(rp.dur)} ${t("gear.up.pts")}</span>${approx}`;
  });
  const adds = cols.map(x => idx.byOut.has(x.name) ? `<button type="button" class="btn sm" data-addlv="${esc(x.name)}">${icon("plus", 12)}<span>${t("gear.up.add")}</span></button>` : "");
  const line = (label: string, cells: string[], cls = "") => `<tr class="${cls}"><th scope="row">${label}</th>${cells.map((h, i) => `<td class="${cols[i].name === c.n ? "cur" : ""}">${h}</td>`).join("")}</tr>`;
  return `<section class="sec gsec" aria-labelledby="g-up"><h2 id="g-up">${t("gear.up")}</h2>
    <p class="sub">${t("gear.up.sub")}</p>
    <div class="tblwrap"><table class="gtiers gup"><thead><tr><th>${t("gear.up.level")}</th>${cols.map(x => `<th class="num${x.name === c.n ? " cur" : ""}"${x.name === c.n ? ` aria-current="true"` : ""}><a href="#${slug(x.name)}">${esc(x.roman || x.name)}</a></th>`).join("")}</tr></thead>
    <tbody>${rowsHtml.join("")}${line(t("gear.up.perks"), perks, "gup-t")}${line(t("gear.up.cost"), costs, "gup-t")}${line(t("gear.up.repair"), repairs, "gup-t")}${line("", adds)}</tbody></table></div></section>`;
}

/** Zakładka po wstawieniu: klikanie „Załóż”/„Zdejmij” i podgląd po najechaniu (albo fokusie) na mod lub amplifikację. */
export function bindGear(panel: HTMLElement): void {
  const c = CTX;
  if (!c || gearKind(c.n) !== "weapon") return;
  const lp = panel.querySelector<HTMLElement>("#lo-panel");
  const paint = (pv?: { kind: "mod" | "amp"; name: string }) => {
    if (!lp) return;
    const s = loFor(c.base);
    const ok = pv && (isOn(s, pv.kind, pv.name) || !blockReason(c, s, pv.kind, pv.name));
    lp.innerHTML = panelBody(c, ok ? { st: toggled(c, s, pv.kind, pv.name), ...pv } : undefined);
    bindSide();
  };
  const commit = (st: LoadoutState, focusSel?: string) => {
    LO = st;
    const y = window.scrollY;
    renderPanel();
    window.scrollTo({ top: y });
    if (focusSel) document.querySelector<HTMLElement>(focusSel)?.focus({ preventScroll: true });
  };
  const sel = (kind: string, name: string) => `[data-eq="${kind}"][data-name="${CSS.escape(name)}"]`;
  function bindSide(): void {
    lp?.querySelectorAll<HTMLElement>("[data-uneq]").forEach(b => b.onclick = () => {
      const kind = b.dataset.uneq as "mod" | "amp", name = b.dataset.name!;
      commit(toggled(c!, loFor(c!.base), kind, name), "#lo-panel .lo-x, #lo-clear");
    });
    const clr = lp?.querySelector<HTMLElement>("#lo-clear");
    if (clr) clr.onclick = () => commit({ base: c!.base, mods: new Map(), amps: [] });
    const add = lp?.querySelector<HTMLElement>("#lo-add");
    if (add) add.onclick = () => { const items = loadoutItems(c!, loFor(c!.base)); addToList(items, items[0][0]); };
    const lk = lp?.querySelector<HTMLElement>("#lo-link");
    if (lk) lk.onclick = () => shareLink(lk, loUrl(c!.n, loFor(c!.base)));
    lp?.querySelectorAll<HTMLElement>("[data-mul]").forEach(b => b.onclick = () => {
      setMul(b.dataset.mul === "1");
      commit(loFor(c!.base), `#lo-panel [data-mul="${b.dataset.mul}"]`);
    });
  }
  bindSide();
  panel.querySelectorAll<HTMLElement>("[data-eq]").forEach(b => {
    const kind = b.dataset.eq as "mod" | "amp", name = b.dataset.name!;
    b.onclick = () => commit(toggled(c, loFor(c.base), kind, name), sel(kind, name));
    // tylko fokus z klawiatury: po kliknięciu fokus zostaje na przycisku, a panel ma pokazać nowy stan
    b.addEventListener("focus", () => { if (b.matches(":focus-visible")) paint({ kind, name }); });
    b.addEventListener("blur", () => paint());
  });
  // podgląd po najechaniu na cały wiersz moda albo kartę amplifikacji (tylko mysz: na dotyku najechanie to kliknięcie)
  panel.querySelectorAll<HTMLElement>("[data-pv]").forEach(el => {
    el.addEventListener("pointerenter", e => { if (e.pointerType === "mouse") paint({ kind: el.dataset.pv as "mod" | "amp", name: el.dataset.name! }); });
    el.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") paint(); });
  });
  panel.querySelectorAll<HTMLElement>("[data-addlv]").forEach(b => b.onclick = () => addToList([[b.dataset.addlv!, 1]], b.dataset.addlv!));
  // „Załóż na V” na niższym poziomie: zakłada amplifikację i przechodzi na broń V
  panel.querySelectorAll<HTMLElement>("[data-eqv]").forEach(a => a.addEventListener("click", () => {
    const name = a.dataset.eqv!, s = loFor(c.base), v = { ...c, isV: true };
    if (!s.amps.includes(name) && !blockReason(v, s, "amp", name)) LO = toggled(v, s, "amp", name);
  }));
}

/* ---------- mod ---------- */
function renderMod(n: string): string {
  const m = idx.MODS.get(n)!;
  const out: string[] = [];
  out.push(`<section class="sec gsec" aria-labelledby="g-fx"><h2 id="g-fx">${t("gear.modFx")}</h2>
    <p class="sub">${t("gear.slot")}: <b>${slotName(m.slot)}</b></p>
    ${fxList(m.fx) || `<p class="note">${t("gear.noFx")}</p>`}</section>`);

  // porównanie poziomów tej samej rodziny (Angled Grip I / II / III)
  const fam = weaponBase(n);
  const tiers = [...idx.MODS.values()].filter(x => weaponBase(x.name) === fam).sort((a, b) => LEVELS.indexOf(a.name.slice(fam.length + 1)) - LEVELS.indexOf(b.name.slice(fam.length + 1)));
  if (tiers.length > 1) {
    const parsed = tiers.map(x => ({ name: x.name, fx: new Map(x.fx.map(parseFx).map(f => [f.stat.toLowerCase(), f] as const)) }));
    const stats: string[] = [], seen = new Set<string>();
    for (const x of tiers) for (const f of x.fx.map(parseFx)) { const k = f.stat.toLowerCase(); if (!seen.has(k)) { seen.add(k); stats.push(f.stat); } }
    const cell = (f: Fx | undefined) => !f ? `<td class="num gnone">—</td>` : `<td class="num"><span class="gv ${f.good === null ? "" : f.good ? "up" : "dn"}">${esc(f.val || "✓")}</span></td>`;
    out.push(`<section class="sec gsec" aria-labelledby="g-tiers"><h2 id="g-tiers">${t("gear.tiers")}</h2>
      <div class="tblwrap"><table class="gtiers"><thead><tr><th>${t("gear.tier")}</th>${stats.map(s => `<th class="num">${esc(s)}</th>`).join("")}</tr></thead><tbody>
      ${parsed.map(p => `<tr${p.name === n ? ` class="cur" aria-current="true"` : ""}><th scope="row">${p.name === n ? `<b>${esc(p.name)}</b>` : `<a class="wl" href="#${slug(p.name)}">${esc(p.name)}</a>`}</th>${stats.map(s => cell(p.fx.get(s.toLowerCase()))).join("")}</tr>`).join("")}
      </tbody></table></div></section>`);
  }

  // bronie, do których pasuje; amplifikacje, które na V zajmują ten slot
  const ws = m.weapons.slice().sort((a, b) => a.localeCompare(b));
  const row = (w: string) => {
    const it = weaponItem(w);
    const blk = (idx.ampFx.get(`${w} V`) || []).filter(a => a.conflicts.some(c => blocksSlot(c, m.slot)));
    const name = `<span class="sn">${esc(w)}</span>`;
    return `<li class="gw">${it ? `<a class="srow" href="#${slug(it)}">${stamp(it, "row")}${name}</a>` : `<span class="srow"><span class="nostamp" aria-hidden="true"></span>${name}</span>`}
      ${blk.length ? `<span class="gwarn sm">${t("gear.blockedOnV", { amps: blk.map(a => ampLink(a.amp)).join(", ") })}</span>` : ""}</li>`;
  };
  out.push(`<section class="sec gsec" aria-labelledby="g-fits"><h2 id="g-fits">${t("gear.fits")}</h2>
    <p class="sub">${ws.length ? tn("gear.fits.sub", ws.length) : t("gear.fits.none")}</p>
    ${ws.length ? `<ul class="gws">${ws.map(row).join("")}</ul>` : ""}</section>`);
  return `<div class="gear">${out.join("")}</div>`;
}

export function renderGear(n: string): string {
  const k = gearKind(n);
  return k === "mod" ? renderMod(n) : k === "weapon" ? renderWeapon(n) : "";
}
