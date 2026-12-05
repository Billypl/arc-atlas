// Statystyki broni z dodatkami: wartości z infoboksu wiki na danym poziomie, bonusy z ulepszeń (gdy wiki nie podaje
// wartości dla poziomu osobno), efekty modów i amplifikacji. Bez DOM, żeby dało się to testować.
//
// Gra nie mówi, jak łączy kilka procentów naraz. Domyślnie procenty z różnych źródeł się sumują
// ((baza + płaskie) × (1 + suma % / 100)); z `mul` każdy procent mnoży osobno.
// Wszędzie, gdzie coś jest założeniem albo wiki czegoś nie podaje, wynik ma ostrzeżenie (`warns`).
import type { WeaponInfo } from "../data/types";

export const STAT_KEYS = ["damage", "projectiles", "shotdamage", "firerate", "magsize", "reloadtime", "range", "headshotmultiplier", "durability", "stability", "agility", "stealth", "weight", "dps", "sustained", "magdamage"] as const;
export type StatKey = (typeof STAT_KEYS)[number];
/** Statystyki, w których mniej znaczy lepiej (kolor zmiany). */
export const LOWER_KEYS = new Set<StatKey>(["reloadtime", "weight"]);
/** Efekty w brzmieniu wiki, w których mniej znaczy lepiej (odrzut, rozrzut, hałas, czasy). */
export const LOWER_FX = /recoil|dispersion|noise|burn rate|equip time|recovery|reload time|bolt action time|cooldown/i;

// Które efekty zmieniają statystykę z infoboksu. Reszta (odrzut, prędkość pocisku…) to tylko modyfikatory:
// wiki nie podaje ich wartości bazowych.
const FX_KEY: [RegExp, StatKey][] = [
  [/^(base |projectile )?damage$/i, "damage"],
  [/^projectiles per shot$/i, "projectiles"],
  [/^fire rate$/i, "firerate"],
  [/^magazine size$/i, "magsize"],
  [/^reload time$/i, "reloadtime"],
  [/^headshot damage multiplier$/i, "headshotmultiplier"],
  // założenie: zasięg z infoboksu to dystans, od którego spadają obrażenia
  [/^distance until damage falloff$/i, "range"],
];
const LOADED = /^(bullets|shells) loaded at a time$/i;
// Statystyki z paska w grze bez wzoru: które efekty pewnie na nie wpływają (tylko do ostrzeżenia).
const DERIVED: [StatKey, RegExp][] = [["stability", /recoil|dispersion/i], ["agility", /ads speed|equip time/i], ["stealth", /noise/i]];

/** Efekt jako liczba: „40% Reduced Horizontal Recoil” -> −40 % Horizontal Recoil; „+5/s Burn Damage” -> +5 /s. */
export interface Effect { stat: string; n: number; pct: boolean; unit: "" | "%" | "s" | "/s" }
export function parseEffect(s: string): Effect | null {
  let m = s.match(/^\+?([\d.,]+)(%?)\s+(Increased|Reduced)\s+(.+)$/i);
  if (m) return { stat: normStat(m[4]), n: num(m[1]) * (/^inc/i.test(m[3]) ? 1 : -1), pct: !!m[2], unit: m[2] ? "%" : "" };
  m = s.match(/^([+-])\s?([\d.,]+)\s?(%|\/s|s)?\s+(.+)$/i);
  if (m) {
    const unit = (m[3] || "").toLowerCase() as Effect["unit"];
    return { stat: normStat(m[4]), n: num(m[2]) * (m[1] === "-" ? -1 : 1), pct: unit === "%", unit };
  }
  return null;
}
// Wiki pisze ten sam efekt różnie („Horizontal Recoil Control”, „Recoil Recovery Duration”).
const normStat = (s: string): string => s.trim().replace(/\s+Control$/i, "").replace(/^Recoil Recovery Duration$/i, "Recoil Recovery Time").replace(/\bat a time$/i, "at a Time");
const num = (s: string): number => parseFloat(s.replace(/,/g, ""));

