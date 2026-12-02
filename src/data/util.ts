// Drobne narzędzia wspólne dla indeksu i kalkulatora (bez DOM).

export const slug = (n: string): string =>
  n.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function push<K, V>(m: Map<K, V[]>, k: K, v: V): void {
  let a = m.get(k);
  if (!a) m.set(k, (a = []));
  a.push(v);
}

/** „Gunsmith 3” -> ["Gunsmith", 3]; stół bez poziomu („Inventory”) -> [nazwa, 0]. */
export const stParse = (s: string): [name: string, level: number] => {
  const m = /^(.*) (\d+)$/.exec(s);
  return m ? [m[1], +m[2]] : [s, 0];
};

// Workbench (i Workshop) jest od początku, a craft „Inventory” zależy od umiejętności, których nie śledzimy:
// liczą się jako dostępne.
export const FREE_ST: ReadonlySet<string> = new Set(["Inventory", "Workbench", "Workshop"]);
