// The search box and the keys that lead from it through the lists.
import { $ } from "../../../shared/dom";
import { refresh, select } from "../page";
import { state } from "../state";
import { hidePopover } from "./popover";

const TYPING_DELAY = 120;

/** Rows of the lists that can take focus (not the ones in a folded list). */
const visibleRows = (): HTMLElement[] =>
  [...$("#groups").querySelectorAll<HTMLElement>(".res")].filter(row => row.offsetParent);

function bindField(field: HTMLInputElement): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  field.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      state.query = field.value.trim();
      refresh();
    }, TYPING_DELAY);
  });
  field.addEventListener("keydown", event => {
    if (event.key !== "ArrowDown") return;
    event.preventDefault();
    visibleRows()[0]?.focus();
  });
}

/** The arrow keys move through every row (items, then spots); up from the first goes back to the search box. */
function bindRows(list: HTMLElement, field: HTMLInputElement): void {
  list.addEventListener("keydown", event => {
    const { key, target } = event;
    const isArrow = key === "ArrowDown" || key === "ArrowUp";
    if (!isArrow || !(target as Element).classList.contains("res")) return;
    event.preventDefault();
    const rows = visibleRows();
    const next = rows.indexOf(target as HTMLElement) + (key === "ArrowDown" ? 1 : -1);
    if (next < 0) field.focus();
    else rows[Math.min(next, rows.length - 1)].focus();
  });
  list.addEventListener("scroll", () => hidePopover(), { passive: true });
}

/** In the header Esc belongs to the header: it closes the suggestions, the menu or a drawer. */
const isInHeader = ({ target }: KeyboardEvent): boolean => !!(target as Element).closest?.("#top, dialog");

function onKey(event: KeyboardEvent): void {
  if (event.key !== "Escape" || isInHeader(event)) return;
  const help = $<HTMLDetailsElement>("#help");
  if (help.open) help.open = false;
  else select(null);
}

export function bindSearch(): void {
  const field = $<HTMLInputElement>("#find");
  bindField(field);
  bindRows($("#groups"), field);
  document.addEventListener("keydown", onKey);
}
