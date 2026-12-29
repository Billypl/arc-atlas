/*
 * Znaczek przedmiotu: perforowany kremowy papier z ramką w kolorze rzadkości.
 * hd: nagłówek (nazwa, wartość jako nominał albo inicjały, rzadkość); row: w wierszach, z nominałem (wartością),
 * a bez wartości ze znakiem rzadkości; tok: najmniejszy, bez tekstu (naklejony w albumie Listy).
 *
 * Z ikonami (ustawienie „Wygląd przedmiotów”) zamiast znaczka kafelek: ciemne tło z ukośnym przejściem od
 * odcienia rzadkości, na nim duży obrazek z wiki, bez tekstu (rzadkość i wartość są obok, w linii meta
 * i w pasku werdyktu). Album Listy zostaje przy znaczkach, przedmiot bez ikony ma uproszczony znaczek.
 */
import { slug } from "../game/names";
import { esc } from "./dom";
import { fmt } from "./format";
import { t } from "./i18n";
import { rarity } from "./items";
import { rarityName, rarityShape } from "./rarity";
import { showIcons } from "./settings/display";
import { homePath } from "./site-path";
import { idx } from "./view";

export type StampSize = "hd" | "row" | "tok";

/** Obrazek: ile pikseli ma na ekranie i w którym rozmiarze pliku leży (icons/<rozmiar>/, z fetch_data.py). */
interface IconSize {
  px: number;
  file: number;
}

// Każdy kafelek bierze miniaturę około 2× większą niż obrazek na ekranie. Wiersz: kafelek 36 px;
// nagłówek: kafelek 112 px (na telefonie 84 px, a obrazek 70 px).
const ICON_ROW: IconSize = { px: 30, file: 64 };
const ICON_HD: IconSize = { px: 94, file: 192 };

const iconOf = (name: string): string | null => (showIcons() && idx.ITEMS[name]?.icon) || null;

const iconImg = (file: string, size: IconSize): string =>
  `<img class="si" src="${homePath()}icons/${size.file}/${encodeURIComponent(file)}" width="${size.px}" height="${size.px}"`
  + ` alt="" loading="lazy" decoding="async">`;

/** Inicjały na znaczek: pierwsze litery dwóch pierwszych słów („Mechanical Components” → MC). */
export function initials(name: string): string {
  const words = name.replace(/[^\p{L}\p{N}\s-]/gu, "").split(/[\s-]+/).filter(Boolean);
  if (!words.length) return "?";
  const letters = words.length === 1 ? words[0].slice(0, 2) : words[0][0] + words[1][0];
  return letters.toUpperCase();
}

/** Nominał na małym znaczku: najwyżej 4 znaki (640, 2.7k, 27k). */
export function shortDen(value: number): string {
  if (value < 1000) return String(Math.round(value));
  const thousands = value / 1000;
  const rounded = thousands < 10 ? Math.round(thousands * 10) / 10 : Math.round(thousands);
  return `${rounded}k`;
}

function rowStamp(name: string): string {
  const color = `rar-${rarity(name)}`;
  const file = iconOf(name);
  if (file) return `<span class="itile row ${color}" aria-hidden="true">${iconImg(file, ICON_ROW)}</span>`;
  const value = idx.ITEMS[name]?.value;
  if (value != null) {
    return `<span class="stamp row ${color}" aria-hidden="true"><span class="face">${esc(shortDen(value))}</span></span>`;
  }
  // bez wartości: zamiast pustej twarzy znak rzadkości (ten sam kształt co kropka), na środku
  const sign = `<svg width="14" height="14" viewBox="-7 -7 14 14">${rarityShape(rarity(name), 4.5, "", "0 0")}</svg>`;
  return `<span class="stamp row ${color}" aria-hidden="true"><span class="face sym">${sign}</span></span>`;
}

/** Klasa z mniejszym pismem dla długiego nominału. */
function denominationClass(value: number | null | undefined, text: string): string {
  if (value == null) return " ini";
  return text.length >= 4 ? ` l${Math.min(text.length, 6)}` : "";
}

function headStamp(name: string): string {
  const value = idx.ITEMS[name]?.value;
  const rarityText = rarityName(name);
  const label = value != null
    ? t("stamp.aria", { rarity: rarityText, v: fmt(value) })
    : t("stamp.aria.noValue", { rarity: rarityText });
  const attributes = `role="img" aria-label="${esc(label)}"`;
  const color = `rar-${rarity(name)}`;
  const file = iconOf(name);
  if (file) return `<div class="itile hd ${color}" ${attributes}>${iconImg(file, ICON_HD)}</div>`;
  const denomination = value != null ? String(Math.round(value)) : initials(name);
  const face = `<span class="snm">${esc(name)}</span>`
    + `<span class="den${denominationClass(value, denomination)}">${esc(denomination)}</span>`
    + `<span class="rk">${esc(rarityText)}</span>`;
  return `<div class="stamp hd ${color}" ${attributes}><div class="face">${face}</div></div>`;
}

export function stamp(name: string, size: StampSize): string {
  switch (size) {
    case "hd":
      return headStamp(name);
    case "row":
      return rowStamp(name);
    case "tok":
      return `<span class="stamp tok rar-${rarity(name)}" aria-hidden="true"><span class="face"></span></span>`;
  }
}

/** Wiersz z małym znaczkiem i nazwą (strona główna, listy przedmiotów); sub: drugi, szary tekst. */
export function stampRow(name: string, sub = "", tail = ""): string {
  const text = esc(name);
  const extra = (sub ? `<span class="ss">${sub}</span>` : "") + (tail ? `<span class="st-q">${tail}</span>` : "");
  const content = `${stamp(name, "row")}<span class="sn">${text}</span>${extra}`;
  return `<li><a class="srow" href="#${slug(name)}" title="${text}">${content}</a></li>`;
}
