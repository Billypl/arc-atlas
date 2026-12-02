// localStorage z JSON; brak dostępu (tryb prywatny, zablokowane dane strony) daje wartość domyślną.
export const store = {
  get<T>(k: string, d: T): T {
    try { const v = localStorage.getItem(k); return v ? JSON.parse(v) as T : d; } catch { return d; }
  },
  set(k: string, v: unknown): void {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* bez zapisu */ }
  },
};
