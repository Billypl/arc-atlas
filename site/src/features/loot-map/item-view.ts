// How an item looks in lists.
import type { LootItem } from "../../game/loot-map/types";
import { el } from "../../shared/el";

export function itemIcon({ icon }: LootItem, size = 28): HTMLElement {
  if (!icon) return el("span", { class: "loot-ic", style: `width:${size}px;height:${size}px` });
  return el("img", { class: "loot-ic", src: `icons/${icon}.webp`, alt: "", width: size, height: size, loading: "lazy" });
}

export const rarityTag = ({ rarity }: LootItem): HTMLElement | null =>
  rarity ? el("small", { class: `rar r-${rarity.toLowerCase()}` }, rarity) : null;
