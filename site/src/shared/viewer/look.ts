// Jak rysować model: co jest wyróżnione, co blednie i czy oglądamy jeden pokój.
import type { Tone } from "./tones";

export interface Look {
  /** kolor każdej części */
  tones: Tone[];
  /** Części pokazane w pełni, reszta staje się przezroczysta; null: wszystkie. */
  shown: ReadonlySet<number> | null;
  /** wskazana część */
  hot: number | null;
  /** Części, które w pokoju są tłem: mają kolor kadłuba, żeby wyróżniało się to, co ważne. */
  walls: ReadonlySet<number>;
  /** Części, których kropki widać w pokoju zawsze: przeciwnicy są za mali, żeby ich dojrzeć. */
  pins: ReadonlySet<number>;
  inRoom: boolean;
  /** kamera stoi w pokoju */
  within: boolean;
  /** pokazujemy krok przy przyciskach */
  hasStep: boolean;
  /** wielkie miejsce, a nie maszyna */
  big: boolean;
}

export const isGhost = ({ shown, hot }: Look, part: number): boolean => !!shown && !shown.has(part) && part !== hot;

/** Im więcej ścian zasłania widok, tym bledsze są te, które nie są ważne. */
export function ghostOpacity({ inRoom, hasStep, big }: Look): number {
  if (inRoom) return .12;
  if (hasStep) return .09;
  return big ? .035 : .06;
}

export function hasDots({ inRoom, within, hasStep, shown, hot, pins }: Look, part: number): boolean {
  if (hasStep) return false;
  if (part === hot || shown?.has(part)) return true;
  return inRoom && !within && !shown && pins.has(part);
}
