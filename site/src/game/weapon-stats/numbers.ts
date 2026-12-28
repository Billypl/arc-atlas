// Rachunki wspólne dla wszystkich statystyk.

export const readNumber = (text: string): number => parseFloat(text.replace(/,/g, ""));

export const roundTo2 = (value: number): number => Math.round(value * 100) / 100;

const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0);

/** Mnożnik z kilku procentów: każdy mnoży osobno (`multiply`) albo najpierw się sumują. */
export function percentFactor(percents: number[], multiply: boolean): number {
  if (multiply) return percents.reduce((product, percent) => product * (1 + percent / 100), 1);
  return 1 + sum(percents) / 100;
}

/** Łączna zmiana w procentach. */
export function totalPercent(percents: number[], multiply: boolean): number {
  if (!percents.length) return 0;
  return multiply ? (percentFactor(percents, true) - 1) * 100 : sum(percents);
}

/** Czy zmiana o `delta` jest lepsza dla gracza; null: nic się nie zmienia. */
export function isBetter(lowerIsBetter: boolean, delta: number): boolean | null {
  if (Math.abs(delta) < 1e-9) return null;
  return (delta > 0) !== lowerIsBetter;
}
