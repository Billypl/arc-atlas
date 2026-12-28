// Nazwy części maszyny i ich kolory na modelu.
import type { PartRole } from "../../game/machine-parts";
import type { EnemyPart } from "../../game/machine-types";
import type { Tone } from "../../shared/viewer/tones";
import { t } from "./texts";

type Key = Parameters<typeof t>[0];

export function partName({ k, pos, sub }: EnemyPart): string {
  if (k === "Leg" && pos) return t(pos === "Upper" ? "arc.k.LegUpper" : "arc.k.LegLower");
  const base = t(`arc.k.${k}` as Key);
  return sub ? t("arc.kSub", { k: base, sub: t(`arc.s.${sub}` as Key) }) : base;
}

/** Bez powtórzeń, małą literą, do zdania. */
export const partList = (parts: EnemyPart[]): string =>
  [...new Set(parts.map(part => partName(part).toLowerCase()))].join(", ");

export const toneOf = (role: PartRole): Tone =>
  role === "weak" || role === "crit" || role === "armor" ? role : "body";

export const swatch = (tone: Tone): string => `<span class="arc-sw ${tone}" aria-hidden="true"></span>`;
