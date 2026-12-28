// Części modelu miejsca: kolory, nazwy i rodzaje.
import type { Tone } from "../../shared/viewer/tones";
import { machineName } from "./rich-text";
import { t, type Key } from "./texts";

export const TONE: Record<string, Tone> = {
  hull: "body",
  // cele
  shield: "crit",
  yellow: "weak",
  signal: "weak",
  unstable: "crit",
  // łup
  loot: "loot",
  breach: "loot",
  // to, czego się używa
  latch: "use",
  button: "use",
  slot: "use",
  entrance: "use",
  cover: "use",
  // części, które się ruszają
  press: "crit",
  magnet: "crit",
  piston: "use",
  carrier: "use",
  tower: "use",
  // maszyny ARC
  hydra: "weak",
  turret: "weak",
  fireball: "weak",
  pop: "weak",
  shredder: "weak",
  // pomieszczenia i konstrukcja
  final: "weak",
  cargo: "armor",
  inside: "armor",
  pillar: "armor",
  lift: "armor",
};

const MOVING = new Set(["press", "magnet", "piston", "carrier", "tower"]);
/** Maszyny ARC stojące w miejscu na stałe. */
const MACHINES = new Set(["hydra", "turret", "fireball", "pop", "shredder"]);
const TARGETS = new Set(["shield", "yellow"]);

export const isMoving = (kind: string): boolean => MOVING.has(kind);
export const isMachine = (kind: string): boolean => MACHINES.has(kind);
/** W pokoju to tło, a nie część do wyróżnienia. */
export const isWall = (kind: string): boolean => kind === "inside" || kind === "final";

export function partName(kind: string): string {
  if (isMachine(kind)) return machineName(kind);
  return t(`place.${TARGETS.has(kind) ? "t" : "p"}.${kind}` as Key);
}

export const swatch = (kind: string): string => `<span class="arc-sw ${TONE[kind]}" aria-hidden="true"></span>`;

/** „3” albo „1–4”. */
export const range = (min: number, max: number): string => min === max ? `${min}` : `${min}–${max}`;
