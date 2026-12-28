// Ruch maszyn: co gracz włączył. Zostaje przy przejściu między pokojami i miejscami.
import type { PlaceView } from "./view-state";

export const isCalm = (): boolean =>
  typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Prędkości odtwarzania. */
export const RATES = [.25, .5, 1];

export const motion = {
  beams: true,
  path: true,
  /** w pokoju ruch startuje sam, chyba że system prosi o ograniczenie ruchu */
  inRoom: !isCalm(),
  /** cały model rusza dopiero po kliknięciu */
  inModel: false,
  rate: 1,
};

export const isRunning = ({ room }: PlaceView): boolean => room === null ? motion.inModel : motion.inRoom;

export function setRunning({ room }: PlaceView, running: boolean): void {
  if (room === null) motion.inModel = running;
  else motion.inRoom = running;
}
