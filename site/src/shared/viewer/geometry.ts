// Bryły z plików modeli i proste kształty: pręt, kropki.
import {
  Box3, BufferAttribute, BufferGeometry, CylinderGeometry, Mesh, Points, PointsMaterial, Vector3, type Material,
} from "three";
import type { ModelChunk } from "../../game/model-types";
import { hasModel } from "./files";

const UP = new Vector3(0, 1, 0);
/** Powyżej tylu wierzchołków indeksy nie mieszczą się w u16. */
const MAX_U16 = 65535;

/**
 * Plik kawałka modelu (enemies.py i place_models.py): u16 x,y,z na wierzchołek, potem indeksy u16, a przy ponad
 * 65535 wierzchołkach u32; trójkąty pogrupowane po częściach.
 */
export async function fetchChunk(file: string, chunk: ModelChunk): Promise<ArrayBuffer> {
  const url = `models/${file}.bin`;
  if (!hasModel(file)) throw new Error(`${url}: not in this build`);
  const response = await fetch(url);
  const buffer = response.ok ? await response.arrayBuffer() : null;
  const expected = chunk.v * 6 + chunk.i * (chunk.v > MAX_U16 ? 4 : 2);
  // brakujący plik bywa odpowiedzią 200 z index.html: rozstrzyga długość
  if (!buffer || buffer.byteLength !== expected) throw new Error(`${url}: ${response.status}`);
  return buffer;
}

/** Bryły grup jednego kawałka: wspólne wierzchołki, każda grupa ma swój wycinek indeksów. */
export function groupGeometries(buffer: ArrayBuffer, { v, groups }: ModelChunk): BufferGeometry[] {
  const position = new BufferAttribute(new Uint16Array(buffer, 0, v * 3), 3, true);
  const indices = new (v > MAX_U16 ? Uint32Array : Uint16Array)(buffer, v * 6);
  return groups.map(([, start, count]) => {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", position);
    geometry.setIndex(new BufferAttribute(indices.subarray(start, start + count), 1));
    return geometry;
  });
}

/** Obejmuje tylko wierzchołki użyte przez bryłę, bo wspólna tablica ma ich więcej. */
export function boundsOf(geometry: BufferGeometry): Box3 {
  const bounds = new Box3();
  const vertex = new Vector3();
  const position = geometry.getAttribute("position");
  const index = geometry.index!;
  for (let i = 0; i < index.count; i++) bounds.expandByPoint(vertex.fromBufferAttribute(position, index.getX(i)));
  return bounds;
}

interface RodShape {
  radius: number;
  sides: number;
  /** rura bez denek */
  open?: boolean;
}

/** Pręt od punktu do punktu. */
export function rod<M extends Material>(from: Vector3, to: Vector3, shape: RodShape, material: M): Mesh<BufferGeometry, M> {
  const along = to.clone().sub(from);
  const { radius, sides, open = false } = shape;
  const cylinder = new CylinderGeometry(radius, radius, along.length(), sides, 1, open);
  const mesh = new Mesh<BufferGeometry, M>(cylinder, material);
  mesh.position.copy(from).add(to).multiplyScalar(.5);
  mesh.quaternion.setFromUnitVectors(UP, along.normalize());
  return mesh;
}

/** Okrągłe kropki o stałym rozmiarze na ekranie, widoczne przez ściany. */
export function dotMaterial(size: number): PointsMaterial {
  const material = new PointsMaterial({ size, sizeAttenuation: false, depthTest: false, transparent: true, fog: false });
  const clipping = "#include <clipping_planes_fragment>";
  material.onBeforeCompile = shader => {
    const round = `${clipping}\nif (length(gl_PointCoord - .5) > .5) discard;`;
    shader.fragmentShader = shader.fragmentShader.replace(clipping, round);
  };
  return material;
}

export type DotCloud = Points<BufferGeometry, PointsMaterial>;

export const dotsAt = (at: Vector3[], size: number): DotCloud =>
  new Points(new BufferGeometry().setFromPoints(at), dotMaterial(size));
