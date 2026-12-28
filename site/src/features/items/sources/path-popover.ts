/*
 * Dymek ze ścieżką przy wierszu recyklingu. Najechanie myszą pokazuje go na chwilę; klik, dotyk albo Enter i spacja
 * przypina (aria-expanded), a drugi klik, Esc albo klik poza nim zamyka. Warstwa górna (popover="manual"), bo tabela
 * przewija się w swoim pojemniku i ucięłaby zwykły dymek; położenie liczy się od przycisku.
 */

interface Open {
  button: HTMLButtonElement;
  box: HTMLElement;
  isPinned: boolean;
}

/** Najmniejszy odstęp od brzegu okna i odstęp od przycisku. */
const EDGE = 8;
const GAP = 6;
/** Tyle czasu ma mysz na przejście z przycisku na dymek. */
const HIDE_DELAY = 160;

let open: Open | null = null;
let hideTimer = 0;
let isPageBound = false;

function place(): void {
  if (!open) return;
  const { button, box } = open;
  const { top, bottom, right } = button.getBoundingClientRect();
  const { offsetWidth: width, offsetHeight: height } = box;
  const left = Math.min(Math.max(EDGE, right - width), document.documentElement.clientWidth - width - EDGE);
  const isBelow = bottom + GAP + height <= window.innerHeight - EDGE || top - GAP - height < EDGE;
  box.style.left = `${Math.max(EDGE, left)}px`;
  box.style.top = `${isBelow ? bottom + GAP : top - GAP - height}px`;
}

function close(hasFocusBack = false): void {
  clearTimeout(hideTimer);
  if (!open) return;
  const { button, box } = open;
  open = null;
  button.setAttribute("aria-expanded", "false");
  if (box.isConnected && box.matches(":popover-open")) box.hidePopover();
  if (hasFocusBack && button.isConnected) button.focus();
}

const boxOf = (button: HTMLButtonElement): HTMLElement | null =>
  document.getElementById(button.getAttribute("aria-controls")!);

function show(button: HTMLButtonElement, isPinned: boolean): void {
  clearTimeout(hideTimer);
  if (open?.button === button) {
    open.isPinned ||= isPinned;
    button.setAttribute("aria-expanded", String(open.isPinned));
    return;
  }
  close();
  const box = boxOf(button);
  if (!box) return;
  open = { button, box, isPinned };
  box.showPopover();
  button.setAttribute("aria-expanded", String(isPinned));
  place();
}

function toggle(button: HTMLButtonElement): void {
  if (open?.button === button && open.isPinned) close();
  else show(button, true);
}

function hideSoon(): void {
  clearTimeout(hideTimer);
  if (open && !open.isPinned) hideTimer = window.setTimeout(() => close(), HIDE_DELAY);
}

function closeOutside(event: Event): void {
  const target = event.target as Node;
  if (open && !open.box.contains(target) && !open.button.contains(target)) close();
}

function closeOnEscape(event: KeyboardEvent): void {
  if (event.key !== "Escape" || !open) return;
  event.stopPropagation();
  close(open.isPinned || open.box.contains(document.activeElement));
}

/** Raz na całą stronę: tabela rysuje się od nowa, a dymek jest zawsze najwyżej jeden. */
function bindPage(): void {
  if (isPageBound) return;
  isPageBound = true;
  document.addEventListener("pointerdown", closeOutside);
  document.addEventListener("focusin", closeOutside);
  document.addEventListener("keydown", closeOnEscape, true);
  window.addEventListener("resize", place);
  document.addEventListener("scroll", place, { capture: true, passive: true });
}

export function bindPathPopovers(panel: HTMLElement): void {
  // dymek z poprzedniego rysowania zniknął razem z tabelą
  if (open && !open.box.isConnected) {
    open = null;
    clearTimeout(hideTimer);
  }
  const onMouse = (action: () => void) => ({ pointerType }: PointerEvent): void => {
    if (pointerType === "mouse") action();
  };
  for (const button of panel.querySelectorAll<HTMLButtonElement>(".pbtn")) {
    button.onclick = () => toggle(button);
    button.onpointerenter = onMouse(() => show(button, false));
    button.onpointerleave = onMouse(hideSoon);
    const box = boxOf(button);
    if (!box) continue;
    box.onpointerenter = () => clearTimeout(hideTimer);
    box.onpointerleave = onMouse(hideSoon);
  }
  bindPage();
}
