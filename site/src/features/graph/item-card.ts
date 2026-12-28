// Karta zaznaczonego przedmiotu na grafie i mapie.
import { slug } from "../../game/names";
import { $opt, esc } from "../../shared/dom";
import { icon } from "../../shared/icons";
import { go } from "../../shared/page";
import { rarityDot } from "../../shared/rarity";
import { idx } from "../../shared/view";
import { t } from "./texts";

export const EMPTY_CARD = '<div class="minfo" id="minfo" hidden></div>';

/** Ile przedmiotów jest przed tym i za nim. */
export const chainText = (before: number, after: number): string =>
  `${t("map.info.from", { n: before })} · ${t("map.info.to", { n: after })}`;

export function cardHead(name: string, chain: string): string {
  const { type, rarity } = idx.ITEMS[name] || {};
  const kind = esc(type || t("filters.other")) + (rarity ? ` · ${esc(rarity)}` : "");
  return `<div class="mi-n">${rarityDot(name)}<b>${esc(name)}</b></div>
    <div class="mi-f">${kind}</div>
    <div class="mi-f">${chain}</div>`;
}

export const currentNote = (): string => `<div class="mi-f">${t("map.info.current")}</div>`;

export const openButton = (name: string): string =>
  `<button class="btn sm" id="mopen">${t("map.info.open", { item: esc(name) })}${icon("arrow", 12)}</button>`;

export const closeButton = (): string =>
  `<button class="btn sm ghost ico mi-x" id="mclose" aria-label="${esc(t("graph.clear"))}">${icon("close", 14)}</button>`;

/** Pokazuje kartę przedmiotu i podpina jej przyciski. */
export function showCard(name: string, html: string, onClose: () => void): void {
  const card = $opt("#minfo")!;
  card.innerHTML = html;
  card.hidden = false;
  const open = $opt("#mopen");
  const close = $opt("#mclose");
  if (open) open.onclick = () => go(slug(name));
  if (close) close.onclick = onClose;
}

export function hideCard(): void {
  $opt("#minfo")!.hidden = true;
}
