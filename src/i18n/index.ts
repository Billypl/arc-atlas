// Teksty interfejsu w dwóch językach. Domyślnie angielski; polski, gdy przeglądarka jest po polsku i nic nie
// zapisano. Wybór zapisuje się w localStorage (arc-lang). Nazwy przedmiotów, stołów i projektów z wiki zostają bez tłumaczenia.
//
// t(klucz, {zmienne}) podstawia {zmienna} w tekście bez escapowania: tekst trafia do innerHTML, więc wywołujący
// escapuje wartości od użytkownika i z danych (esc), a może podać gotowy HTML (link, <b>…</b>).
// tn(klucz, liczba, {zmienne}) wybiera formę liczby mnogiej (pl: 1 / 2–4 / 5+, en: 1 / reszta); {n} to liczba.
import { store } from "../state/store";
import { en, type Plural } from "./en";
import { pl, type Dict as LangDict } from "./pl";

export type Lang = "en" | "pl";
export const LANGS: readonly Lang[] = ["en", "pl"];
type Dict = typeof en;
type StrKey = { [K in keyof Dict]: Dict[K] extends string ? K : never }[keyof Dict];
type PluralKey = { [K in keyof Dict]: Dict[K] extends string ? never : K }[keyof Dict];
type Vars = Record<string, string | number>;

const DICTS: Record<Lang, LangDict> = { en, pl };

export function initialLang(stored: unknown, navLang: string | undefined): Lang {
  if (stored === "en" || stored === "pl") return stored;
  return navLang && navLang.toLowerCase().startsWith("pl") ? "pl" : "en";
}

let lang: Lang = initialLang(store.get<unknown>("arc-lang", null), typeof navigator !== "undefined" ? navigator.language : undefined);

export const getLang = (): Lang => lang;
export function setLang(l: Lang): void { lang = l; store.set("arc-lang", l); }
/** Locale do Intl (liczby). */
export const numLocale = (): string => lang === "pl" ? "pl-PL" : "en-US";

const fill = (s: string, vars?: Vars): string =>
  vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => k in vars ? String(vars[k]) : m) : s;

export function t(key: StrKey, vars?: Vars): string {
  return fill(DICTS[lang][key] as string, vars);
}

/** Forma liczby mnogiej: pl 1 = one, 2–4 (bez 12–14) = few, reszta = many; en 1 = one, reszta = other. */
export function pluralForm(l: Lang, n: number): keyof Plural {
  if (l === "pl") {
    if (n === 1) return "one";
    const d = n % 10, h = n % 100;
    return Number.isInteger(n) && d >= 2 && d <= 4 && (h < 12 || h > 14) ? "few" : "many";
  }
  return n === 1 ? "one" : "other";
}

export function tn(key: PluralKey, n: number, vars?: Vars): string {
  const p = DICTS[lang][key] as Plural, f = pluralForm(lang, n);
  return fill(p[f] ?? p.other, { n, ...vars });
}
