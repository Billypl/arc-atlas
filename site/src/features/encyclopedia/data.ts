// The page's data: encyclopedia.json, or without it the loot map's item list.
import type { Encyclopedia, Item } from "../../game/encyclopedia/types";
import type { LootItemData } from "../../game/loot-map/types";

export let encyclopedia: Encyclopedia = { items: [], containers: [], staticContainers: [], lootTables: [] };

const basicItem = ({ ids, name, rarity, icon }: LootItemData): Item => ({
  id: ids[0],
  name,
  rarity: rarity || "Common",
  icon,
  weight: null,
  maxStack: null,
  category: null,
  subcategory: null,
  type: null,
  maps: [],
  tags: [],
  source: "basic",
  foundIn: [],
});

async function loadFull(): Promise<Encyclopedia | null> {
  try {
    const response = await fetch("data/encyclopedia.json");
    return response.ok ? await response.json() as Encyclopedia : null;
  } catch {
    return null;
  }
}

export async function loadEncyclopedia(): Promise<void> {
  const full = await loadFull();
  if (full) {
    encyclopedia = full;
    return;
  }
  const response = await fetch("data/items.json");
  const items = (await response.json() as LootItemData[]).map(basicItem);
  encyclopedia = { ...encyclopedia, items };
}
