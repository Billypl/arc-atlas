// Linki do stron atlasu i do wiki.
import { slug } from "../game/names";
import { esc } from "./dom";
import { rarityDot, rarityHint } from "./rarity";
import { V, idx } from "./view";

/** Link do przedmiotu z kropką rzadkości; plain: bez kropki (w zdaniach, np. fakty pod nagłówkiem). */
export function link(name: string, extra = "", plain = false): string {
  const classes = `it${name === V.cur ? " cur" : ""}${plain ? " plain" : ""}`;
  const text = `<span class="nm">${esc(name)}</span>`;
  const content = plain ? text : rarityDot(name) + text + rarityHint(name);
  return `<a class="${classes}" href="#${slug(name)}" ${extra}>${content}</a>`;
}

/** Link do strony amplifikacji; nieznana nazwa zostaje zwykłym tekstem. */
export const ampLink = (name: string): string =>
  idx.AMPS.has(name) ? `<a class="wl" href="#amp-${slug(name)}">${esc(name)}</a>` : esc(name);

export const wikiUrl = (page: string): string => `https://arcraiders.wiki/wiki/${encodeURIComponent(page.replace(/ /g, "_"))}`;

/** Adres katalogu z jednym rodzajem przedmiotów (bez #). */
export const typeHash = (type: string): string => `items-${slug(type)}`;
