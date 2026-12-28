// Wspólne kawałki HTML i skróty do stanu (filtry, baza, przepis według przełącznika „w rajdzie”).
import { lack as lackOf, stOk, type Lack } from "../game/base";
import { recipe as recipeOf } from "../game/recipe";
import { descendants } from "../game/sources";
import { rarity as rarityOf, typeOf as typeOfIdx } from "../game/data-index";
import type { Recipe } from "../game/types";
import { slug } from "../game/names";
import { numLocale, t, tn } from "../i18n";
import { BASE, BASE_BP } from "../state/base";
import { showIcons } from "../state/display";
import { helpOpen } from "../state/help";
import { LONE_KEY, hidden, opt } from "../state/options";
import { icon } from "./icons";
import { V, idx } from "./view";

export function $<T extends Element = HTMLElement>(s: string): T {
  return document.querySelector(s) as T;
}
/** Element, który może nie istnieć (przyciski zależne od stanu). */
export const $opt = <T extends Element = HTMLElement>(s: string): T | null => document.querySelector<T>(s);

export const esc = (s: unknown): string =>
  String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

const nfCache = new Map<string, [Intl.NumberFormat, Intl.NumberFormat]>();
const nfs = () => {
  const l = numLocale();
  let f = nfCache.get(l);
  if (!f) nfCache.set(l, f = [new Intl.NumberFormat(l, { maximumFractionDigits: 2 }), new Intl.NumberFormat(l, { maximumSignificantDigits: 2 })]);
  return f;
};
export const fmt = (n: number | null | undefined): string =>
  (n == null || !isFinite(n)) ? "—" : (n !== 0 && Math.abs(n) < 1 ? nfs()[1].format(n) : nfs()[0].format(n));

export const typeOf = (n: string): string => typeOfIdx(idx, n);
export const rarity = (n: string): string => rarityOf(idx, n);
export const shown = (n: string): boolean => !hidden.has(typeOf(n)) && !(idx.LONE.has(n) && hidden.has(LONE_KEY));
export const vis = (n: string): boolean => n === V.cur || shown(n);
export const recipe = (n: string): Recipe | null => recipeOf(idx, n, opt.raid);
export const lack = (r: Recipe): Lack | null => lackOf(r, BASE, BASE_BP);

// all items reachable upward (used in, transitively)
export const descMemo = new Map<string, Set<string>>();
export function desc(n: string): Set<string> {
  let s = descMemo.get(n);
  if (!s) descMemo.set(n, s = descendants(idx, n, vis));
  return s;
}

/*
 * Rzadkość nigdy samym kolorem: każda ma swój kształt znacznika (kropka w wierszach, węzły grafu i mapy),
 * nazwę w podpowiedzi i ukryty tekst dla czytników ekranu.
 * common ●  uncommon ◆  rare ■  epic ▲  legendary ★  amplified ^ (szewron)  bez rzadkości: pusty krąg
 */
