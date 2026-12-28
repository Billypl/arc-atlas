// Dopasowanie nazwy do wpisanego tekstu.
import { esc } from "./dom";

/** Ocena dopasowania nazwy do wyszukiwania (mniej = lepiej, -1 = nie pasuje). `query` małymi literami. */
export function score(name: string, query: string): number {
  const lower = name.toLowerCase();
  if (lower === query) return 0;
  if (lower.startsWith(query)) return 1;
  if (lower.split(/[\s-]+/).some(word => word.startsWith(query))) return 2;
  return lower.includes(query) ? 3 : -1;
}

/** Nazwa w HTML-u z zaznaczonym fragmentem, który pasuje. */
export function markText(name: string, query: string): string {
  const start = query ? name.toLowerCase().indexOf(query) : -1;
  if (start < 0) return esc(name);
  const end = start + query.length;
  return `${esc(name.slice(0, start))}<mark>${esc(name.slice(start, end))}</mark>${esc(name.slice(end))}`;
}
