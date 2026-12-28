// What drops from where.
import type { Container, Item } from "./types";

export const tableName = (id: string): string => id.replace(/^StaticValueLootTable_/, "");

/** Items in any of the loot tables. */
export const itemsInTables = (items: Item[], tables: string[]): Item[] =>
  items.filter(({ foundIn }) => foundIn.some(({ table }) => tables.includes(table)));

/** Which tags hint at a container. The server keeps the real list, so this is a guess. */
const HINTS = [
  { container: "AmmoBox", tags: ["Equipment.Weapon"] },
  { container: "WeaponCase", tags: ["Equipment.Weapon.Firearm"] },
  { container: "MedicalBag", tags: ["Medical", "Healing"] },
  { container: "FruitBasket", tags: ["Nature"] },
];

export function guessedContainers({ tags }: Item, containers: Container[]): Container[] {
  const hasTag = (hint: string): boolean => tags.some(tag => tag.includes(hint));
  const hints = HINTS.filter(hint => hint.tags.some(hasTag));
  return containers.filter(({ dynamicLootType }) => hints.some(({ container }) => dynamicLootType.includes(container)));
}
