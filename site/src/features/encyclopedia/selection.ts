// The item whose details are open: its tile is outlined.
import { all } from "../../shared/dom";

let selected: string | null = null;

export const isSelected = (id: string): boolean => id === selected;

export function selectItem(id: string | null): void {
  selected = id;
  for (const tile of all(".tile")) tile.classList.toggle("selected", tile.dataset.id === id);
}
