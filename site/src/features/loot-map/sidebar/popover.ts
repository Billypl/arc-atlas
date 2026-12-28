// A picture beside the hovered or focused row: one shared card.
import { el, nodes } from "../../../shared/el";
import { thumbImage } from "../thumbs";

const GAP = 10;
const EDGE = 8;

export const popover = el("div", { class: "thumbtip", "aria-hidden": "true", hidden: true });
let owner: HTMLElement | null = null;

const between = (low: number, value: number, high: number): number => Math.max(low, Math.min(high, value));

function placeBeside(row: HTMLElement): void {
  const { left, right, top, bottom, height } = row.getBoundingClientRect();
  const { offsetWidth, offsetHeight } = popover;
  let x = right + GAP;
  let y = top + height / 2 - offsetHeight / 2;
  if (x + offsetWidth > innerWidth - EDGE) {
    // no room beside the sidebar (phone): above the row, else below it
    const above = top - offsetHeight - 6;
    x = between(EDGE, left + 24, innerWidth - offsetWidth - EDGE);
    y = above >= EDGE ? above : bottom + 6;
  }
  popover.style.left = `${x}px`;
  popover.style.top = `${between(EDGE, y, innerHeight - offsetHeight - EDGE)}px`;
}

function show(row: HTMLElement, src: string, name: string, note: string | null): void {
  owner = row;
  popover.replaceChildren(...nodes(thumbImage(src, "thumb"), el("b", {}, name), note && el("small", {}, note)));
  popover.hidden = false;
  placeBeside(row);
}

export function hidePopover(row = owner): void {
  if (row !== owner) return;
  popover.hidden = true;
  owner = null;
}

/** Shows the picture while the pointer is over the row, or while its checkbox has the keyboard focus (not after a click). */
export function bindPopover(row: HTMLElement, field: HTMLElement, src: string, name: string, note: string | null): void {
  const open = (): void => show(row, src, name, note);
  const close = (): void => hidePopover(row);
  row.addEventListener("mouseenter", open);
  row.addEventListener("mouseleave", close);
  field.addEventListener("focus", () => {
    if (field.matches(":focus-visible")) open();
  });
  field.addEventListener("blur", close);
}
