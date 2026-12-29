// Gdzie stoi kamera: przy całym modelu, nad pokojem, prosto nad nim albo w środku.
import { Vector3, type Box3 } from "three";
import type { Room } from "../../game/place-types";
import { CameraRig, type Stand } from "./camera-rig";
import { ABOVE, distanceToBox, distanceToModel, FRONT } from "./framing";
import type { ModelScene } from "./model-scene";
import { WalkKeys } from "./walk-keys";

export class Navigation {
  readonly rig: CameraRig;
  readonly walkKeys: WalkKeys;
  /** Widok prosto z góry. */
  isPlan = false;

  constructor(canvas: HTMLCanvasElement, private readonly content: ModelScene, onChange: () => void) {
    this.rig = new CameraRig(canvas, onChange);
    this.walkKeys = new WalkKeys(() => this.isInside && canvas.isConnected, metres => this.rig.step(metres));
    this.rig.stand("outside");
  }

  get isInside(): boolean {
    return this.content.look.within;
  }

  /** Skąd teraz patrzy kamera. */
  get standing(): Stand {
    if (this.isInside) return "inside";
    return this.isPlan ? "plan" : "outside";
  }

  /** Przed nowym modelem. */
  clear(): void {
    this.isPlan = false;
    this.rig.stop();
    this.stand("outside");
  }

  /** „outside” wraca do widoku sprzed wejścia do środka, także do planu. */
  private stand(where: "outside" | "inside"): void {
    this.content.look.within = where === "inside";
    this.walkKeys.clear();
    this.rig.stand(this.standing);
    this.content.clip();
  }

  /** Pokazuje sam pokój (null: cały model): z góry, prosto z góry (plan) albo od środka. Kamerę ustawia reset(). */
  setRoom(room: Room | null, within: boolean, plan: boolean): void {
    this.isPlan = plan && !!room && !within;
    this.content.setRoom(room);
    this.stand(within && room ? "inside" : "outside");
  }

  /** Kamera wraca na początek. */
  reset(): void {
    const { room } = this.content;
    this.rig.stop();
    this.rig.lockTilt(this.isPlan);
    if (room && this.isInside) this.rig.aim(room.eye, room.look);
    else if (room && this.isPlan) this.rig.framePlan(room.full);
    else if (room) this.rig.frameBox(room.full);
    else this.frameModel();
  }

  private frameModel(): void {
    const { firstPiece, space } = this.content;
    const distance = distanceToModel(firstPiece, space.radius, this.rig.camera);
    this.rig.lookFrom(FRONT.clone().multiplyScalar(distance), new Vector3());
  }

  /** Dojazd do pudełka, widzianego z góry. */
  glideTo(box: Box3): void {
    const middle = box.getCenter(new Vector3());
    const distance = distanceToBox(box, this.rig.camera);
    this.rig.glide(middle.clone().addScaledVector(ABOVE, distance), middle);
  }

  /** Dojazd w stronę wskazanego punktu, nie bliżej niż 12 m. */
  approach(point: Vector3): void {
    const offset = this.rig.camera.position.clone().sub(this.rig.target);
    offset.setLength(Math.max(offset.length() * .4, 12 * this.content.space.metre));
    this.rig.glide(point.clone().add(offset), point);
  }

  /** Wejście do pokoju w wybranym miejscu: patrzymy dalej na środek obrotu, ale z wysokości oczu. */
  enter(eye: Vector3): void {
    const { metre } = this.content.space;
    this.content.cut(1);
    const look = this.rig.target.clone().setY(eye.y);
    if (look.distanceTo(eye) < metre) look.x += metre;
    this.stand("inside");
    this.rig.aim(eye, look);
  }

  leave(): void {
    this.stand("outside");
    this.reset();
  }
}
