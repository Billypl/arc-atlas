// Które pliki modeli ma ta wersja strony. Spis powstaje przy budowaniu (assets-plugin.ts), więc o brakujące nikt nie pyta.

const known = new Set<string>(import.meta.env.MODEL_FILES);

export const hasModel = (file: string): boolean => known.has(file);

/** Plik jest w spisie, ale się nie wczytał: do końca wizyty strona działa bez niego. */
export function dropModel(file: string): void {
  known.delete(file);
}
