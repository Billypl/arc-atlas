// Zaznaczenie w nazwie fragmentu, który pasuje do wpisanego tekstu.
import { esc } from "./dom";

/** `query` małymi literami. */
export function markText(name: string, query: string): string {
  const start = query ? name.toLowerCase().indexOf(query) : -1;
  if (start < 0) return esc(name);
  const end = start + query.length;
  return `${esc(name.slice(0, start))}<mark>${esc(name.slice(start, end))}</mark>${esc(name.slice(end))}`;
}
