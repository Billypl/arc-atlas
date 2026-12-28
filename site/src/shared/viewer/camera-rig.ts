/*
 * Kamera modelu. Z zewnątrz krąży wokół środka obrotu (OrbitControls), od środka stoi w pokoju: przeciąganie
 * rozgląda się, a krok przesuwa ją w stronę, w którą patrzy.
 */
import { PerspectiveCamera, Vector3, type Box3 } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { cam } from "../settings/camera";
import { ABOVE, distanceToBox, planPosition } from "./framing";
import { Space } from "./space";

/** Kąt widzenia: z zewnątrz, od środka i prosto z góry (mały, żeby ściany się nie kładły). */
const FOV = { outside: 32, inside: 65, plan: 10 };
/** Dalej nie da się spojrzeć w górę ani w dół. */
const MAX_PITCH = 1.5;
const GLIDE_MS = 380;
const isCalm = (): boolean => matchMedia("(prefers-reduced-motion: reduce)").matches;

export type Stand = "outside" | "inside" | "plan";

export class CameraRig {
  readonly camera = new PerspectiveCamera(FOV.outside, 1, .01, 100);
  private readonly controls: OrbitControls;
  private space = new Space();
  private yaw = 0;
  private pitch = 0;
  /** Numer ostatniego ruchu: nowy przerywa przejazd, który jeszcze trwa. */
  private move = 0;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly onChange: () => void) {
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enablePan = false;
    this.controls.enableDamping = false;
    this.controls.addEventListener("change", onChange);
    this.applySpeed();
  }

  /** Po zmianie suwaków kamery (settings/camera.ts). */
  applySpeed(): void {
    this.controls.rotateSpeed = .5 * cam.turn;
    this.controls.zoomSpeed = cam.zoom;
  }

  /** Nowy model; do wielkiego miejsca można podejść blisko i przesuwać je na boki. */
  start(space: Space, big: boolean): void {
    this.space = space;
    this.controls.minDistance = big ? 3 * space.metre : space.radius * .8;
    this.controls.maxDistance = space.radius * 6;
    this.controls.enablePan = big;
    this.controls.zoomToCursor = big;
  }

  get target(): Vector3 {
    return this.controls.target;
  }

  get distance(): number {
    return this.camera.position.distanceTo(this.controls.target);
  }

  stand(where: Stand): void {
    this.controls.enabled = where !== "inside";
    this.camera.fov = FOV[where];
    this.camera.updateProjectionMatrix();
    // na telefonie pionowy ruch przewija stronę, poziomy obraca model
    this.canvas.style.touchAction = where === "inside" ? "none" : "pan-y";
  }

  /** Przerywa przejazd kamery. */
  stop(): void {
    this.move++;
  }

  /** Z góry obraca się tylko plan, bez przechylania. */
  lockTilt(locked: boolean): void {
    this.controls.maxPolarAngle = locked ? .001 : Math.PI;
  }

  /** Kamera w `offset` od punktu, na który patrzy. */
  lookFrom(offset: Vector3, target: Vector3): void {
    this.controls.target.copy(target);
    this.camera.position.copy(offset).add(target);
    this.controls.update();
    this.onChange();
  }

  frameBox(box: Box3): void {
    this.lookFrom(ABOVE.clone().multiplyScalar(distanceToBox(box, this.camera)), box.getCenter(new Vector3()));
  }

  framePlan(box: Box3): void {
    this.lookFrom(planPosition(box, this.camera), box.getCenter(new Vector3()));
  }

  /** Obrót o ułamek kąta i przybliżenie z klawiatury. */
  orbit(angle: number, zoom: number): void {
    const { target, minDistance, maxDistance } = this.controls;
    this.camera.position.sub(target)
      .applyAxisAngle(new Vector3(0, 1, 0), angle)
      .multiplyScalar(zoom)
      .clampLength(minDistance, maxDistance)
      .add(target);
    this.controls.update();
    this.onChange();
  }

  /** Od środka: staje w `eye` i patrzy na `look`. */
  aim(eye: Vector3, look: Vector3): void {
    const direction = look.clone().sub(eye).normalize();
    this.camera.position.copy(eye);
    this.yaw = Math.atan2(-direction.x, -direction.z);
    this.pitch = Math.asin(direction.y);
    this.turn(0, 0);
  }

  private turn(yaw: number, pitch: number): void {
    this.yaw += yaw;
    this.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, this.pitch + pitch));
    this.camera.rotation.set(this.pitch, this.yaw, 0, "YXZ");
    this.onChange();
  }

  /** Rozglądanie się przeciąganiem o tyle pikseli: obraz jedzie za palcem, trochę wolniej. */
  lookAround(dx: number, dy: number): void {
    const perPixel = this.camera.fov * Math.PI / 180 / this.canvas.clientHeight * .7 * cam.turn;
    this.turn(dx * perPixel, dy * perPixel);
  }

  /** Krok w metrach w układzie kamery; ściany nie zatrzymują. */
  step(metres: Vector3): void {
    this.stop();
    const { position, quaternion } = this.camera;
    position.add(metres.multiplyScalar(this.space.metre).applyQuaternion(quaternion)).clampLength(0, this.space.radius);
    this.onChange();
  }

  /** Płynny przejazd kamery (i środka obrotu); bez animacji, gdy system prosi o ograniczenie ruchu. */
  glide(to: Vector3, target?: Vector3): void {
    const move = ++this.move;
    const from = this.camera.position.clone();
    const fromTarget = this.controls.target.clone();
    const start = performance.now();
    const duration = isCalm() ? 1 : GLIDE_MS;
    const tick = (now: number): void => {
      if (move !== this.move) return;
      const progress = Math.min(Math.max(now - start, 0) / duration, 1);
      const eased = 1 - (1 - progress) ** 3;
      this.camera.position.lerpVectors(from, to, eased);
      if (target) {
        this.controls.target.lerpVectors(fromTarget, target, eased);
        this.controls.update();
      }
      this.onChange();
      if (progress < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}
