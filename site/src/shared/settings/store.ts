// localStorage z JSON; brak dostępu (tryb prywatny, zablokowane dane strony) daje wartość domyślną.
export const store = {
  get<T>(key: string, fallback: T): T {
    try {
      const saved = localStorage.getItem(key);
      return saved ? JSON.parse(saved) as T : fallback;
    } catch {
      return fallback;
    }
  },

  /** Zapisany obiekt; brakujące pola biorą wartości z `defaults`. */
  merged<T extends object>(key: string, defaults: T): T {
    return { ...defaults, ...store.get<Partial<T>>(key, {}) };
  },

  set(key: string, value: unknown): void {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* bez zapisu */
    }
  },
};
