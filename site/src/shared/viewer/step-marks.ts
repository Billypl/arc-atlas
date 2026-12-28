// Krok przy przyciskach: kropki w miejscach, gdzie się stoi, i linie do tego, co się odblokowuje.
import { Box3, Group, MeshBasicMaterial, type BufferGeometry, type Mesh, type Vector3 } from "three";
import type { Step } from "../../game/place-types";
import { dotsAt, rod, type DotCloud } from "./geometry";
import type { Space } from "./space";
import type { Palette, Tone } from "./tones";

interface Mark {
  tone: Tone;
  drawn: Mesh<BufferGeometry, MeshBasicMaterial> | DotCloud;
}

const nearest = (point: Vector3, others: Vector3[]): Vector3 =>
  others.reduce((best, other) => point.distanceTo(other) < point.distanceTo(best) ? other : best);

/** Każdy punkt z dłuższej listy z najbliższym z drugiej. */
function pairs(at: Vector3[], to: Vector3[]): [from: Vector3, to: Vector3][] {
  if (at.length >= to.length) return at.map(point => [point, nearest(point, to)]);
  return to.map(point => [nearest(point, at), point]);
}

export class StepMarks {
  readonly group = new Group();
  private marks: Mark[] = [];

  get isShown(): boolean {
    return this.marks.length > 0;
  }

  clear(): void {
    for (const { drawn } of this.marks) {
      drawn.geometry.dispose();
      drawn.material.dispose();
    }
    this.marks = [];
    this.group.clear();
  }

  private add(mark: Mark, renderOrder: number): void {
    mark.drawn.renderOrder = renderOrder;
    this.marks.push(mark);
    this.group.add(mark.drawn);
  }

  /** Zwraca pudełko, które kamera ma objąć. */
  show(step: Step, space: Space): Box3 {
    const at = step.at.map(point => space.point(point));
    const to = step.to.map(point => space.point(point));
    const line = { radius: .12 * space.metre, sides: 6 };
    for (const [start, end] of pairs(at, to)) {
      const material = new MeshBasicMaterial({ transparent: true, opacity: .55, depthTest: false, fog: false });
      this.add({ tone: "use", drawn: rod(start, end, line, material) }, 3);
    }
    this.add({ tone: "use", drawn: dotsAt(to, 13) }, 5);
    this.add({ tone: "weak", drawn: dotsAt(at, 16) }, 5);
    return new Box3().setFromPoints([...at, ...to]).expandByScalar(6 * space.metre);
  }

  paint({ tone }: Palette): void {
    for (const mark of this.marks) mark.drawn.material.color.copy(tone[mark.tone]);
  }
}
