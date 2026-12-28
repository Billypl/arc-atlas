// Porównanie słowników obu języków w testach: wspólnych i tych z features/*/texts/.
import assert from "node:assert/strict";

export type Dictionary = Record<string, unknown>;

const variables = (text: string): string[] => [...text.matchAll(/\{(\w+)\}/g)].map(match => match[1]);
/** Tekst albo wszystkie formy liczby mnogiej. */
const formsOf = (entry: unknown): string[] => typeof entry === "string" ? [entry] : Object.values(entry as Record<string, string>);

/** Te same klucze, ten sam rodzaj wpisu; polski tekst nie używa zmiennej, której nie ma w angielskim. */
export function checkPair(english: Dictionary, polish: Dictionary): void {
  assert.deepEqual(Object.keys(polish).sort(), Object.keys(english).sort());
  for (const [key, entry] of Object.entries(english)) {
    assert.equal(typeof polish[key], typeof entry, key);
    const known = new Set(["n", ...formsOf(entry).flatMap(variables)]);
    const unknown = formsOf(polish[key]).flatMap(variables).filter(name => !known.has(name));
    assert.deepEqual(unknown, [], key);
  }
}
