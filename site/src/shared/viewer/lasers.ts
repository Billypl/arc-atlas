/*
 * Lasery miejsca: obudowy są częścią modelu, a promienie i ich tor widać tylko w pokoju z laserami.
 * Zespół albo krąży (promienie pierścienia mają wspólny walec toru), albo wsuwa się i wraca.
 */
import {
  BufferAttribute, BufferGeometry, DoubleSide, FrontSide, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, Vector3,
  type CylinderGeometry, type Object3D, type Plane,
} from "three";
import type { LaserMover, Lasers, Spin } from "../../game/model-types";
import { hitBox, slideAt } from "../../game/motion";
import { dotsAt, groupGeometries, rod } from "./geometry";
import type { Look } from "./look";
import { shift, vec, type Space } from "./space";
import type { Palette } from "./tones";

interface Unit {
  mover: LaserMover;
  group: Group;
  /** środek obrotu; przy wsuwaniu zero */
  pivot: Vector3;
}

export interface LasersView {
  beams: boolean;
  path: boolean;
}

/** Promień laserów w metrach. */
const BEAM = .13;

export class LaserRig {
  private readonly housing = new MeshLambertMaterial({ flatShading: true, side: DoubleSide });
  private readonly beam = new MeshBasicMaterial({ fog: false });
  /** promień, który trafia w osłonę */
  private readonly blockedBeam = new MeshBasicMaterial({ fog: false, transparent: true, opacity: .16, depthWrite: false });
  private readonly path = new MeshBasicMaterial({
    transparent: true, opacity: .13, side: DoubleSide, depthWrite: false, fog: false,
  });
  private readonly hits = dotsAt([], 9);
  private readonly units: Unit[];
  private readonly beams: Mesh[] = [];
  private readonly paths: Mesh[] = [];

  constructor(lasers: Lasers, buffer: ArrayBuffer, private readonly space: Space) {
    const housings = groupGeometries(buffer, lasers);
    this.units = lasers.movers.map((mover, i) => this.addUnit(mover, housings[i]));
    this.addBeams(lasers.beams);
    for (const path of this.paths) path.renderOrder = 4;
  }

  get objects(): Object3D[] {
    return [...this.units.map(({ group }) => group), ...this.paths, this.hits];
  }

  private addUnit(mover: LaserMover, geometry: BufferGeometry): Unit {
    const pivot = "spin" in mover ? this.space.point(mover.at) : new Vector3();
    const group = new Group();
    group.position.copy(pivot);
    const housing = new Mesh(geometry, this.housing);
    housing.position.copy(this.space.origin).sub(pivot);
    group.add(housing);
    return { mover, group, pivot };
  }

  private addBeams(beams: Lasers["beams"]): void {
    const spinning = new Set<number>();
    for (const [index, start, end] of beams) {
      const { mover, group, pivot } = this.units[index];
      const from = this.space.point(start);
      const to = this.space.point(end);
      const shape = { radius: BEAM * this.space.metre, sides: 8 };
      const beam = rod(from.clone().sub(pivot), to.clone().sub(pivot), shape, this.beam);
      this.beams.push(beam);
      group.add(beam);
      if ("slide" in mover) {
        this.paths.push(this.slidingPath(from, to, shift(mover.slide)));
      } else if (!spinning.has(index)) {
        // wszystkie promienie pierścienia krążą po jednym walcu
        spinning.add(index);
        this.paths.push(this.spinningPath(from, to, pivot, mover));
      }
    }
  }

  /** Walec wokół osi obrotu. */
  private spinningPath(from: Vector3, to: Vector3, pivot: Vector3, { axis }: Spin): Mesh {
    const direction = vec(axis);
    const onAxis = (point: Vector3): Vector3 =>
      pivot.clone().addScaledVector(direction, point.clone().sub(pivot).dot(direction));
    const radius = from.distanceTo(onAxis(from));
    return rod(onAxis(from), onAxis(to), { radius, sides: 72, open: true }, this.path);
  }

  /** Czworokąt, po którym promień się przesuwa. */
  private slidingPath(from: Vector3, to: Vector3, slide: Vector3): Mesh {
    const farFrom = from.clone().add(slide);
    const farTo = to.clone().add(slide);
    const corners = [from, to, farTo, from, farTo, farFrom].flatMap(point => point.toArray());
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(corners), 3));
    return new Mesh(geometry, this.path);
  }

  /** null: jesteśmy poza pokojem z laserami. */
  show(view: LasersView | null): void {
    for (const beam of this.beams) beam.visible = !!view?.beams;
    for (const path of this.paths) path.visible = !!view?.path;
    this.hits.visible = !!view?.beams;
  }

  pose(time: number): void {
    for (const { mover, group } of this.units) {
      if ("spin" in mover) group.quaternion.setFromAxisAngle(vec(mover.axis), -time / mover.spin * Math.PI * 2);
      else group.position.copy(shift(mover.slide)).multiplyScalar(slideAt(time, mover.keys));
    }
  }

  /** Promienie, które trafiają teraz w osłonę, bledną, a w miejscu trafienia jest kropka. Zwraca, ile ich jest. */
  block(cover: number[][]): number {
    const hits: Vector3[] = [];
    let blocked = 0;
    for (const beam of this.beams) {
      const half = (beam.geometry as CylinderGeometry).parameters.height / 2;
      const from = new Vector3(0, -half, 0).applyMatrix4(beam.matrixWorld);
      const to = new Vector3(0, half, 0).applyMatrix4(beam.matrixWorld);
      const start = this.space.units(from);
      const end = this.space.units(to);
      const cuts = cover.map(box => hitBox(start, end, box)).filter(cut => cut !== null);
      beam.material = cuts.length ? this.blockedBeam : this.beam;
      if (cuts.length) blocked++;
      hits.push(...cuts.map(cut => from.clone().lerp(to, cut)));
    }
    this.hits.geometry.dispose();
    this.hits.geometry = new BufferGeometry().setFromPoints(hits);
    return blocked;
  }

  /** Obudowy ucina się razem z pokojem, promienie zostają całe. */
  clip(planes: Plane[]): void {
    this.housing.clippingPlanes = planes;
  }

  paint({ tone, ink }: Palette, { shown, inRoom, within }: Look): void {
    const { housing } = this;
    const ghost = !!shown;
    housing.color.copy(tone.body);
    housing.side = inRoom ? FrontSide : DoubleSide;
    housing.transparent = ghost;
    housing.opacity = ghost ? .12 : 1;
    housing.depthWrite = !ghost;
    housing.needsUpdate = true;
    for (const material of [this.beam, this.blockedBeam, this.path]) material.color.copy(tone.crit);
    this.hits.material.color.copy(ink);
    // od środka tor otacza kamerę z każdej strony
    this.path.opacity = within ? .05 : .13;
  }

  dispose(): void {
    const drawn = [...this.units.flatMap(({ group }) => group.children as Mesh[]), ...this.paths, this.hits];
    for (const { geometry } of drawn) geometry.dispose();
    for (const material of [this.housing, this.beam, this.blockedBeam, this.path, this.hits.material]) material.dispose();
  }
}
