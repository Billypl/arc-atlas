/*
 * Części modelu: bryły, kropki (małe części w wielkim miejscu) i tory ruchomych maszyn.
 * Warstwy to wymienne kawałki miejsca (trasy cesarza): osobne pliki w skali modelu głównego, pobierane przy
 * pierwszym pokazaniu i potem tylko chowane.
 */
import {
  Box3, BufferAttribute, BufferGeometry, DoubleSide, FrontSide, Mesh, MeshBasicMaterial, MeshLambertMaterial, Points,
  Vector3, type Group, type Object3D, type Plane,
} from "three";
import type { ModelChunk, Mover } from "../../game/model-types";
import { curveAt } from "../../game/motion";
import { boundsOf, dotMaterial, groupGeometries, rod, type DotCloud } from "./geometry";
import { ghostOpacity, hasDots, isGhost, type Look } from "./look";
import { shift, Space, vec } from "./space";
import type { Palette } from "./tones";

/** Położenia kropek każdej części (jednostki pliku); undefined: część nie ma kropek. */
export type PartDots = (number[][] | undefined)[];

interface OfPart {
  part: number;
  /** "" to model główny */
  layer: string;
}

export interface Piece extends OfPart {
  mesh: Mesh<BufferGeometry, MeshLambertMaterial>;
  mover?: Mover;
  /** obrys ruchomej bryły na początku drogi, liczony raz */
  bounds?: Box3;
}

const volume = (box: Box3): number => {
  const { x, y, z } = box.getSize(new Vector3());
  return x * y * z;
};

export class Parts {
  pieces: Piece[] = [];
  /** Ruchome zespoły modelu (place-models.json). */
  movers: Mover[] = [];
  private dots: (OfPart & { cloud: DotCloud })[] = [];
  private tracks: (OfPart & { line: Mesh<BufferGeometry, MeshBasicMaterial> })[] = [];
  private space = new Space();
  private layersOn: ReadonlySet<string> = new Set();

  constructor(private readonly model: Group) {}

  /** Nowy model: usuwa stary. */
  start(space: Space, movers: Mover[]): void {
    this.clear();
    this.space = space;
    this.movers = movers;
  }

  /** Wszystko, co narysowane: bryły, kropki i tory. */
  private drawn(): (Piece["mesh"] | DotCloud | Mesh<BufferGeometry, MeshBasicMaterial>)[] {
    return [
      ...this.pieces.map(({ mesh }) => mesh),
      ...this.dots.map(({ cloud }) => cloud),
      ...this.tracks.map(({ line }) => line),
    ];
  }

  clear(): void {
    for (const { geometry, material } of this.drawn()) {
      geometry.dispose();
      material.dispose();
    }
    this.pieces = [];
    this.dots = [];
    this.tracks = [];
    this.layersOn = new Set();
  }

  add(buffer: ArrayBuffer, chunk: ModelChunk, layer: string, dots: PartDots): void {
    const geometries = groupGeometries(buffer, chunk);
    chunk.groups.forEach(([part, , , mover], i) => {
      const mesh = new Mesh(geometries[i], new MeshLambertMaterial({ flatShading: true, side: DoubleSide }));
      mesh.position.copy(this.space.origin);
      const piece: Piece = { part, layer, mesh, mover: mover === undefined ? undefined : this.movers[mover] };
      this.pieces.push(piece);
      this.model.add(mesh);
      if (piece.mover && "slide" in piece.mover) this.addTrack(piece, piece.mover.slide);
    });
    dots.forEach((at, part) => {
      if (at) this.addDots(at, { part, layer });
    });
  }

  private addDots(at: number[][], ofPart: OfPart): void {
    const geometry = new BufferGeometry();
    const position = new Float32Array(at.flat().map(value => value / 65535));
    geometry.setAttribute("position", new BufferAttribute(position, 3));
    const cloud = new Points(geometry, dotMaterial(10));
    cloud.position.copy(this.space.origin);
    cloud.renderOrder = 3;
    this.dots.push({ ...ofPart, cloud });
    this.model.add(cloud);
  }

  /** Tor maszyny: pręt od środka bryły do końca drogi. */
  private addTrack({ part, layer, mesh }: Piece, slide: number[]): void {
    const from = boundsOf(mesh.geometry).getCenter(new Vector3()).add(this.space.origin);
    const material = new MeshBasicMaterial({ transparent: true, opacity: .7, depthTest: false, fog: false });
    const line = rod(from, from.clone().add(shift(slide)), { radius: .2 * this.space.metre, sides: 8 }, material);
    line.renderOrder = 3;
    this.tracks.push({ part, layer, line });
    this.model.add(line);
  }

