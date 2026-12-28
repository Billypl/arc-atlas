/* ---------- search (combobox: role and aria-activedescendant on the input, listbox below) ---------- */
// Jedna logika dla pola w pasku u góry i dużego pola na stronie głównej.
import { slug } from "../game/names";
import { getLang, t, tn } from "../shared/i18n";
import { showIcons } from "../shared/settings/display";
import { go } from "../shared/page";
import { $, $opt, esc, markText, score, shown, stamp } from "../shared/common";
import { allHidden, showAllCategories } from "./filters";
import { icon } from "../shared/icons";
import { itemTypes } from "../game/item-types";
import { typeHash } from "../shared/route";
import { idx } from "../shared/view";

/** [etykieta, klucz (nazwa przedmiotu, "amp:" + amplifikacja albo "arc:" + id przeciwnika, "place:" + id miejsca, "go:" + dział), rodzaj (poza przedmiotami), ocena] */
type Hit = [label: string, key: string, kind: string | null, score: number];
/** Specjalna pozycja na końcu wyników: „Wszystkie kategorie ukryte · Pokaż wszystkie”. */
const SHOW_ALL = "!showall";

function findHits(s: string): { hits: Hit[]; hiddenN: number } {
  // Amplifikacje i projekty badawcze nie są przedmiotami: trafiają do wyników jako "amp:" + nazwa amplifikacji.
  const amps: [string, string, string][] = [...idx.AMPS.keys()].map(a => [a, "amp:" + a, t("search.kind.amp")]);
  for (const [p, rs] of idx.resBy) if (!p.startsWith("→") && rs[0].unlocks) amps.push([p, "amp:" + rs[0].unlocks, t("search.kind.research", { amp: rs[0].unlocks })]);
  // Całe słowo z nazwy miejsca albo maszyny („emperor”) jest wyżej niż przedmioty, które się tak tylko zaczynają.
  const whole = (names: string[], v: number): number | null => names.some(n => n.toLowerCase() === s) ? 0 : names.some(n => n.toLowerCase().split(/[\s-]+/).includes(s)) ? v : null;
  // Przeciwnicy: nazwa w języku strony, ale angielska też trafia (tak mówi się o nich na wiki i w poradnikach).
  const arcs = (idx.D.arcs || []).flatMap((a): Hit[] => {
    const sc = [a.name[getLang()], a.name.en].map(n => score(n, s)).filter(x => x >= 0);
    return sc.length ? [[a.name[getLang()], "arc:" + a.id, t("search.kind.arc"), whole([a.name[getLang()], a.name.en], .6) ?? Math.min(...sc)]] : [];
  });
  const places = (idx.D.places || []).flatMap((p): Hit[] => {
    const sc = [p.name[getLang()], p.name.en, ...p.alias].map(n => score(n, s)).filter(x => x >= 0);
    return sc.length ? [[p.name[getLang()], "place:" + p.id, t("search.kind.place"), whole([p.name[getLang()], p.name.en], .5) ?? whole(p.alias, .7) ?? Math.min(...sc)]] : [];
  });
  // Działy i rodzaje przedmiotów: „mapa”, „klucze” albo „Trinket” mają dokąd prowadzić.
  const word = (names: string[]): number => { const l = names.map(n => score(n, s)).filter(x => x >= 0); return l.length ? Math.min(...l) : -1; };
  const go: Hit[] = ([["items", t("crumb.items")], ["amps", t("crumb.amps")], ["places", t("place.title")], ["arcs", t("arc.title")], ["map", t("map.title")], ["list", t("list.title")], ["base", t("base.btn")]] as const)
    .map(([k, l]): Hit => [l, "go:" + k, t("search.kind.section"), word([l, ...t(`search.words.${k}`).split(", ")])]).filter(x => x[3] >= 0 && x[3] < 3);
  const typeWords = new Map(t("search.words.types").split("; ").map(x => x.split("=") as [string, string]));
  for (const [k, l] of itemTypes(idx)) { const sc = k === "Other" ? -1 : word([k, ...(typeWords.get(k)?.split(", ") ?? [])]); if (sc >= 0 && sc < 3) go.push([k, "go:" + typeHash(k), tn("search.kind.type", l.length), sc]); }
  let hiddenN = 0;
  const items: [string, string, null][] = [];
  for (const n of idx.NAMES) {
    if (score(n, s) < 0) continue;
    if (shown(n)) items.push([n, n, null]); else hiddenN++;
  }
  const hits = [...[...items, ...amps].map((x): Hit => [...x, score(x[0], s)]).filter(x => x[3] >= 0), ...arcs, ...places, ...go]
    .sort((a, b) => a[3] - b[3] || a[0].localeCompare(b[0])).slice(0, 14);
  return { hits, hiddenN };
}

