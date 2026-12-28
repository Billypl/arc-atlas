/*
 * Wstecz i Dalej wracają do tego samego miejsca na stronie.
 * Każdy wpis historii dostaje klucz (history.state.k), a przewinięcie trzymamy pod nim. Treść rysujemy sami po
 * zmianie hasha, więc przeglądarka nie umie tego przywrócić; strony z modelem rosną dopiero po wczytaniu danych.
 */
const STORAGE = "arc-scroll";
/** Tyle ostatnich miejsc zostaje między odświeżeniami. */
const KEPT = 60;
/** Tak długo pilnujemy miejsca, gdy strona jeszcze rośnie. */
const HOLD_MS = 3000;
const PLAYER_MOVES = ["wheel", "touchstart", "keydown", "pointerdown"];

/** Przewinięcie pod kluczem wpisu historii. */
let positions: Record<string, number> = {};
let current = "";
/** Kończy pilnowanie miejsca; null: nic nie pilnujemy. */
let release: (() => void) | null = null;

function savePositions(): void {
  const last = Object.entries(positions).slice(-KEPT);
  try {
    sessionStorage.setItem(STORAGE, JSON.stringify(Object.fromEntries(last)));
  } catch {
    /* pełna albo wyłączona */
  }
}

export function bindScroll(): void {
  try {
    history.scrollRestoration = "manual";
    positions = JSON.parse(sessionStorage.getItem(STORAGE) || "{}") as Record<string, number>;
  } catch {
    /* bez pamięci między odświeżeniami */
  }
  addEventListener("scroll", () => {
    if (current && !release) positions[current] = Math.round(scrollY);
  }, { passive: true });
  addEventListener("pagehide", savePositions);
}

const newKey = (): string => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/** Klucz bieżącego wpisu historii; nowy wpis dostaje swój. */
function entryKey(): { key: string; visited: boolean } {
  const known = (history.state as { k?: string } | null)?.k;
  if (known) return { key: known, visited: true };
  const key = newKey();
  try {
    history.replaceState({ ...history.state, k: key }, "");
  } catch {
    /* bez wpisu: Wstecz zacznie od góry */
  }
  return { key, visited: false };
}

/** Strona z modelem rośnie jeszcze po narysowaniu: trzymamy miejsce przez chwilę albo do pierwszego ruchu gracza. */
function hold(top: number): void {
  const observer = new ResizeObserver(() => scrollTo({ top }));
  const end = (): void => {
    observer.disconnect();
    clearTimeout(timer);
    for (const move of PLAYER_MOVES) removeEventListener(move, end);
    release = null;
  };
  const timer = setTimeout(end, HOLD_MS);
  for (const move of PLAYER_MOVES) addEventListener(move, end, { passive: true });
  release = end;
  observer.observe(document.body);
}

/** Po narysowaniu widoku: nowy wpis zaczyna od góry, odwiedzony wraca tam, gdzie był. */
export function settleScroll(toTop = false): void {
  release?.();
  const { key, visited } = entryKey();
  const top = visited && !toTop ? positions[key] || 0 : 0;
  current = key;
  scrollTo({ top });
  positions[key] = top;
  if (top) hold(top);
}
