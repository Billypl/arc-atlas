// Co jest pod kursorem i gdzie stanąć po kliknięciu.
import { Raycaster, Vector2, type Camera, type Intersection, type Object3D, type Vector3 } from "three";
import type { Look } from "./look";
import type { Piece } from "./parts";
import type { RoomView } from "./room";

/** m: wysokość oczu i odstęp od klikniętej ściany */
const EYE = 1.7;
const STEP_BACK = 2.5;

export function rayAt(event: MouseEvent, canvas: HTMLCanvasElement, camera: Camera): Raycaster {
  const { left, top, width, height } = canvas.getBoundingClientRect();
  const point = new Vector2((event.clientX - left) / width * 2 - 1, 1 - (event.clientY - top) / height * 2);
  const ray = new Raycaster();
  ray.setFromCamera(point, camera);
  return ray;
}

/** Trafienie w model; z zewnątrz liczy się tylko to, co jest w nieuciętej części pokoju. */
export function hitUnder(ray: Raycaster, pieces: Piece[], look: Look, room: RoomView | null): Intersection | null {
  const isVisible = ({ point }: Intersection): boolean => !room || look.within || room.box.containsPoint(point);
  const firstOf = (objects: Object3D[]): Intersection | undefined => ray.intersectObjects(objects, false).find(isVisible);
  const { shown } = look;
  const seen = pieces.filter(({ mesh }) => mesh.visible);
  if (!shown) return firstOf(seen.map(({ mesh }) => mesh)) ?? null;
  // przy prześwietleniu pierwszeństwo mają części pokazane w pełni
  const solid = seen.filter(({ part }) => shown.has(part));
  return firstOf(solid.map(({ mesh }) => mesh)) ?? firstOf(seen.map(({ mesh }) => mesh)) ?? null;
}

/** Miejsce dla oczu przy trafionym punkcie: nad podłogą albo przed ścianą. */
export function standAt({ point, face, distance }: Intersection, eyes: Vector3, metre: number): Vector3 {
  const normal = face!.normal.clone();
  if (normal.dot(eyes.clone().sub(point)) < 0) normal.negate();
  const place = point.clone();
  const isFloor = normal.y > .6;
  if (isFloor) place.y += EYE * metre;
  else place.addScaledVector(normal, Math.min(STEP_BACK * metre, distance / 2));
  return place;
}
