// Teksty interfejsu: oba języki mają te same klucze i te same zmienne, formy liczby mnogiej, wybór języka.
import { test } from "vitest";
import assert from "node:assert/strict";
import { initialLang, pluralForm, setLang, t, tn } from "../src/i18n";
import { en } from "../src/i18n/en";
import { pl } from "../src/i18n/pl";

const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();
const texts = (v: unknown): string[] => typeof v === "string" ? [v] : Object.values(v as Record<string, string>);

type Dictionary = Record<string, unknown>;

/** Słowniki funkcji: features/<nazwa>/texts/{en,pl}.ts, po folderze texts/. */
function featureTexts(lang: "en" | "pl"): Record<string, Dictionary> {
  const files = import.meta.glob<Record<string, Dictionary>>("../src/features/*/texts/*.ts", { eager: true });
  const suffix = `/${lang}.ts`;
  const own = Object.entries(files).filter(([path]) => path.endsWith(suffix));
  return Object.fromEntries(own.map(([path, module]) => [path.slice(0, -suffix.length), module[lang]]));
}

function checkPair(english: Dictionary, polish: Dictionary): void {
  assert.deepEqual(Object.keys(polish).sort(), Object.keys(english).sort());
  for (const k of Object.keys(english)) {
    assert.equal(typeof polish[k], typeof english[k], k);
    const want = [...new Set(texts(english[k]).flatMap(vars))].sort();
    for (const s of texts(polish[k])) for (const v of vars(s)) assert.ok(want.includes(v) || v === "n", `${k}: {${v}}`);
  }
}

test("pl i en: te same klucze, ten sam rodzaj wpisu i te same zmienne", () => checkPair(en, pl));

test("teksty funkcji: oba języki, bez kluczy, które są już we wspólnych", () => {
  const english = featureTexts("en");
  const polish = featureTexts("pl");
  assert.ok(Object.keys(english).length > 0);
  assert.deepEqual(Object.keys(polish), Object.keys(english));
  for (const [feature, own] of Object.entries(english)) {
    checkPair(own, polish[feature]);
    assert.deepEqual(Object.keys(own).filter(k => k in en), [], feature);
  }
});

test("pluralForm: polskie 1 / 2–4 / 5+ (12–14 to 5+), angielskie 1 / reszta", () => {
  const p = (n: number) => pluralForm("pl", n);
  assert.deepEqual([1, 2, 3, 4, 5, 11, 12, 14, 21, 22, 24, 25, 104, 112].map(p),
    ["one", "few", "few", "few", "many", "many", "many", "many", "many", "few", "few", "many", "few", "many"]);
  assert.deepEqual([0, 1, 2, 5].map(n => pluralForm("en", n)), ["other", "one", "other", "other"]);
});

test("t i tn podstawiają zmienne w wybranym języku", () => {
  setLang("pl");
  assert.equal(tn("loot.rewards.count", 1), "1 źródło");
  assert.equal(tn("loot.rewards.count", 3), "3 źródła");
  assert.equal(tn("loot.rewards.count", 7), "7 źródeł");
  assert.equal(t("stamp", { date: "2026-11-26" }), "dane z wiki: 2026-11-26");
  setLang("en");
  assert.equal(tn("loot.rewards.count", 1), "1 source");
  assert.equal(tn("loot.rewards.count", 3), "3 sources");
  assert.equal(t("base.blueprints.count", { n: 2, total: 9 }), "2 of 9");
});

test("initialLang: zapisany wybór, potem język przeglądarki (pl*), domyślnie en", () => {
  assert.equal(initialLang("pl", "en-US"), "pl");
  assert.equal(initialLang("en", "pl-PL"), "en");
  assert.equal(initialLang(null, "pl-PL"), "pl");
  assert.equal(initialLang(null, "PL"), "pl");
  assert.equal(initialLang(null, "de-DE"), "en");
  assert.equal(initialLang("xx", undefined), "en");
});
