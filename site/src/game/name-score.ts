// Dopasowanie nazwy do wpisanego tekstu (małymi literami). Mniej punktów to lepsze dopasowanie.

/** Dalej niż początek słowa: tekst jest gdzieś w środku. */
export const INSIDE_WORD = 3;

const wordsOf = (name: string): string[] => name.toLowerCase().split(/[\s-]+/);

/** 0: cała nazwa, 1: jej początek, 2: początek słowa, 3: w środku, -1: nie pasuje. */
export function score(name: string, query: string): number {
  const lower = name.toLowerCase();
  if (lower === query) return 0;
  if (lower.startsWith(query)) return 1;
  if (wordsOf(name).some(word => word.startsWith(query))) return 2;
  return lower.includes(query) ? INSIDE_WORD : -1;
}

/** Najlepsza ocena z kilku nazw tej samej rzeczy; null: żadna nie pasuje. */
export function bestScore(names: string[], query: string): number | null {
  const points = names.map(name => score(name, query)).filter(value => value >= 0);
  return points.length ? Math.min(...points) : null;
}

/** 0 za całą nazwę, `points` za całe słowo z nazwy; null: tekst nie jest całym słowem. */
export function wholeWordScore(names: string[], query: string, points: number): number | null {
  if (names.some(name => name.toLowerCase() === query)) return 0;
  return names.some(name => wordsOf(name).includes(query)) ? points : null;
}
