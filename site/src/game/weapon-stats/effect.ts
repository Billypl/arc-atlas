// Efekt z wiki jako liczba, do obliczeń. Do pokazania na stronie służy parseFx() z game/effects.ts.
import { readNumber } from "./numbers";

export interface Effect {
  stat: string;
  n: number;
  pct: boolean;
  unit: "" | "%" | "s" | "/s";
}

const IN_WORDS = /^\+?([\d.,]+)(%?)\s+(Increased|Reduced)\s+(.+)$/i;
const WITH_SIGN = /^([+-])\s?([\d.,]+)\s?(%|\/s|s)?\s+(.+)$/i;

/** Wiki pisze ten sam efekt różnie („Horizontal Recoil Control”, „Recoil Recovery Duration”). */
function normalStat(text: string): string {
  return text.trim()
    .replace(/\s+Control$/i, "")
    .replace(/^Recoil Recovery Duration$/i, "Recoil Recovery Time")
    .replace(/\bat a time$/i, "at a Time");
}

/** „40% Reduced Horizontal Recoil” -> −40 % Horizontal Recoil; „+5/s Burn Damage” -> +5 /s; null: sam opis. */
export function parseEffect(text: string): Effect | null {
  const inWords = text.match(IN_WORDS);
  if (inWords) {
    const [, amount, percent, direction, stat] = inWords;
    const sign = /^inc/i.test(direction) ? 1 : -1;
    return { stat: normalStat(stat), n: readNumber(amount) * sign, pct: !!percent, unit: percent ? "%" : "" };
  }
  const withSign = text.match(WITH_SIGN);
  if (withSign) {
    const [, sign, amount, written, stat] = withSign;
    const unit = (written || "").toLowerCase() as Effect["unit"];
    return { stat: normalStat(stat), n: readNumber(amount) * (sign === "-" ? -1 : 1), pct: unit === "%", unit };
  }
  return null;
}