export const RARITIES = ["common", "uncommon", "rare", "epic", "legendary", "amplified"] as const;
const SHAPES: Record<string, [number, number][]> = {
  uncommon: [[0, -1.3], [1.3, 0], [0, 1.3], [-1.3, 0]],
  rare: [[-1, -1], [1, -1], [1, 1], [-1, 1]],
  epic: [[0, -1.35], [1.3, 1], [-1.3, 1]],
  legendary: [[0, -1.45], [.364, -.502], [1.379, -.448], [.59, .192], [.852, 1.173], [0, .62], [-.852, 1.173], [-.59, .192], [-1.379, -.448], [-.364, -.502]],
  amplified: [[0, -1.3], [1.3, 0], [1.3, 1.1], [0, -.15], [-1.3, 1.1], [-1.3, 0]],
};
/** Nazwa rzadkości do podpowiedzi i czytników ekranu (z wiki, jak na znaczku; „bez rzadkości” przetłumaczone). */
export function rarityName(n: string): string {
  const it = idx.ITEMS[n];
  return it && it.rarity ? String(it.rarity) : t("rarity.none");
}
/** Znacznik rzadkości w SVG o promieniu s (środek w 0,0): ten sam kształt co kropka w HTML. */
export function rarityShape(r: string, s: number, cls = "", at = ""): string {
  const c = `${cls ? cls + " " : ""}shp rar-${r}`;
  const pts = SHAPES[r];
  if (!pts) return `<circle class="${c}"${at ? ` transform="translate(${at})"` : ""} r="${s.toFixed(1)}"></circle>`;
  return `<path class="${c}"${at ? ` transform="translate(${at})"` : ""} d="M${pts.map(([x, y]) => `${(x * s).toFixed(1)} ${(y * s).toFixed(1)}`).join("L")}Z"></path>`;
}
/** Kropka rzadkości (kształt + podpowiedź); dla czytników ekranu nazwa jest w tekście obok (rarityHint). */
export const rarityDot = (n: string): string => `<span class="dot rar-${rarity(n)}" title="${esc(rarityName(n))}" aria-hidden="true"></span>`;
const rarityHint = (n: string): string => `<span class="sr">, ${esc(rarityName(n))}</span>`;
/** Legenda kształtów rzadkości (graf i mapa), w tej samej kolejności co w grze. */
export function rarityLegend(): string {
  const sw = (r: string, name: string) => `<span class="rleg"><svg width="12" height="12" viewBox="-6 -6 12 12" aria-hidden="true">${rarityShape(r, 4, "", "0 0")}</svg>${name}</span>`;
  return `<span class="rlegs">${RARITIES.map(r => sw(r, r[0].toUpperCase() + r.slice(1))).join("")}${sw("none", t("rarity.none"))}</span>`;
}

/** Link do przedmiotu z kropką rzadkości; plain: bez kropki (w zdaniach, np. fakty pod nagłówkiem). */
export function link(n: string, extra = "", plain = false): string {
  return `<a class="it${n === V.cur ? " cur" : ""}${plain ? " plain" : ""}" href="#${slug(n)}" ${extra}>${plain ? "" : rarityDot(n)}<span class="nm">${esc(n)}</span>${plain ? "" : rarityHint(n)}</a>`;
}
/** Link do strony amplifikacji; nieznana nazwa zostaje zwykłym tekstem. */
export const ampLink = (a: string): string => idx.AMPS.has(a) ? `<a class="wl" href="#amp-${slug(a)}">${esc(a)}</a>` : esc(a);
/** Rzadkość jako tekst z kropką (kolor nigdy nie jest jedynym nośnikiem). */
export function rarityText(n: string): string {
  const r = rarity(n);
  return `<span class="rtxt rar-${r}"><span class="dot rar-${r}" aria-hidden="true"></span>${esc(rarityName(n))}</span>`;
}
/** Inicjały na znaczek: pierwsze litery dwóch pierwszych słów („Mechanical Components” → MC). */
export function initials(n: string): string {
  const w = n.replace(/[^\p{L}\p{N}\s-]/gu, "").split(/[\s-]+/).filter(Boolean);
  if (!w.length) return "?";
  return (w.length === 1 ? w[0].slice(0, 2) : w[0][0] + w[1][0]).toUpperCase();
}
/** Nominał na małym znaczku: najwyżej 4 znaki (640, 2.7k, 27k). */
export function shortDen(v: number): string {
  if (v < 1000) return String(Math.round(v));
  const k = v / 1000;
  return (k < 10 ? String(Math.round(k * 10) / 10) : String(Math.round(k))) + "k";
}
/*
 * Ikony przedmiotów (fetch_data.py pobiera je z wiki do icons/<rozmiar>/ obok data.json): w trybie „Ikony”
 * przedmiot to kafelek z obrazkiem (jak na wiki), nie znaczek. Każdy kafelek bierze swoją miniaturę, około
 * 2× obrazek na ekranie. Wiersz: kafelek 36 px, obrazek 30 px (plik 64 px); nagłówek: kafelek 112 px, obrazek
 * 94 px (plik 192 px; na telefonie 84 / 70 px). Album Listy (tok) zostaje znaczkiem.
 */
export const ICON_ROW = { px: 30, file: 64 } as const;
export const ICON_HD = { px: 94, file: 192 } as const;
const iconOf = (n: string): string | null => (showIcons() && idx.ITEMS[n]?.icon) || null;
const iconImg = (file: string, size: { px: number; file: number }): string =>
  `<img class="si" src="icons/${size.file}/${encodeURIComponent(file)}" width="${size.px}" height="${size.px}" alt="" loading="lazy" decoding="async">`;

