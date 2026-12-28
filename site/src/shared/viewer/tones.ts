// Kolory części modelu: ze zmiennych CSS motywu (--arc-*).
import { Color } from "three";

export type Tone = "weak" | "crit" | "armor" | "body" | "loot" | "use";

export interface Palette {
  tone: Record<Tone, Color>;
  ink: Color;
  /** tło podglądu, w którym giną dalekie ściany */
  stage: Color;
}

export function readPalette(): Palette {
  const css = getComputedStyle(document.documentElement);
  const color = (name: string): Color => new Color(css.getPropertyValue(name).trim());
  return {
    tone: {
      weak: color("--arc-weak"),
      crit: color("--arc-crit"),
      armor: color("--arc-armor"),
      body: color("--arc-body"),
      loot: color("--arc-loot"),
      use: color("--arc-use"),
    },
    ink: color("--ink"),
    stage: color("--arc-stage"),
  };
}
