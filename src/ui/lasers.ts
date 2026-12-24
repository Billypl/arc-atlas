/** Czas ruchomych maszyn i laserów: wspólny dla modelu (arc3d.ts) i osi czasu (places.ts). Bez three.js, żeby strona nie ładowała go wcześniej. */

/** Oś czasu w sekundach: w sali laserów trzy pełne cykle promieni wewnętrznych, gdzie indziej minuta. Czas biegnie dalej, oś pokazuje okno, w którym jest. */
export const SPAN = 24, SPAN_ALL = 60;
/** Krzywa z gry: między kluczami [czas, wartość] sześcienna, z zerową prędkością na końcach; po ostatnim kluczu od nowa. */
export function curveAt(t: number, keys: [number, number][]): number {
  const u = t % keys[keys.length - 1][0], i = Math.max(1, keys.findIndex(k => k[0] > u)), [a, va] = keys[i - 1], [b, vb] = keys[i], k = (u - a) / (b - a);
  return va + (vb - va) * k * k * (3 - 2 * k);
}
/** Jak daleko wsunięte są promienie wewnętrzne (0–1) w chwili t; keys: start, koniec wsuwania, koniec powrotu. */
export const slideAt = (t: number, [a, out, back]: number[]): number => curveAt(t, [[a, 0], [out, 1], [back, 0]]);
/** Wybrana chwila na osi → czas, bez przeskoku ruchu do innego okna. */
export const seek = (now: number, at: number, span = SPAN): number => Math.floor(now / span) * span + Math.min(at, span - .001);
