// Oś czasu pod modelem, w sekundach. Bez three.js, żeby strona nie ładowała go wcześniej.

/** W sali laserów trzy pełne cykle promieni wewnętrznych. */
export const SPAN = 24;
/** Gdzie indziej minuta. */
export const SPAN_ALL = 60;

/** Wybrana chwila na osi → czas. Czas biegnie dalej, oś pokazuje okno, w którym jest, więc ruch nie przeskakuje do innego. */
export function seek(now: number, at: number, span = SPAN): number {
  const windowStart = Math.floor(now / span) * span;
  return windowStart + Math.min(at, span - .001);
}
