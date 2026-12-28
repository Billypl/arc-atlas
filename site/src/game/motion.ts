// Ruch maszyn i laserów według krzywych z gry oraz to, co zasłania promień.

/** Klucz krzywej: [czas w sekundach, wartość]. */
export type CurveKey = [time: number, value: number];

/** Krzywa z gry: między kluczami sześcienna, z zerową prędkością na końcach; po ostatnim kluczu od nowa. */
export function curveAt(time: number, keys: CurveKey[]): number {
  const [length] = keys[keys.length - 1];
  const now = time % length;
  const next = Math.max(1, keys.findIndex(([keyTime]) => keyTime > now));
  const [startTime, start] = keys[next - 1];
  const [endTime, end] = keys[next];
  const progress = (now - startTime) / (endTime - startTime);
  return start + (end - start) * progress * progress * (3 - 2 * progress);
}

/** Jak daleko wsunięte są promienie wewnętrzne (0–1); keys: start, koniec wsuwania, koniec powrotu. */
export const slideAt = (time: number, [start, out, back]: number[]): number =>
  curveAt(time, [[start, 0], [out, 1], [back, 0]]);

/** Położenie punktu wzdłuż osi osłony: 0 to środek, ±1 jej ściany. */
function alongAxis(point: number[], center: number[], half: number[]): number {
  const lengthSquared = half[0] ** 2 + half[1] ** 2 + half[2] ** 2;
  return half.reduce((sum, side, axis) => sum + side * (point[axis] - center[axis]), 0) / lengthSquared;
}

/** Osłona [środek, trzy połówki boków] na drodze odcinka a–b: ułamek drogi do środka przeciętego kawałka albo null. */
export function hitBox(a: number[], b: number[], box: number[]): number | null {
  const center = box.slice(0, 3);
  let from = 0;
  let to = 1;
  for (const axis of [3, 6, 9]) {
    const half = box.slice(axis, axis + 3);
    const start = alongAxis(a, center, half);
    const change = alongAxis(b, center, half) - start;
    if (Math.abs(change) < 1e-9) {
      // równolegle do tych ścian: albo cały odcinek jest między nimi, albo żaden jego punkt
      if (Math.abs(start) > 1) return null;
      continue;
    }
    const walls = [(-1 - start) / change, (1 - start) / change];
    from = Math.max(from, Math.min(...walls));
    to = Math.min(to, Math.max(...walls));
    if (from > to) return null;
  }
  return (from + to) / 2;
}