/** Wartość z infoboksu: liczba z jednostką („450 RPM”, „3.5s”, „2.5x”) i dopiskiem („85 Rpm (200 Rpm in Hip fire)”). */
export interface Piece { n: number | null; unit: string; raw: string; note: string }
const SHOT_A = /^\s*([\d.]+)\s*\(\s*([\d.]+)\s*[x×*]\s*([\d.]+)\s*\)\s*$/i; // 16 (2x8)
const SHOT_B = /^\s*([\d.]+)\s*[x×*]\s*([\d.]+)\s*(?:\(\s*([\d.]+)\s*\))?\s*$/i; // 7×9 (63), 5.5*9
export function parsePiece(raw: string): Piece {
  if (SHOT_A.test(raw) || SHOT_B.test(raw)) return { n: null, unit: "", raw, note: "" };
  const m = raw.match(/^\s*([\d,]*\.?\d+)\s*(?:(rpm|s|x|×|m|kg)(?=[^a-z]|$))?\.?\s*(.*?)\s*$/i);
  if (!m) return { n: null, unit: "", raw, note: "" };
  const u = (m[2] || "").toLowerCase();
  const note = m[3].replace(/^\((.*)\)$/, "$1").replace(/^dmg\b\s*/i, "").trim();
  return { n: num(m[1]), unit: u === "rpm" ? " RPM" : u === "x" || u === "×" ? "×" : u, raw, note };
}

/** Obrażenia strzału zapisane jako iloczyn: pociski × obrażenia pocisku. `guessed`: kolejność czynników to założenie. */
export interface Shot { pellets: number; per: number; guessed: boolean }
export function parseShot(raw: string, shotgun: boolean): Shot | null {
  let a: number, b: number;
  let m = raw.match(SHOT_A);
  if (m) { a = +m[2]; b = +m[3]; } else if ((m = raw.match(SHOT_B))) { a = +m[1]; b = +m[2]; } else return null;
  const ia = Number.isInteger(a), ib = Number.isInteger(b);
  if (ia !== ib) return ia ? { pellets: a, per: b, guessed: false } : { pellets: b, per: a, guessed: false };
  // dwie liczby całkowite: śrutówka ma więcej śrucin niż obrażeń na śrucinę, inna broń mało pocisków na strzał
  const pellets = shotgun ? Math.max(a, b) : Math.min(a, b);
  return { pellets, per: pellets === a ? b : a, guessed: true };
}

/** Źródło efektów: bonus z poziomu, mod albo amplifikacja. */
export interface Source { name: string; kind: "level" | "mod" | "amp"; fx: string[] }

/** Ostrzeżenie (albo, z `info`, dopisek) do statystyki `key` lub całości (key null). Tekst robi UI z `code`. */
export interface Warn { key: StatKey | null; code: WarnCode; args?: Record<string, string | number>; info?: boolean }
export type WarnCode = "levelV" | "unit" | "rpmTable" | "rpmGame" | "pellets" | "missingLevel" | "levelMismatch" | "perRound" | "loadedAssume"
  | "loadedNoModel" | "falloff" | "derived" | "control" | "pctOver" | "durEstimate" | "durV" | "burst" | "allHit";

export interface Alt { note: string; base: number; value: number }
export interface StatRow {
  key: StatKey;
  /** wartość bez modów i amplifikacji (z bonusem poziomu) */
  base: number | null;
  /** po wszystkich źródłach */
  value: number | null;
  unit: string;
  /** tekst z wiki, gdy nie da się liczyć, albo zakres przy brakującym poziomie */
  text: string | null;
  /** dopisek z wiki („Hipfire”, „200 Rpm in Hip fire”) */
  note: string;
  /** inne warianty tej statystyki (Dolabra: ADS obok hipfire), liczone tak samo */
  alts: Alt[];
  /** zmiana jest lepsza dla gracza (null: bez zmiany) */
  good: boolean | null;
  /** źródła, które zmieniły wartość */
  by: string[];
}
export interface Modifier { stat: string; pct: number; flat: number; unit: string; good: boolean | null; by: string[] }
/** Efekt, którego nie da się przeliczyć: zostaje jako tekst. */
export interface Other { text: string; by: string[] }
export interface Result { rows: StatRow[]; mods: Modifier[]; other: Other[]; warns: Warn[] }
export interface Opts { mul?: boolean }

const rawAt = (p: (string | null)[] | undefined, level: number): string | null => !p?.length ? null : p.length > 1 ? p[Math.min(level, p.length) - 1] : p[0];

