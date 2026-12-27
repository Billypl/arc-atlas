/* ---------- drawer: side sheet (desktop) / bottom sheet (phone) ---------- */
// Natywny <dialog> z showModal(): reszta strony jest nieaktywna (inert), Esc zamyka, tło przyciemnia ::backdrop.
// Do tego: pułapka fokusu na Tab (przeglądarka pozwala wyjść z dialogu na swój pasek adresu), klik w tło zamyka,
// po zamknięciu fokus wraca do przycisku, który otworzył szufladę (albo do ⋯ na telefonie, gdy przycisk jest w menu).
import { $, $opt } from "../shared/common";
import { icon } from "../shared/icons";

let opener: HTMLElement | null = null, openerSel = "";
// Przycisk w panelu mógł się przerysować, gdy szuflada była otwarta: wtedy szukamy jego odpowiednika.
const shown = (el: HTMLElement | null): el is HTMLElement => !!el && el.isConnected && el.offsetParent !== null;

const focusables = (root: HTMLElement): HTMLElement[] =>
  [...root.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex='-1'])")]
    .filter(el => el.offsetParent !== null || el === document.activeElement);

export function openDrawer(id: string, from: HTMLElement | null): void {
  const d = $<HTMLDialogElement>(id);
  if (d.open) return;
  opener = from;
  openerSel = from ? (from.id ? "#" + from.id : from.hasAttribute("data-openbase") ? "[data-openbase]" : "") : "";
  for (const b of document.querySelectorAll<HTMLElement>(`[aria-controls="${id.slice(1)}"]`)) b.setAttribute("aria-expanded", "true");
  d.showModal();
  document.documentElement.classList.add("locked");
  // fokus na pierwszy element treści (nie na „zamknij”), żeby od razu działała klawiatura
  const first = d.querySelector<HTMLElement>(".sheet-b input, .sheet-b button") || d.querySelector<HTMLElement>("[data-close]");
  first?.focus();
}

export function closeDrawer(id: string): void {
  const d = $<HTMLDialogElement>(id);
  if (d.open) d.close();
}

/** Podpina zamykanie (przycisk, tło, Esc) i pułapkę fokusu; onClose po każdym zamknięciu. */
export function bindDrawer(id: string, onClose?: () => void): void {
  const d = $<HTMLDialogElement>(id);
  d.querySelector<HTMLElement>("[data-close]")!.innerHTML = icon("close", 16);
  d.addEventListener("click", e => {
    if ((e.target as Element).closest("[data-close]")) { d.close(); return; }
    // klik w ::backdrop trafia w sam <dialog> poza jego prostokątem
    if (e.target === d) {
      const r = d.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
    }
  });
  d.addEventListener("keydown", e => {
    if (e.key !== "Tab") return;
    const list = focusables(d); if (!list.length) return;
    const first = list[0], last = list[list.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  d.addEventListener("close", () => {
    document.documentElement.classList.remove("locked");
    for (const b of document.querySelectorAll<HTMLElement>(`[aria-controls="${id.slice(1)}"]`)) b.setAttribute("aria-expanded", "false");
    const again = openerSel ? $opt(openerSel) : null;
    const back = [opener, again, $opt("#menubtn"), $opt("#main")].find(shown) || $opt("#main");
    opener = null; openerSel = "";
    back?.focus();
    onClose?.();
  });
}
