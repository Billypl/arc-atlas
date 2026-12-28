/*
 * Szuflada: panel z boku (komputer) albo od dołu (telefon).
 * Natywny <dialog> z showModal(): reszta strony jest nieaktywna (inert), Esc zamyka, tło przyciemnia ::backdrop.
 * Do tego: pułapka fokusu na Tab (przeglądarka pozwala wyjść z dialogu na swój pasek adresu), klik w tło zamyka,
 * po zamknięciu fokus wraca do przycisku, który otworzył szufladę (albo do ⋯ na telefonie, gdy przycisk jest w menu).
 */
import { $, $opt } from "./dom";
import { icon } from "./icons";

const FOCUSABLE = [
  "a[href]", "button:not([disabled])", "input:not([disabled])", "select", "textarea", "[tabindex]:not([tabindex='-1'])",
].join(", ");

let opener: HTMLElement | null = null;
/** Selektor tego przycisku: panel mógł się przerysować, gdy szuflada była otwarta, i wtedy szukamy odpowiednika. */
let openerSelector = "";

const isShown = (el: HTMLElement | null): el is HTMLElement => !!el && el.isConnected && el.offsetParent !== null;

function selectorOf(button: HTMLElement): string {
  if (button.id) return `#${button.id}`;
  return button.hasAttribute("data-openbase") ? "[data-openbase]" : "";
}

function focusables(root: HTMLElement): HTMLElement[] {
  const all = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)];
  return all.filter(el => el.offsetParent !== null || el === document.activeElement);
}

/** Przyciski szuflady mówią czytnikom ekranu, czy jest otwarta. */
function setExpanded(id: string, expanded: boolean): void {
  const buttons = document.querySelectorAll<HTMLElement>(`[aria-controls="${id.slice(1)}"]`);
  for (const button of buttons) button.setAttribute("aria-expanded", String(expanded));
}

export function openDrawer(id: string, from: HTMLElement | null): void {
  const dialog = $<HTMLDialogElement>(id);
  if (dialog.open) return;
  opener = from;
  openerSelector = from ? selectorOf(from) : "";
  setExpanded(id, true);
  dialog.showModal();
  document.documentElement.classList.add("locked");
  // fokus na pierwszy element treści (nie na „zamknij”), żeby od razu działała klawiatura
  const first = dialog.querySelector<HTMLElement>(".sheet-b input, .sheet-b button")
    ?? dialog.querySelector<HTMLElement>("[data-close]");
  first?.focus();
}

export function closeDrawer(id: string): void {
  const dialog = $<HTMLDialogElement>(id);
  if (dialog.open) dialog.close();
}

/** Klik w ::backdrop trafia w sam <dialog>, poza jego prostokątem. */
function isOnBackdrop(event: MouseEvent, dialog: HTMLDialogElement): boolean {
  if (event.target !== dialog) return false;
  const { left, right, top, bottom } = dialog.getBoundingClientRect();
  return event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom;
}

function keepFocusInside(event: KeyboardEvent, dialog: HTMLDialogElement): void {
  if (event.key !== "Tab") return;
  const inside = focusables(dialog);
  if (!inside.length) return;
  const [edge, opposite] = event.shiftKey ? [inside[0], inside[inside.length - 1]] : [inside[inside.length - 1], inside[0]];
  if (document.activeElement !== edge) return;
  event.preventDefault();
  opposite.focus();
}

function returnFocus(): void {
  const redrawn = openerSelector ? $opt(openerSelector) : null;
  const target = [opener, redrawn, $opt("#menubtn"), $opt("#main")].find(isShown) ?? $opt("#main");
  opener = null;
  openerSelector = "";
  target?.focus();
}

/** Podpina zamykanie (przycisk, tło, Esc) i pułapkę fokusu; onClose po każdym zamknięciu. */
export function bindDrawer(id: string, onClose?: () => void): void {
  const dialog = $<HTMLDialogElement>(id);
  dialog.querySelector<HTMLElement>("[data-close]")!.innerHTML = icon("close", 16);
  dialog.addEventListener("click", event => {
    const isCloseButton = !!(event.target as Element).closest("[data-close]");
    if (isCloseButton || isOnBackdrop(event, dialog)) dialog.close();
  });
  dialog.addEventListener("keydown", event => keepFocusInside(event, dialog));
  dialog.addEventListener("close", () => {
    document.documentElement.classList.remove("locked");
    setExpanded(id, false);
    returnFocus();
    onClose?.();
  });
}
