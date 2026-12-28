/* ---------- Wstecz i Dalej wracają do tego samego miejsca na stronie ---------- */
// Każdy wpis historii dostaje klucz (history.state.k), a przewinięcie trzymamy pod nim. Treść rysujemy sami po
// zmianie hasha, więc przeglądarka nie umie tego przywrócić; strony z modelem rosną dopiero po wczytaniu danych.
const KEY = "arc-scroll";
let pos: Record<string, number> = {}, cur = "", stop: (() => void) | null = null;

export function bindScroll(): void {
  try { history.scrollRestoration = "manual"; pos = JSON.parse(sessionStorage.getItem(KEY) || "{}") as Record<string, number>; } catch { /* bez pamięci między odświeżeniami */ }
  addEventListener("scroll", () => { if (cur && !stop) pos[cur] = Math.round(scrollY); }, { passive: true });
  addEventListener("pagehide", () => { try { sessionStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.entries(pos).slice(-60)))); } catch { /* pełna albo wyłączona */ } });
}

/** Po narysowaniu widoku: nowy wpis zaczyna od góry, odwiedzony wraca tam, gdzie był. */
export function settleScroll(top = false): void {
  stop?.();
  const k = (history.state as { k?: string } | null)?.k;
  cur = k || Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  if (!k) try { history.replaceState({ ...history.state, k: cur }, ""); } catch { /* bez wpisu: Wstecz zacznie od góry */ }
  const want = k && !top ? pos[k] || 0 : 0;
  scrollTo({ top: want });
  pos[cur] = want;
  if (!want) return;
  // strona z modelem rośnie jeszcze po narysowaniu: trzymamy miejsce przez 3 s albo do pierwszego ruchu gracza
  const EV = ["wheel", "touchstart", "keydown", "pointerdown"];
  const ro = new ResizeObserver(() => scrollTo({ top: want }));
  const end = (): void => { ro.disconnect(); clearTimeout(timer); for (const e of EV) removeEventListener(e, end); stop = null; };
  const timer = setTimeout(end, 3000);
  for (const e of EV) addEventListener(e, end, { passive: true });
  stop = end;
  ro.observe(document.body);
}
