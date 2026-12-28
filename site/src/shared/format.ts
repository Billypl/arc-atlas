// Liczby w formacie wybranego języka.
import { numLocale } from "./i18n";

interface Formats {
  /** do dwóch miejsc po przecinku */
  usual: Intl.NumberFormat;
  /** ułamki mniejsze od 1: dwie cyfry znaczące */
  small: Intl.NumberFormat;
}

const formats = new Map<string, Formats>();

function formatsOf(locale: string): Formats {
  const known = formats.get(locale);
  if (known) return known;
  const created = {
    usual: new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }),
    small: new Intl.NumberFormat(locale, { maximumSignificantDigits: 2 }),
  };
  formats.set(locale, created);
  return created;
}

export function fmt(value: number | null | undefined): string {
  if (value == null || !isFinite(value)) return "—";
  const { usual, small } = formatsOf(numLocale());
  const isSmall = value !== 0 && Math.abs(value) < 1;
  return (isSmall ? small : usual).format(value);
}