interface LvlVal { piece: Piece | null; alts: Piece[]; text: string | null; perLevel: boolean; warn: Warn[] }

/** Wartość statystyki na poziomie (1–4; V liczy się jak IV): osobna dla poziomu albo wspólna. */
function levelPiece(info: WeaponInfo, key: StatKey, level: number, levels: number): LvlVal {
  let p = info.stats[key] || [];
  const warn: Warn[] = [];
  const none: LvlVal = { piece: null, alts: [], text: null, perLevel: false, warn };
  if (!p.length) return none;
  let unit = p.map(x => x ? parsePiece(x).unit : "").find(Boolean) || (key === "weight" ? "kg" : "");
  if (key === "firerate" && unit !== " RPM") {
    // infoboks bez RPM: liczba z paska w grze (Ferro 6.6). Tabela na stronie Weapons ma RPM dla poziomu I.
    const tbl = info.rpm ? parsePiece(info.rpm) : null;
    const first = p[0] ? parsePiece(p[0]).n : null;
    if (tbl?.n != null && tbl.unit === " RPM") {
      if (first === tbl.n) unit = " RPM";
      else { warn.push({ key, code: info.game?.rpmFill ? "rpmGame" : "rpmTable", args: { game: p.filter(Boolean).join(", ") } }); p = [info.rpm!]; unit = " RPM"; }
    } else warn.push({ key, code: "unit", args: { x: p.filter(Boolean).join(", ") } });
  }
  const fix = (x: Piece): Piece => (x.n != null && !x.unit ? { ...x, unit } : x);
  // broń bez poziomów (Dolabra): kilka wartości to warianty („55 RPM (Hipfire)”, „37.5 RPM (ADS)”)
  if (levels <= 1 && p.length > 1) {
    const ps = p.filter((x): x is string => !!x).map(parsePiece).map(fix);
    if (ps.every(x => x.n != null)) return { piece: ps[0], alts: ps.slice(1), text: null, perLevel: false, warn };
    return { ...none, text: ps.map(x => x.raw).join(" / ") };
  }
  if (p.length > 1) {
    const i = Math.min(level, p.length) - 1, v = p[i];
    if (v != null) return { piece: fix(parsePiece(v)), alts: [], text: null, perLevel: true, warn };
    const est = key === "durability" ? durEstimate(p[0], level) : null;
    if (est != null) { warn.push({ key, code: "durEstimate" }); return { piece: { n: est, unit: "", raw: String(est), note: "" }, alts: [], text: null, perLevel: true, warn }; }
    // brak wartości dla poziomu: zakres z sąsiednich poziomów, które wiki podaje
    const lo = p.slice(0, i).filter(Boolean).pop(), hi = p.slice(i + 1).find(Boolean);
    warn.push({ key, code: "missingLevel" });
    const range = lo && hi ? `${parsePiece(lo).n}–${parsePiece(hi).n}` : "?";
    return { ...none, text: range, perLevel: true, warn };
  }
  // jedna wartość wytrzymałości przy broni z ulepszeniami: dotyczy poziomu I (bonusy „+10 Durability” to coś innego)
  if (key === "durability" && info.perks && levels > 1 && level > 1) {
    const est = durEstimate(p[0], level);
    if (est != null) { warn.push({ key, code: "durEstimate" }); return { piece: { n: est, unit: "", raw: String(est), note: "" }, alts: [], text: null, perLevel: true, warn }; }
    warn.push({ key, code: "missingLevel" });
    return { ...none, text: "?", perLevel: true, warn };
  }
  return { piece: fix(parsePiece(p[0]!)), alts: [], text: null, perLevel: false, warn };
}

/**
 * Wytrzymałość (liczba strzałów do zepsucia) na poziomie, którego wiki nie podaje: szacunek samej wiki
 * (Template:Infobox weapon/Durability): poziom I / 0.9, / 0.8, / 0.7 dla II, III, IV.
 */
export function durEstimate(first: string | null | undefined, level: number): number | null {
  const n = first ? parsePiece(first).n : null;
  return n == null || level <= 1 ? null : Math.floor(n / (1 - 0.1 * (Math.min(level, 4) - 1)));
}

