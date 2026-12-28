// Teksty interfejsu w dwóch językach. Domyślnie angielski; polski, gdy przeglądarka jest po polsku i nic nie
// zapisano. Wybór zapisuje się w localStorage (arc-lang). Nazwy przedmiotów, stołów i projektów z wiki zostają bez tłumaczenia.
//
// t(klucz, {zmienne}) podstawia {zmienna} w tekście bez escapowania: tekst trafia do innerHTML, więc wywołujący
// escapuje wartości od użytkownika i z danych (esc), a może podać gotowy HTML (link, <b>…</b>).
// tn(klucz, liczba, {zmienne}) wybiera formę liczby mnogiej (pl: 1 / 2–4 / 5+, en: 1 / reszta); {n} to liczba.
//
// Teksty wspólne są w en.ts i pl.ts. Funkcja ma własne w swoim texts/ i łączy je ze wspólnymi przez withTexts().
import { store } from "../settings/store";
import { en, type Plural } from "./en";
import { pf, pl, type Translation } from "./pl";

export { pf, type Plural, type Translation };
export type Lang = "en" | "pl";
export const LANGS: readonly Lang[] = ["en", "pl"];
type StrKey<D> = { [K in keyof D]: D[K] extends string ? K : never }[keyof D];
type PluralKey<D> = { [K in keyof D]: D[K] extends string ? never : K }[keyof D];
type Vars = Record<string, string | number>;

export interface Texts<D> {
  t(key: StrKey<D>, vars?: Vars): string;
  tn(key: PluralKey<D>, n: number, vars?: Vars): string;
}

export function initialLang(stored: unknown, navLang: string | undefined): Lang {
  if (stored === "en" || stored === "pl") return stored;
  return navLang && navLang.toLowerCase().startsWith("pl") ? "pl" : "en";
}

const browserLang = typeof navigator !== "undefined" ? navigator.language : undefined;
let lang: Lang = initialLang(store.get<unknown>("arc-lang", null), browserLang);

export const getLang = (): Lang => lang;

export function setLang(l: Lang): void {
  lang = l;
  store.set("arc-lang", l);
}

/** Locale do Intl (liczby). */
export const numLocale = (): string => lang === "pl" ? "pl-PL" : "en-US";

const fill = (s: string, vars?: Vars): string =>
  vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => k in vars ? String(vars[k]) : m) : s;

/** Forma liczby mnogiej: pl 1 = one, 2–4 (bez 12–14) = few, reszta = many; en 1 = one, reszta = other. */
export function pluralForm(l: Lang, n: number): keyof Plural {
  if (l === "en") return n === 1 ? "one" : "other";
  if (n === 1) return "one";
  const lastDigit = n % 10;
  const lastTwo = n % 100;
  const isTeen = lastTwo >= 12 && lastTwo <= 14;
  return Number.isInteger(n) && lastDigit >= 2 && lastDigit <= 4 && !isTeen ? "few" : "many";
}

function textsFrom<D>(dictionaries: Record<Lang, Translation<D>>): Texts<D> {
  return {
    t: (key, vars) => fill(dictionaries[lang][key] as string, vars),
    tn: (key, n, vars) => {
      const forms = dictionaries[lang][key] as Plural;
      return fill(forms[pluralForm(lang, n)] ?? forms.other, { n, ...vars });
    },
  };
}

export const { t, tn } = textsFrom<typeof en>({ en, pl });

/** t i tn funkcji: jej własne teksty razem ze wspólnymi. */
export function withTexts<D extends object>(ownEn: D & Translation<D>, ownPl: Translation<D>): Texts<typeof en & D> {
  return textsFrom<typeof en & D>({
    en: { ...en, ...ownEn } as Translation<typeof en & D>,
    pl: { ...pl, ...ownPl } as Translation<typeof en & D>,
  });
}
