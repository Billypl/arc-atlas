// Marker colours: fixed per item name and the same on every map.

/** Ordered for contrast between neighbours: the first six are the ones a family usually needs. */
const PALETTE = [
  "#f2b544", "#4fb3e8", "#ef5b4c", "#7bd389", "#c58cf2", "#5ee0d0", "#f29f5c", "#f28cb1", "#a3b4ff", "#d7e86a",
  "#ff6f91", "#9be3ff", "#ffd28a", "#b0f2a0", "#e0a3ff", "#6fd1a6", "#ff9e7a", "#8fa8c8", "#f7e07a", "#c9c9c9",
];

/** Colours players learn: the common items are pinned, the rest hash into the palette. */
const ITEM_COLOR: Record<string, string> = {
  "Raider Cache": "#f2b544",
  "First Wave Cache": "#f29f5c",
  "Medical Bag": "#ef5b4c",
  "Ammo Box": "#4fb3e8",
  "Weapon Case": "#c58cf2",
  "Worn Backpack": "#7bd389",
  "Grenade Tube": "#f29f5c",
  "Raider Weapons Rack": "#5ee0d0",
  "Basket of Fruit": "#f28cb1",
  "Wasp Husk": "#f2b544",
  "Rocketeer Husk": "#ef5b4c",
  "Baron Husk": "#c58cf2",
  "ARC Courier": "#5ee0d0",
  "Crashed ARC Probe": "#ef5b4c",
  "Field Depot": "#4fb3e8",
};

function hash(text: string): number {
  return [...text].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7);
}

export const itemColor = (name: string): string => ITEM_COLOR[name] ?? PALETTE[hash(name) % PALETTE.length];

/** Environment containers are coloured by category; `categories` are all of the map's, sorted. */
export function categoryColor(category: string, categories: string[]): string {
  return PALETTE[(categories.indexOf(category) + 3) % PALETTE.length];
}
