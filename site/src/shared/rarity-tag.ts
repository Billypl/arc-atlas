// Rarity as an element, for the pages that build DOM (the loot map and the encyclopedia): shape, colour and name.
import { el } from "./el";
import { t } from "./i18n";
import { RARITIES } from "./rarity";

/** The class that brings the rarity's colour from tokens.css; without a known rarity: rar-none. */
export function rarityClass(rarity: string | null | undefined): string {
  const known = RARITIES.find(name => name === rarity?.toLowerCase());
  return `rar-${known ?? "none"}`;
}

/** The name in the page's language; one the site doesn't know stays as the data writes it. */
export function rarityLabel(rarity: string | null | undefined): string {
  const known = RARITIES.find(name => name === rarity?.toLowerCase());
  return known ? t(`rarity.${known}`) : rarity || t("rarity.none");
}

export const rarityTag = (rarity: string | null | undefined): HTMLElement =>
  el("span", { class: `rtxt ${rarityClass(rarity)}` },
    el("span", { class: `dot ${rarityClass(rarity)}`, "aria-hidden": "true" }), rarityLabel(rarity));
