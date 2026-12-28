/*
 * Search: every word of the query has to hit a word of the name or category (English or Polish), allowing a small typo
 * ("amo box" finds Ammo Box: one edit for words up to 5 letters, two for longer ones).
 */

export const fold = (text: string): string =>
  text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l");

/** The words of all texts, folded, each once. */
export function wordsOf(...texts: (string | null | undefined)[]): string[] {
  const words = texts.flatMap(text => fold(text ?? "").split(/[^a-z0-9]+/));
  return [...new Set(words.filter(Boolean))];
}

/** Edit distance; swapped neighbours count as one edit. */
export function distance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  let beforePrevious = previous;
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      const replaced = previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1);
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, replaced);
      const isSwap = i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1];
      if (isSwap) current[j] = Math.min(current[j], beforePrevious[j - 2] + 1);
    }
    beforePrevious = previous;
    previous = current;
  }
  return previous[b.length];
}

/**
 * A typo is never in the first letter ("trash" must not find "crash"); a word still being typed matches the beginning of
 * a word exactly, or with one typo from six letters on ("weapn ca" → Weapon Case).
 */
export function isWordHit(typed: string, word: string): boolean {
  if (word.includes(typed)) return true;
  if (typed.length < 3 || typed[0] !== word[0]) return false;
  const isLong = typed.length >= 6;
  if (distance(typed, word) <= (isLong ? 2 : 1)) return true;
  const beginnings = [-1, 0, 1].map(extra => word.slice(0, typed.length + extra));
  return isLong && beginnings.some(beginning => distance(typed, beginning) <= 1);
}

/** Does every typed word hit one of `words`? */
export const isMatch = (typed: string[], words: string[]): boolean =>
  typed.every(part => words.some(word => isWordHit(part, word)));
