// Co robią gesty na podglądzie: wskazywanie i wybieranie części, wchodzenie do pokoju i chodzenie po nim.
import { Vector3, type Intersection } from "three";
import { cam } from "../settings/camera";
import type { Stand } from "./camera-rig";
import type { InputTarget } from "./input";
import type { ModelScene } from "./model-scene";
import type { Navigation } from "./navigation";
import { standAt } from "./picking";

export interface ViewerEvents {
  hover(part: number | null): void;
  pick(part: number | null): void;
  /** Kamera sama weszła do pokoju (dwuklik) albo z niego wyszła (Esc) i stoi teraz tutaj. */
  moved?(stand: Stand): void;
}

export class Gestures implements InputTarget {
  events: ViewerEvents = { hover() {}, pick() {} };

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly content: ModelScene,
    private readonly navigation: Navigation,
  ) {}

  get isInside(): boolean {
    return this.navigation.isInside;
  }

  private hitAt(event: MouseEvent): Intersection | null {
    return this.content.hitAt(event, this.canvas, this.navigation.rig.camera);
  }

  private partAt(event: MouseEvent): number | null {
    const hit = this.hitAt(event);
    return hit && this.content.partOf(hit);
  }

  private standAt(hit: Intersection): Vector3 {
    return standAt(hit, this.navigation.rig.camera.position, this.content.space.metre);
  }

  hoverAt(event: PointerEvent | null): void {
    this.events.hover(event && this.partAt(event));
  }

  /** Z zewnątrz wybiera część, od środka przenosi w to miejsce. */
  clickAt(event: PointerEvent): void {
    if (!this.isInside) {
      this.events.pick(this.partAt(event));
      return;
    }
    const hit = this.hitAt(event);
    if (hit) this.navigation.rig.glide(this.standAt(hit));
  }

  /** W pokoju wchodzi do środka, w wielkim miejscu podjeżdża do wskazanego punktu. */
  doubleClickAt(event: MouseEvent): void {
    if (!this.content.look.big || this.isInside) return;
    const hit = this.hitAt(event);
    if (!hit) return;
    if (!this.content.room) {
      this.navigation.approach(hit.point);
      return;
    }
    this.navigation.enter(this.standAt(hit));
    this.events.moved?.(this.navigation.standing);
  }

  leave(): void {
    this.navigation.leave();
    this.events.moved?.(this.navigation.standing);
  }

  lookAround(dx: number, dy: number): void {
    this.navigation.rig.lookAround(dx, dy);
  }

  wheelStep(amount: number): void {
    this.navigation.rig.step(new Vector3(0, 0, amount * .8 * cam.zoom));
  }

  orbit(turn: number, zoom: number): void {
    this.navigation.rig.orbit(turn * Math.PI / 12, zoom);
  }

  walkKey(code: string): boolean {
    return this.navigation.walkKeys.press(code);
  }

  releaseKey(code: string): void {
    this.navigation.walkKeys.release(code);
  }

  releaseKeys(): void {
    this.navigation.walkKeys.clear();
  }
}