/** Podpina combobox: input, lista podpowiedzi (id pozycji z prefiksem pfx) i kontener (klik poza nim zamyka). */
function bindCombo(q: HTMLInputElement, sugg: HTMLElement, box: HTMLElement, pfx: string): void {
  let hits: Hit[] = [], active = 0;
  const setOpen = (open: boolean) => {
    sugg.hidden = !open; q.setAttribute("aria-expanded", String(open));
    if (!open) q.removeAttribute("aria-activedescendant");
  };
  const paint = () => {
    sugg.querySelectorAll("li[role=option]").forEach((li, i) => li.setAttribute("aria-selected", String(i === active)));
    if (hits.length) { q.setAttribute("aria-activedescendant", pfx + active); sugg.querySelectorAll("li[role=option]")[active]?.scrollIntoView({ block: "nearest" }); }
  };
  function showSugg() {
    if (!idx) return;
    const s = q.value.trim().toLowerCase();
    if (!s) { setOpen(false); return; }
    const found = findHits(s);
    hits = found.hits;
    // Ukryte kategorie nie mogą po cichu opróżnić wyników: na końcu linia z powrotem do wszystkich.
    if (found.hiddenN) hits.push([allHidden() ? t("search.allHidden") : tn("search.someHidden", found.hiddenN), SHOW_ALL, null, 9]);
    active = 0;
    const row = ([label, key, kind]: Hit, i: number) => key === SHOW_ALL
      ? `<li role="option" class="rec" id="${pfx}${i}" data-n="${SHOW_ALL}" aria-selected="${i === 0}">${icon("warn", 14)}<span>${esc(label)}</span><span class="sep" aria-hidden="true">·</span><span class="act">${t("filters.showAll")}</span></li>`
      : `<li role="option" id="${pfx}${i}" data-n="${esc(key)}" aria-selected="${i === 0}">${kind ? `<span class="${showIcons() ? "itile row amp" : "ampmark"}" aria-hidden="true">${icon(key.startsWith("go:") ? "arrow" : /^(arc|place):/.test(key) ? "target" : "bend", 16)}</span>` : stamp(key, "row")}<span class="nm">${markText(label, s)}</span><span class="t">${esc(kind || (idx.ITEMS[key] && idx.ITEMS[key].type) || (idx.byOut.has(key) ? t("search.kind.craftable") : ""))}</span></li>`;
    const none = hits.length && hits[0][1] !== SHOW_ALL ? "" : `<li class="none" role="presentation"><b>${t("search.none", { q: esc(q.value) })}</b> ${t("search.none.hint")}</li>`;
    sugg.innerHTML = none + hits.map(row).join("");
    setOpen(true); paint();
  }
  function pick(n: string) {
    if (n === SHOW_ALL) { showAllCategories(); showSugg(); q.focus(); return; }
    q.value = ""; setOpen(false); q.blur();
    if (n === "go:base") $("#bbtn").click();
    else if (n.startsWith("go:")) location.hash = n.slice(3);
    else if (n.startsWith("arc:")) location.hash = "arc-" + n.slice(4);
    else if (n.startsWith("place:")) location.hash = "place-" + n.slice(6);
    else if (n.startsWith("amp:")) location.hash = "amp-" + slug(n.slice(4)); else go(slug(n));
  }
  q.addEventListener("input", showSugg);
  q.addEventListener("focus", showSugg);
  q.addEventListener("keydown", e => {
    if (sugg.hidden || !hits.length) { if (e.key === "Escape") { if (q.value) { q.value = ""; setOpen(false); } else q.blur(); } return; }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      active = (active + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length;
      paint();
    } else if (e.key === "Enter") { e.preventDefault(); pick(hits[active][1]); }
    else if (e.key === "Escape") { e.preventDefault(); setOpen(false); }
  });
  sugg.addEventListener("mousedown", e => { const li = (e.target as Element).closest<HTMLElement>("li[data-n]"); if (li) { e.preventDefault(); pick(li.dataset.n!); } });
  // fokus poza polem i listą (klik obok, Tab dalej) zamyka podpowiedzi
  box.addEventListener("focusout", e => { if (!box.contains(e.relatedTarget as Node | null)) setOpen(false); });
}

export function bindSearch(): void {
  bindCombo($<HTMLInputElement>("#q"), $("#sugg"), $("#searchbox"), "o");
  document.addEventListener("keydown", e => {
    const el = document.activeElement as HTMLElement | null;
    const typing = !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
    if (e.key === "/" && !typing && !e.ctrlKey && !e.metaKey && !e.altKey && !document.querySelector("dialog[open]")) {
      e.preventDefault();
      const hq = $opt<HTMLInputElement>("#hq");
      (hq || $<HTMLInputElement>("#q")).focus();
    }
  });
}

/** Duże pole na stronie głównej (rysowane od nowa z każdym widokiem). */
export function bindHomeSearch(): void {
  const q = $opt<HTMLInputElement>("#hq"); if (!q) return;
  bindCombo(q, $("#hsugg"), $("#hsearch"), "h");
}