/**
 * Znaczek przedmiotu: perforowany kremowy papier z ramką w kolorze rzadkości.
 * hd: nagłówek (nazwa, wartość jako nominał albo inicjały, rzadkość); row: w wierszach, z nominałem (wartością),
 * a bez wartości z samą ramką; tok: najmniejszy, bez tekstu (naklejony w albumie Listy).
 * Z ikonami (ustawienie „Wygląd przedmiotów”) zamiast znaczka kafelek: ciemne tło z ukośnym przejściem od
 * odcienia rzadkości, na nim duży obrazek z wiki, bez tekstu (rzadkość i wartość są obok, w linii meta
 * i w pasku werdyktu). Album Listy zostaje przy znaczkach, przedmiot bez ikony ma uproszczony znaczek.
 */
export function stamp(n: string, size: "hd" | "row" | "tok"): string {
  const r = rarity(n), it = idx.ITEMS[n] || {};
  if (size === "tok") return `<span class="stamp tok rar-${r}" aria-hidden="true"><span class="face"></span></span>`;
  const ic = iconOf(n);
  if (size === "row") return ic
    ? `<span class="itile row rar-${r}" aria-hidden="true">${iconImg(ic, ICON_ROW)}</span>`
    // bez wartości: zamiast pustej twarzy znak rzadkości (ten sam kształt co kropka), na środku
    : it.value != null
    ? `<span class="stamp row rar-${r}" aria-hidden="true"><span class="face">${esc(shortDen(it.value))}</span></span>`
    : `<span class="stamp row rar-${r}" aria-hidden="true"><span class="face sym"><svg width="14" height="14" viewBox="-7 -7 14 14">${rarityShape(r, 4.5, "", "0 0")}</svg></span></span>`;
  const rk = r === "none" ? t("rarity.none") : String(it.rarity);
  const v = it.value;
  const label = v != null ? t("stamp.aria", { rarity: rk, v: fmt(v) }) : t("stamp.aria.noValue", { rarity: rk });
  if (ic) return `<div class="itile hd rar-${r}" role="img" aria-label="${esc(label)}">${iconImg(ic, ICON_HD)}</div>`;
  const den = v != null ? String(Math.round(v)) : initials(n);
  const cls = v == null ? "ini" : den.length >= 6 ? "l6" : den.length === 5 ? "l5" : den.length === 4 ? "l4" : "";
  return `<div class="stamp hd rar-${r}" role="img" aria-label="${esc(label)}"><div class="face"><span class="snm">${esc(n)}</span><span class="den${cls ? " " + cls : ""}">${esc(den)}</span><span class="rk">${esc(rk)}</span></div></div>`;
}
export function markText(n: string, f: string): string {
  if (!f) return esc(n);
  const i = n.toLowerCase().indexOf(f);
  return i < 0 ? esc(n) : esc(n.slice(0, i)) + "<mark>" + esc(n.slice(i, i + f.length)) + "</mark>" + esc(n.slice(i + f.length));
}
/** Ulepszenia stołów wymagające przedmiotu, bez tych, które już masz (gdy Moja baza jest włączona). */
export const pendingUps = (n: string) =>
  (idx.ups.get(n) || []).filter(u => !(BASE.on && (BASE.st[u.station] || 0) >= u.level));
