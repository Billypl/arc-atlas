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
/** Osłona [środek, trzy połówki boków] na drodze odcinka a–b: ułamek drogi do środka przeciętego kawałka albo null. */
export function hitBox(a: number[], b: number[], box: number[]): number | null {
  let from = 0, to = 1;
  for (let i = 3; i < 12; i += 3) {
    const ax = box.slice(i, i + 3), len2 = ax[0] ** 2 + ax[1] ** 2 + ax[2] ** 2, on = (p: number[]): number => ax.reduce((s, x, k) => s + x * (p[k] - box[k]), 0) / len2;
    const p = on(a), d = on(b) - p;
    if (Math.abs(d) < 1e-9) { if (Math.abs(p) > 1) return null; continue; }
    const u = (-1 - p) / d, v = (1 - p) / d;
    from = Math.max(from, Math.min(u, v)); to = Math.min(to, Math.max(u, v));
    if (from > to) return null;
  }
  return (from + to) / 2;
}
