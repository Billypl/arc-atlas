/*
 * Pokój wycina z modelu pudełko: ściany rysują się tylko od wewnętrznej strony, więc z zewnątrz widać środek jak
 * w domku dla lalek.
 */
import { Box3, Plane, Vector3 } from "three";
import type { Room } from "../../game/place-types";
import type { Space } from "./space";

export interface RoomView {
  /** to, co widać: może być ucięte od góry */
  box: Box3;
  full: Box3;
  /** gdzie staje kamera i na co patrzy w widoku od środka */
  eye: Vector3;
  look: Vector3;
}

export function roomView({ box, eye, look }: Room, space: Space): RoomView {
  const full = new Box3(space.point(box), space.point(box, 3));
  return { box: full.clone(), full, eye: space.point(eye), look: space.point(look) };
}

/** Ucina pokój od góry: 1 to cały, 0 sama podłoga. */
export function cutRoom({ box, full }: RoomView, height: number): void {
  box.max.y = full.min.y + (full.max.y - full.min.y) * height;
}

/** Sześć płaszczyzn wokół pokoju, z zapasem na grubość ścian. */
export function roomPlanes({ box }: RoomView, { metre }: Space): Plane[] {
  const { min, max } = box.clone().expandByScalar(.3 * metre);
  return [
    new Plane(new Vector3(1, 0, 0), -min.x),
    new Plane(new Vector3(-1, 0, 0), max.x),
    new Plane(new Vector3(0, 1, 0), -min.y),
    new Plane(new Vector3(0, -1, 0), max.y),
    new Plane(new Vector3(0, 0, 1), -min.z),
    new Plane(new Vector3(0, 0, -1), max.z),
  ];
}
