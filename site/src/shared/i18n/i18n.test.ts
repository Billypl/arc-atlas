// Teksty interfejsu: oba języki mają te same klucze i te same zmienne, formy liczby mnogiej, wybór języka.
import { test } from "vitest";
import assert from "node:assert/strict";
import { initialLang, pluralForm, setLang, t, tn } from ".";
import { checkPair } from "./check-pair";
import { en } from "./en";
import { pl } from "./pl";

test("pl i en: te same klucze, ten sam rodzaj wpisu i te same zmienne", () => checkPair(en, pl));

test("pluralForm: polskie 1 / 2–4 / 5+ (12–14 to 5+), angielskie 1 / reszta", () => {
  const p = (n: number) => pluralForm("pl", n);
  assert.deepEqual([1, 2, 3, 4, 5, 11, 12, 14, 21, 22, 24, 25, 104, 112].map(p),
    ["one", "few", "few", "few", "many", "many", "many", "many", "many", "few", "few", "many", "few", "many"]);
  assert.deepEqual([0, 1, 2, 5].map(n => pluralForm("en", n)), ["other", "one", "other", "other"]);
});

test("t i tn podstawiają zmienne w wybranym języku", () => {
  setLang("pl");
  assert.equal(tn("foot.items", 1), "1 przedmiot");
  assert.equal(tn("foot.items", 3), "3 przedmioty");
  assert.equal(tn("foot.items", 7), "7 przedmiotów");
  assert.equal(t("stamp", { date: "2026-11-26" }), "dane z wiki: 2026-11-26");
  setLang("en");
  assert.equal(tn("foot.items", 1), "1 item");
  assert.equal(tn("foot.items", 3), "3 items");
  assert.equal(t("stamp.aria", { rarity: "Rare", v: 9 }), "Rare, value 9");
});

test("initialLang: zapisany wybór, potem język przeglądarki (pl*), domyślnie en", () => {
  assert.equal(initialLang("pl", "en-US"), "pl");
  assert.equal(initialLang("en", "pl-PL"), "en");
  assert.equal(initialLang(null, "pl-PL"), "pl");
  assert.equal(initialLang(null, "PL"), "pl");
  assert.equal(initialLang(null, "de-DE"), "en");
  assert.equal(initialLang("xx", undefined), "en");
});
