// Układ współrzędnych modelu: w plikach pełny zakres u16, na scenie najdłuższy bok to 1, a środek modelu leży w zerze.
import { Vector3 } from "three";

/** Pełny zakres współrzędnych w plikach. */
const UNITS = 65535;

export const vec = (v: number[], start = 0): Vector3 => new Vector3(v[start], v[start + 1], v[start + 2]);
/** Przesunięcie (bez początku układu) z jednostek pliku. */
export const shift = (v: number[]): Vector3 => vec(v).divideScalar(UNITS);

export class Space {
  /** Tu na scenie leży zero układu z pliku. */
  readonly origin: Vector3;
  /** Metr w jednostkach sceny. */
  readonly metre: number;
  /** Połowa przekątnej modelu. */
  readonly radius: number;

  /** cm: ile cm to pełny zakres u16; size: wymiary modelu w cm. */
  constructor(cm = 100, size: number[] = [100, 100, 100]) {
    const [width, height, depth] = size.map(side => side / cm);
    this.origin = new Vector3(-width / 2, -height / 2, -depth / 2);
    this.metre = 100 / cm;
    this.radius = Math.hypot(width, height, depth) / 2;
  }

  /** Punkt z pliku na scenie. */
  point(v: number[], start = 0): Vector3 {
    return vec(v, start).divideScalar(UNITS).add(this.origin);
  }

  /** Punkt sceny w jednostkach pliku. */
  units(point: Vector3): number[] {
    return point.clone().sub(this.origin).multiplyScalar(UNITS).toArray();
  }
}
