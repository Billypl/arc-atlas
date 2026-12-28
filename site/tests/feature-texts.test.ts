// Teksty funkcji: features/<nazwa>/texts/{en,pl}.ts.
import assert from "node:assert/strict";
import { test } from "vitest";
import { checkPair, type Dictionary } from "../src/shared/i18n/check-pair";
import { en } from "../src/shared/i18n/en";

/** Słowniki jednego języka, po folderze texts/. */
function featureTexts(lang: "en" | "pl"): Record<string, Dictionary> {
  const files = import.meta.glob<Record<string, Dictionary>>("../src/features/*/texts/*.ts", { eager: true });
  const suffix = `/${lang}.ts`;
  const own = Object.entries(files).filter(([path]) => path.endsWith(suffix));
  return Object.fromEntries(own.map(([path, module]) => [path.slice(0, -suffix.length), module[lang]]));
}

test("oba języki, bez kluczy, które są już we wspólnych albo w innej funkcji", () => {
  const english = featureTexts("en");
  const polish = featureTexts("pl");
  assert.ok(Object.keys(english).length > 0);
  assert.deepEqual(Object.keys(polish), Object.keys(english));
  const taken = new Set(Object.keys(en));
  for (const [feature, own] of Object.entries(english)) {
    checkPair(own, polish[feature]);
    assert.deepEqual(Object.keys(own).filter(key => taken.has(key)), [], feature);
    for (const key of Object.keys(own)) taken.add(key);
  }
});
