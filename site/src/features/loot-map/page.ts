/*
 * What the parts ask the page to do. main.ts connects it at start: the sidebar, the map and the card change each other,
 * but don't import each other in a circle.
 */
import type { Selection } from "../../game/loot-map/types";

interface Page {
  /** draws everything again: sidebar, card, markers, and writes the address */
  refresh(): void;
  /** draws the markers again */
  redraw(): void;
  /** opens a card, or closes it */
  select(selection: Selection | null): void;
}

let page: Page;

export function connectPage(target: Page): void {
  page = target;
}

export const refresh = (): void => page.refresh();
export const redraw = (): void => page.redraw();
export const select = (selection: Selection | null): void => page.select(selection);
