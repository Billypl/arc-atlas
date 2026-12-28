// Stoły: nazwa z poziomem („Gunsmith 3”) i te, które każdy ma od początku.

/** „Gunsmith 3” -> ["Gunsmith", 3]; stół bez poziomu („Inventory”) -> [nazwa, 0]. */
export function parseStation(text: string): [name: string, level: number] {
  const match = /^(.*) (\d+)$/.exec(text);
  return match ? [match[1], +match[2]] : [text, 0];
}

// Workbench (i Workshop) jest od początku, a craft „Inventory” zależy od umiejętności, których nie śledzimy:
// liczą się jako dostępne.
export const FREE_STATIONS: ReadonlySet<string> = new Set(["Inventory", "Workbench", "Workshop"]);
