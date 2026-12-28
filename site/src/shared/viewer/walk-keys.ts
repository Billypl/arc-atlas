// Chodzenie po pokoju z klawiatury: dopóki klawisz jest wciśnięty, kamera idzie.
import { Vector3 } from "three";
import { cam } from "../settings/camera";
import { MOVES } from "./move-keys";

/** Metry na sekundę. */
const SPEED = 5;
/** Najdłuższa klatka w ms: po powrocie do karty kamera nie skacze. */
const MAX_FRAME = 100;

export class WalkKeys {
  private readonly pressed = new Set<string>();

  /** canWalk: czy kamera dalej stoi w pokoju. */
  constructor(private readonly canWalk: () => boolean, private readonly step: (metres: Vector3) => void) {}

  /** false: ten klawisz nie służy do chodzenia. */
  press(code: string): boolean {
    if (!(code in MOVES)) return false;
    if (!this.pressed.size) this.run();
    this.pressed.add(code);
    return true;
  }

  release(code: string): void {
    this.pressed.delete(code);
  }

  clear(): void {
    this.pressed.clear();
  }

  private run(): void {
    let before = performance.now();
    const tick = (now: number): void => {
      if (!this.pressed.size || !this.canWalk()) {
        this.clear();
        return;
      }
      const direction = new Vector3();
      for (const code of this.pressed) direction.add(new Vector3(...MOVES[code]));
      const seconds = Math.min(now - before, MAX_FRAME) / 1000;
      this.step(direction.multiplyScalar(SPEED * cam.walk * seconds));
      before = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}