/** Przeładowanie nabój po naboju: czas = stały + na nabój × magazynek, dopasowane do wartości z poziomów. */
function perRoundModel(info: WeaponInfo): { fixed: number; per: number } | null {
  const r = (info.stats.reloadtime || []).map(x => x ? parsePiece(x).n : null), m = (info.stats.magsize || []).map(x => x ? parsePiece(x).n : null);
  if (r.length < 2 || r.length !== m.length || r.some(x => x == null) || m.some(x => x == null)) return null;
  const R = r as number[], M = m as number[];
  const per = (R[R.length - 1] - R[0]) / (M[M.length - 1] - M[0]);
  // rośnie razem z magazynkiem i pasuje do każdego poziomu (±0.15 s)
  if (!(per > 0) || !Number.isFinite(per)) return null;
  const fixed = R[0] - per * M[0];
  return R.every((x, i) => Math.abs(fixed + per * M[i] - x) <= 0.15) ? { fixed, per } : null;
}

const round = (n: number): number => Math.round(n * 100) / 100;
const goodOf = (lower: boolean, d: number): boolean | null => Math.abs(d) < 1e-9 ? null : (d > 0) !== lower;
const factor = (p: number[], mul: boolean): number => mul ? p.reduce((a, x) => a * (1 + x / 100), 1) : 1 + p.reduce((a, x) => a + x, 0) / 100;

/**
 * Statystyki broni na poziomie `level` (1–5) z założonymi dodatkami.
 * `levels`: ile poziomów ma broń (1 dla broni bez poziomów). Bonusy z ulepszeń (info.perks) liczą się tylko
 * dla statystyk, których wiki nie podaje osobno dla każdego poziomu.
 */
