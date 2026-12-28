// Gdzie postawić kamerę, żeby coś zmieściło się w kadrze.
import { Vector3, type Box3, type PerspectiveCamera } from "three";
import type { Piece } from "./parts";

/** Na maszynę patrzymy z przodu i trochę z góry, na miejsce i pokój bardziej z góry. */
export const FRONT = new Vector3(1, .42, .85).normalize();
export const ABOVE = new Vector3(.75, 1.15, .65).normalize();

/** Połowa szerokości i wysokości kadru w odległości 1. */
function halfFrame({ fov, aspect }: PerspectiveCamera): { width: number; height: number } {
  const height = Math.tan(fov * Math.PI / 360);
  return { width: height * aspect, height };
}

/** Najmniejsza odległość od zera w kierunku `from`, z której widać wszystkie punkty. */
function distanceTo(count: number, pointAt: (i: number) => Vector3, from: Vector3, camera: PerspectiveCamera): number {
  const right = new Vector3(0, 1, 0).cross(from).normalize();
  const up = from.clone().cross(right);
  const { width, height } = halfFrame(camera);
  let distance = 0;
  for (let i = 0; i < count; i++) {
    const point = pointAt(i);
    const side = Math.max(Math.abs(point.dot(right)) / width, Math.abs(point.dot(up)) / height);
    distance = Math.max(distance, point.dot(from) + side);
  }
  return distance;
}

/** Odległość od środka pudełka, z której widać je całe z góry. */
export function distanceToBox(box: Box3, camera: PerspectiveCamera): number {
  const center = box.getCenter(new Vector3());
  const corner = (i: number): Vector3 => {
    const x = i & 1 ? box.max.x : box.min.x;
    const y = i & 2 ? box.max.y : box.min.y;
    const z = i & 4 ? box.max.z : box.min.z;
    return new Vector3(x, y, z).sub(center);
  };
  return distanceTo(8, corner, ABOVE, camera) * 1.05;
}

/** Odległość, z której cały model wypełnia kadr z marginesem (liczona z wierzchołków, nie z pudełka). */
export function distanceToModel(piece: Piece | undefined, radius: number, camera: PerspectiveCamera): number {
  const position = piece?.mesh.geometry.getAttribute("position");
  const vertex = new Vector3();
  const vertexAt = (i: number): Vector3 => vertex.fromBufferAttribute(position!, i).add(piece!.mesh.position);
  const distance = distanceTo(position?.count ?? 0, vertexAt, FRONT, camera);
  return (distance || radius * 3) * 1.1;
}

/** Położenie kamery prosto nad pokojem, względem jego środka: dłuższy bok sali wzdłuż dłuższego boku obrazu. */
export function planPosition(box: Box3, camera: PerspectiveCamera): Vector3 {
  const { x, y, z } = box.getSize(new Vector3());
  const { width, height } = halfFrame(camera);
  const distance = (across: number, down: number): number =>
    Math.max(across / 2 / width, down / 2 / height) * 1.08 + y / 2;
  const isWide = distance(x, z) <= distance(z, x);
  // ułamek w bok wybiera, który bok jest na dole obrazu
  const direction = isWide ? new Vector3(0, 1, .001) : new Vector3(.001, 1, 0);
  return direction.normalize().multiplyScalar(Math.min(distance(x, z), distance(z, x)));
}