  showLayers(on: ReadonlySet<string>): void {
    this.layersOn = on;
  }

  private isLive({ layer }: OfPart): boolean {
    return !layer || this.layersOn.has(layer);
  }

  partOf(object: Object3D): number | undefined {
    return this.pieces.find(({ mesh }) => mesh === object)?.part;
  }

  /** Ustawia ruchome maszyny w wybranej chwili. */
  pose(time: number): void {
    const { origin } = this.space;
    for (const { mesh, mover } of this.pieces) {
      if (!mover) continue;
      if ("slide" in mover) {
        mesh.position.copy(origin).addScaledVector(shift(mover.slide), curveAt(time, mover.keys));
        continue;
      }
      // zamiana osi odwraca kierunek obrotu
      mesh.quaternion.setFromAxisAngle(vec(mover.axis), -time / mover.spin * Math.PI * 2);
      const pivot = shift(mover.at);
      mesh.position.copy(origin).add(pivot).sub(pivot.applyQuaternion(mesh.quaternion));
    }
  }

  /** Części, które są w pudełku. */
  inside(box: Box3): Set<number> {
    const found = new Set<number>();
    for (const piece of this.pieces) {
      if (!piece.part || found.has(piece.part) || !this.isLive(piece)) continue;
      const isInside = piece.mover ? this.passesThrough(piece, piece.mover, box) : this.hasVertexIn(piece, box);
      if (isInside) found.add(piece.part);
    }
    return found;
  }

  private hasVertexIn({ mesh }: Piece, box: Box3): boolean {
    const position = mesh.geometry.getAttribute("position");
    const index = mesh.geometry.index!;
    const vertex = new Vector3();
    for (let i = 0; i < index.count; i++) {
      if (box.containsPoint(vertex.fromBufferAttribute(position, index.getX(i)).add(mesh.position))) return true;
    }
    return false;
  }

  /** Ruchoma maszyna: co najmniej 1/5 jej obrysu na początku albo końcu drogi, bo bryły wystają przez ściany. */
  private passesThrough(piece: Piece, mover: Mover, box: Box3): boolean {
    piece.bounds ??= boundsOf(piece.mesh.geometry);
    const bounds = piece.bounds.clone().translate(this.space.origin);
    // pusta część wspólna ma rozmiar 0
    const isInside = (): boolean => volume(bounds.clone().intersect(box)) >= volume(bounds) / 5;
    if (isInside()) return true;
    if (!("slide" in mover)) return false;
    bounds.translate(shift(mover.slide));
    return isInside();
  }

  clip(planes: Plane[]): void {
    for (const { material } of this.drawn()) material.clippingPlanes = planes;
  }

  paint(palette: Palette, look: Look): void {
    for (const piece of this.pieces) this.paintPiece(piece, palette, look);
    for (const dots of this.dots) {
      const { material } = dots.cloud;
      dots.cloud.visible = this.isLive(dots) && hasDots(look, dots.part);
      material.color.copy(palette.tone[look.tones[dots.part]]);
      if (dots.part === look.hot) material.color.lerp(palette.ink, .45);
    }
    for (const { part, line } of this.tracks) line.material.color.copy(palette.tone[look.tones[part]]);
  }

  private paintPiece(piece: Piece, palette: Palette, look: Look): void {
    const { part, mesh } = piece;
    const { material } = mesh;
    const ghost = isGhost(look, part);
    // przy prześwietleniu pełne części rysują się po duchach (stąd też „transparent”), żeby kadłub ich nie rozmywał
    const transparent = !!look.shown;
    const side = look.inRoom ? FrontSide : DoubleSide;
    mesh.visible = this.isLive(piece) && !(look.inRoom && !part); // pokój bez kadłuba
    if (material.side !== side || material.transparent !== transparent) material.needsUpdate = true;
    material.side = side;
    material.transparent = transparent;
    material.color.copy(palette.tone[look.inRoom && look.walls.has(part) ? "body" : look.tones[part]]);
    if (part === look.hot) material.color.lerp(palette.ink, .45);
    material.opacity = ghost ? ghostOpacity(look) : 1;
    material.depthWrite = !ghost;
    mesh.renderOrder = ghost ? 1 : 2;
  }

  showTracks(on: boolean, shown: ReadonlySet<number> | null): void {
    for (const track of this.tracks) {
      track.line.visible = on && this.isLive(track) && (!shown || shown.has(track.part));
    }
  }
}