export function computeStats(info: WeaponInfo, level: number, levels: number, sources: Source[], opts: Opts = {}): Result {
  const mul = !!opts.mul;
  const lv = Math.min(Math.max(level, 1), 4);
  const warns: Warn[] = [];
  const warn = (w: Warn) => { if (!warns.some(x => x.code === w.code && x.key === w.key)) warns.push(w); };
  if (level >= 5 && levels > 1 && (info.perks || Object.values(info.stats).some(p => p.length > 1))) warn({ key: null, code: "levelV" });

  const lvl = new Map<StatKey, LvlVal>(STAT_KEYS.map(k => [k, levelPiece(info, k, lv, levels)]));
  // obrażenia jako pociski × obrażenia pocisku („7×9 (63)”, „16 (2x8)”)
  let pellets = 1;
  const dRaw = rawAt(info.stats.damage, lv);
  const shot = dRaw ? parseShot(dRaw, /shotgun/i.test(info.type || "")) : null;
  if (shot) {
    pellets = shot.pellets;
    lvl.set("damage", { piece: { n: shot.per, unit: "", raw: dRaw!, note: "" }, alts: [], text: null, perLevel: lvl.get("damage")!.perLevel, warn: [] });
    if (shot.guessed) warn({ key: "damage", code: "pellets", args: { raw: dRaw!, n: shot.pellets, d: shot.per } });
  }
  for (const v of lvl.values()) v.warn.forEach(warn);

  const perkSrc: Source[] = lv > 1 && info.perks?.[String(lv)] ? [{ name: `lvl ${lv}`, kind: "level", fx: info.perks[String(lv)] }] : [];
  const flat = new Map<StatKey, number>(), pct = new Map<StatKey, number[]>(), by = new Map<StatKey, Set<string>>();
  const baseFlat = new Map<StatKey, number>(), basePct = new Map<StatKey, number[]>();
  // bonusy poziomu dla statystyk podanych osobno na poziom: tylko do sprawdzenia zgodności z wiki
  const perkFlat = new Map<StatKey, number>(), perkPct = new Map<StatKey, number[]>();
  const modMap = new Map<string, Modifier & { pcts: number[] }>();
  const other: Other[] = [];
  let loaded = 0;
  const burn: number[] = []; // Durability Burn Rate: szybsze zużycie = mniej strzałów
  const add = <T>(m: Map<StatKey, T>, k: StatKey, f: (old: T | undefined) => T) => m.set(k, f(m.get(k)));
  for (const s of [...perkSrc, ...sources]) for (const raw of s.fx) {
    if (/reduced .*recoil control/i.test(raw)) warn({ key: null, code: "control", args: { x: s.name } });
    const e = parseEffect(raw);
    if (!e) {
      const o = other.find(x => x.text === raw);
      if (o) { if (!o.by.includes(s.name)) o.by.push(s.name); } else other.push({ text: raw, by: [s.name] });
      continue;
    }
    if (LOADED.test(e.stat)) loaded += e.n;
    if (/^durability burn rate$/i.test(e.stat) && e.pct) burn.push(e.n);
    const key = FX_KEY.find(([re]) => re.test(e.stat))?.[1];
    if (key) {
      if (s.kind === "level" && lvl.get(key)!.perLevel) {
        if (e.pct) add(perkPct, key, o => [...(o || []), e.n]); else add(perkFlat, key, o => (o || 0) + e.n);
        continue; // bonus poziomu jest już w wartości z wiki
      }
      if (e.pct) add(pct, key, o => [...(o || []), e.n]); else add(flat, key, o => (o || 0) + e.n);
      if (s.kind === "level") { if (e.pct) add(basePct, key, o => [...(o || []), e.n]); else add(baseFlat, key, o => (o || 0) + e.n); }
      else add(by, key, o => (o || new Set()).add(s.name));
      if (key === "range") warn({ key, code: "falloff" });
      continue;
    }
    if (/^durability$/i.test(e.stat)) continue; // „+10 Durability” z ulepszeń: wartość jest w infoboksie
    const k = e.stat.toLowerCase();
    const m = modMap.get(k) || { stat: e.stat, pct: 0, flat: 0, unit: "", good: null, by: [], pcts: [] };
    if (e.pct) m.pcts.push(e.n); else { m.flat += e.n; if (e.unit) m.unit = e.unit; }
    if (!m.by.includes(s.name)) m.by.push(s.name);
    modMap.set(k, m);
  }

  const rows: StatRow[] = [];
  const rowOf = (k: StatKey) => rows.find(r => r.key === k);
  const model = perRoundModel(info);
  for (const key of STAT_KEYS) {
    if (key === "projectiles" || key === "shotdamage") continue; // liczone niżej z obrażeń
    const { piece, alts, text } = lvl.get(key)!;
    if (!piece && !text) continue;
    if (!piece || piece.n == null) {
      rows.push({ key, base: null, value: null, unit: "", text: text ?? piece?.raw ?? null, note: "", alts: [], good: null, by: [] });
      continue;
    }
    const calc = (n: number, f: number, p: number[]) => {
      if (!mul && factor(p, false) <= 0) warn({ key: null, code: "pctOver", args: { x: key } });
      const v = (n + f) * factor(p, mul);
      return key === "magsize" ? Math.max(0, Math.round(v)) : round(Math.max(0, v));
    };
    let start = piece.n, startV = piece.n;
    if (key === "reloadtime") {
      // nabój po naboju: większy magazynek albo ładowanie kilku naraz zmienia czas pełnego przeładowania
      const mag = rowOf("magsize");
      if (model && mag?.base != null && mag.value != null) {
        warn({ key, code: "perRound", args: { s: round(model.per) }, info: true });
        const k = 1 + loaded;
        startV = start + model.per * (Math.ceil(mag.value / k) - mag.base);
        if (loaded) warn({ key, code: "loadedAssume", args: { k } });
      } else if (loaded) warn({ key, code: "loadedNoModel" });
    }
    const base = calc(start, baseFlat.get(key) || 0, basePct.get(key) || []);
    let value = calc(startV, flat.get(key) || 0, pct.get(key) || []);
    if (key === "durability" && burn.length) {
      value = Math.floor(value / Math.max(factor(burn, mul), 0.01));
      add(by, key, o => { const set = o || new Set<string>(); for (const s of sources) if (s.fx.some(f => /durability burn rate/i.test(f))) set.add(s.name); return set; });
    }
    if (key === "durability" && level >= 5) warn({ key, code: "durV" });
    rows.push({
      key, base, value, unit: piece.unit, text: null, note: piece.note,
      alts: alts.map(a => ({ note: a.note, base: calc(a.n!, baseFlat.get(key) || 0, basePct.get(key) || []), value: calc(a.n!, flat.get(key) || 0, pct.get(key) || []) })),
      good: goodOf(LOWER_KEYS.has(key), value - base), by: [...(by.get(key) || [])],
    });
    // wartość z wiki dla poziomu a bonus z ulepszenia liczony od poziomu I
    if (lvl.get(key)!.perLevel && lv > 1 && (perkFlat.has(key) || perkPct.has(key))) {
      const first = parsePiece(info.stats[key]![0] || "").n;
      if (first != null) {
        const exp = calc(first, perkFlat.get(key) || 0, perkPct.get(key) || []);
        if (Math.abs(exp - piece.n) / Math.max(Math.abs(piece.n), 1e-9) > 0.05) warn({ key, code: "levelMismatch", args: { wiki: piece.n, calc: exp, unit: piece.unit } });
      }
    }
    if (key === "damage") {
      // pociski na strzał (śrut, Venator, Anvil Splitter) i obrażenia całego strzału
      const pB = pellets + (baseFlat.get("projectiles") || 0), pV = Math.max(0, pellets + (flat.get("projectiles") || 0));
      if (pB !== 1 || pV !== 1) {
        rows.push({ key: "projectiles", base: pB, value: pV, unit: "", text: null, note: "", alts: [], good: goodOf(false, pV - pB), by: [...(by.get("projectiles") || [])] });
        const sB = round(base * pB), sV = round(value * pV);
        rows.push({ key: "shotdamage", base: sB, value: sV, unit: "", text: null, note: "", alts: [], good: goodOf(false, sV - sB), by: [...new Set([...(by.get("damage") || []), ...(by.get("projectiles") || [])])] });
      }
    }
  }

  // obrażenia w czasie: DPS (bez przeładowania), ciągły DPS (z przeładowaniem) i obrażenia całego magazynka
  const shotR = rowOf("shotdamage") || rowOf("damage"), fr = rowOf("firerate"), mag = rowOf("magsize"), rl = rowOf("reloadtime");
  if (shotR?.value != null && fr?.value != null && fr.unit === " RPM" && fr.value > 0) {
    const by2 = [...new Set([shotR, fr, mag, rl].flatMap(r => r?.by || []))];
    const r1 = (n: number) => Math.round(n * 10) / 10;
    const mk = (key: StatKey, f: (w: "base" | "value") => number | null) => {
      const b = f("base"), v = f("value");
      if (b != null && v != null && Number.isFinite(b) && Number.isFinite(v)) rows.push({ key, base: r1(b), value: r1(v), unit: "", text: null, note: "", alts: [], good: goodOf(false, r1(v) - r1(b)), by: by2 });
    };
    mk("dps", w => shotR[w]! * fr[w]! / 60);
    if (mag?.value != null) {
      mk("magdamage", w => shotR[w]! * mag[w]!);
      if (rl?.value != null) mk("sustained", w => shotR[w]! * mag[w]! / (mag[w]! / (fr[w]! / 60) + rl[w]!));
    }
    if (/burst/i.test(info.mode || "")) warn({ key: "dps", code: "burst" });
    if ((rowOf("projectiles")?.value ?? 1) > 1) warn({ key: "dps", code: "allHit", info: true });
  }

  const mods: Modifier[] = [...modMap.values()].map(({ pcts, ...m }) => {
    const p = pcts.length ? (mul ? (factor(pcts, true) - 1) * 100 : pcts.reduce((a, x) => a + x, 0)) : 0;
    return { ...m, pct: round(p), flat: round(m.flat), good: goodOf(LOWER_FX.test(m.stat), round(p) || round(m.flat)) };
  }).filter(m => m.pct || m.flat);
  // suma procentów poniżej −100% nie ma sensu (ujemny odrzut): znak, że gra łączy je inaczej
  for (const m of mods) if (!mul && m.pct <= -100) warn({ key: null, code: "pctOver", args: { x: m.stat } });
  for (const [key, re] of DERIVED) {
    const hit = mods.filter(m => re.test(m.stat)).map(m => m.stat);
    if (rowOf(key) && hit.length) warn({ key, code: "derived", args: { fx: hit.join(", ") } });
  }
  return { rows, mods, other, warns };
}

/** Poziom z nazwy przedmiotu: „Kettle IV” -> 4, „Kettle V” -> 5, „Aphelion” -> 1. */
export function levelOf(name: string): number {
  const m = name.match(/\s(I|II|III|IV|V)$/);
  return m ? ["I", "II", "III", "IV", "V"].indexOf(m[1]) + 1 : 1;
}
