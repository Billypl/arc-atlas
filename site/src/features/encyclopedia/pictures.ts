// Pictures of items and containers.
import type { Item } from "../../game/encyclopedia/types";
import { el, type Attributes } from "../../shared/el";
import { nameOf } from "../../shared/i18n/name-of";
import { rarityClass } from "../../shared/rarity-tag";

export const itemPicture = ({ icon, name }: Item, attributes: Attributes = {}): HTMLElement =>
  el("img", { ...attributes, src: `icons/${icon}.webp`, alt: nameOf(name) });

/** Nothing for a container without a picture. */
export const containerPicture = (thumb: string | undefined, alt: string, attributes: Attributes): HTMLElement | false =>
  !!thumb && el("img", { ...attributes, src: `thumbs/${thumb}`, alt });

/** The dark plate under a picture, in the tint of the rarity. */
export const plate = ({ rarity }: Item): string => `itile ${rarityClass(rarity)}`;
