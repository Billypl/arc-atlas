// Efekty modów i amplifikacji: wiki pisze „20% Reduced Horizontal Recoil”, my pokazujemy „−20% Horizontal Recoil”
// z oznaczeniem, czy to zaleta, czy wada.
import { LOWER_FX } from "./weapon-stats/compute";

export interface Fx {
  /** wartość ze znakiem („−20%”); pusta, gdy efekt jest samym opisem */
  val: string;
  stat: string;
  /** zaleta, wada albo null, gdy nie da się ocenić */
  good: boolean | null;
}

const IN_WORDS = /^\+?([\d.,]+%?)\s+(Increased|Reduced)\s+(.+)$/i;
const WITH_SIGN = /^([+-])\s?([\d.,]+(?:%|\/s|s)?)\s+(.+)$/i;

function change(isIncrease: boolean, amount: string, stat: string): Fx {
  const lessIsBetter = LOWER_FX.test(stat);
  return { val: (isIncrease ? "+" : "−") + amount, stat, good: isIncrease !== lessIsBetter };
}

export function parseFx(text: string): Fx {
  const inWords = text.match(IN_WORDS);
  if (inWords) return change(/^inc/i.test(inWords[2]), inWords[1], inWords[3]);
  const withSign = text.match(WITH_SIGN);
  if (withSign) return change(withSign[1] === "+", withSign[2], withSign[3]);
  return { val: "", stat: text, good: null };
}

/** Kolejność na liście: zalety, bez oceny, wady. */
export function meritRank({ good }: Fx): number {
  if (good === null) return 1;
  return good ? 0 : 2;
}