export function needBadges(n: string): string {
  const b: string[] = [];
  const badge = (title: string, label: string) => `<span class="bd" title="${esc(title)}">${label}</span>`;
  const ups = pendingUps(n), projs = idx.projs.get(n), quests = idx.quests.get(n), amps = idx.ampUse.get(n), res = idx.resUse.get(n);
  if (ups.length) b.push(badge(t("badge.upgrades.title"), t("badge.upgrades", { n: ups.length })));
  if (projs) b.push(badge(t("badge.projects.title"), t("badge.projects", { n: new Set(projs.map(p => p.project)).size })));
  if (quests) b.push(badge(t("badge.quests.title"), t("badge.quests", { n: quests.length })));
  if (amps) b.push(badge(t("badge.amps.title"), t("badge.amps", { n: amps.length })));
  if (res && n !== "Research Points") b.push(badge(t("badge.research.title"), t("badge.research", { n: res.length })));
  return b.length ? `<span class="badges">${b.join("")}</span>` : "";
}
export const stations = (r: Recipe): string => {
  if (!r.stations.length) return "";
  const miss = BASE.on && !r.stations.some(s => stOk(BASE, s));
  return `<span class="st${miss ? " miss" : ""}"${miss ? ` title="${esc(t("st.missing.title"))}"` : ""}>${r.stations.map(esc).join(" / ")}</span>`;
};
export const bp = (r: Recipe): string => !r.blueprint ? ""
  : !BASE.on ? `<span class="bp" title="${esc(r.blueprint)}">${t("bp.label")}</span>`
  : BASE_BP.has(r.blueprint) ? `<span class="bp have" title="${esc(t("bp.have.title", { bp: r.blueprint }))}">${icon("check", 12)} ${t("bp.have")}</span>`
  : `<span class="bp miss" title="${esc(t("bp.miss.title", { bp: r.blueprint }))}">${t("bp.miss")}</span>`;

/** Ocena dopasowania nazwy do wyszukiwania (mniej = lepiej, -1 = nie pasuje). */
export function score(n: string, s: string): number {
  const l = n.toLowerCase();
  if (l === s) return 0;
  if (l.startsWith(s)) return 1;
  if (l.split(/[\s-]+/).some(w => w.startsWith(s))) return 2;
  if (l.includes(s)) return 3;
  return -1;
}

export const wikiUrl = (page: string): string => `https://arcraiders.wiki/wiki/${encodeURIComponent(page.replace(/ /g, "_"))}`;

/**
 * Krótki opis sekcji w jednej linii i pod nim rozwijane „Jak to działa?” z pełnym wyjaśnieniem.
 * Zamknięte, dopóki gracz go nie otworzy; otwarte zostaje otwarte (arc-help-open, nasłuch w bindDisclosures).
 */
export function help(key: string, line: string, body: string): string {
  return `<div class="how"><p class="sub">${line}</p><details class="hw" data-help="${esc(key)}"${helpOpen(key) ? " open" : ""}>
    <summary>${icon("help", 14)}<span>${t("help.how")}</span>${icon("chevron", 12, "cv")}</summary><div class="hw-b">${body}</div></details></div>`;
}
/**
 * „Więcej opcji”: rzadziej zmieniane ustawienia sekcji schowane pod przyciskiem; active = ile z nich jest
 * włączonych (licznik na przycisku, żeby ukryte ustawienie nie działało niezauważone).
 */
export function moreOpts(key: string, active: number, inner: string): string {
  return `<details class="more" data-more="${esc(key)}"${V.more.has(key) ? " open" : ""}>
    <summary class="btn sm ghost">${icon("sliders", 14)}<span>${t("more.opts")}</span>${active ? `<span class="n" aria-label="${esc(tn("more.active", active))}">${active}</span>` : ""}${icon("chevron", 12, "cv")}</summary>
    <div class="more-b">${inner}</div></details>`;
}
/** Długie listy pokazują pierwsze CAP wierszy; reszta za „Pokaż wszystkie N” (V.uncap, odwracalne „Pokaż mniej”). */
export const CAP = 10;
export const capped = (key: string, total: number): boolean => total > CAP && !V.uncap.has(key);
export function capBar(key: string, total: number): string {
  if (total <= CAP) return "";
  const open = V.uncap.has(key);
  return `<div class="morebar"><button class="btn sm ghost" data-cap="${esc(key)}" aria-expanded="${open}">${open ? t("cap.fewer") : t("cap.all", { n: total })}${icon("chevron", 12, open ? "cv up" : "cv dn")}</button></div>`;
}
/** Wiersz z małym znaczkiem i nazwą (strona główna, listy przedmiotów); sub: drugi, szary tekst. */
export function stampRow(n: string, sub = "", tail = ""): string {
  return `<li><a class="srow" href="#${slug(n)}" title="${esc(n)}">${stamp(n, "row")}<span class="sn">${esc(n)}</span>${sub ? `<span class="ss">${sub}</span>` : ""}${tail ? `<span class="st-q">${tail}</span>` : ""}</a></li>`;
}
