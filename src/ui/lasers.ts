/** Czas w sali laserów: wspólny dla modelu (arc3d.ts) i osi czasu (places.ts). Bez three.js, żeby strona nie ładowała go wcześniej. */

/** Oś czasu w sekundach: trzy pełne cykle promieni wewnętrznych. Czas biegnie dalej, oś pokazuje okno, w którym jest. */
export const SPAN = 24;
/** Jak daleko wsunięte są promienie wewnętrzne (0–1) w chwili t. Krzywa z gry: sześcienna, z zerową prędkością na końcach. */
export function slideAt(t: number, keys: number[]): number {
  const [, out, back] = keys, u = t % back, smooth = (k: number): number => k * k * (3 - 2 * k);
  return u < out ? smooth(u / out) : 1 - smooth((u - out) / (back - out));
}
/** Wybrana chwila na osi → czas, bez przeskoku pierścienia do innego okna. */
export const seek = (now: number, at: number): number => Math.floor(now / SPAN) * SPAN + Math.min(at, SPAN - .001);
