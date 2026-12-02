// Teksty interfejsu: oba języki mają te same klucze i te same zmienne, formy liczby mnogiej, wybór języka.
import { test } from "vitest";
import assert from "node:assert/strict";
import { initialLang, pluralForm, setLang, t, tn } from "../src/i18n";
import { en } from "../src/i18n/en";
import { pl } from "../src/i18n/pl";

const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();
const texts = (v: unknown): string[] => typeof v === "string" ? [v] : Object.values(v as Record<string, string>);

test("pl i en: te same klucze, ten sam rodzaj wpisu i te same zmienne", () => {
  assert.deepEqual(Object.keys(pl).sort(), Object.keys(en).sort());
  for (const k of Object.keys(en) as (keyof typeof en)[]) {
    assert.equal(typeof pl[k], typeof en[k], k);
    const want = [...new Set(texts(en[k]).flatMap(vars))].sort();
    for (const s of texts(pl[k])) for (const v of vars(s)) assert.ok(want.includes(v) || v === "n", `${k}: {${v}}`);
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
