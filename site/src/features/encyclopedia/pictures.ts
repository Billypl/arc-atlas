// Pictures of items and containers.
import type { Item } from "../../game/encyclopedia/types";
import { el, type Attributes } from "../../shared/el";

export const itemPicture = ({ icon, name }: Item, attributes: Attributes = {}): HTMLElement =>
  el("img", { ...attributes, src: `icons/${icon}.webp`, alt: name.en });

/** Nothing for a container without a picture. */
export const containerPicture = (thumb: string | undefined, alt: string, attributes: Attributes): HTMLElement | false =>
  !!thumb && el("img", { ...attributes, src: `thumbs/${thumb}`, alt });

export const rarityBar = ({ rarity }: Item): HTMLElement => el("div", { class: `rarity-bar rarity-${rarity || "Common"}` });
