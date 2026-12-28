// Cofanie zmian na Liście (migawka i przywrócenie).
import { test } from "vitest";
import assert from "node:assert/strict";
import type { CalcState } from "./crafting";
import { clearCalc, removeTarget, resetHave, restoreCalc, snapCalc } from "./list";

const state = (): CalcState => ({ list: [["Anvil I", 1], ["Wires", 3], ["Gear", 2]], keep: ["Wires"], have: { Metal: 5, Rubber: 2 } });

test("snapCalc: kopia niezależna od oryginału (także wiersze listy)", () => {
  const c = state(), s = snapCalc(c);
  c.list[0][1] = 99; c.keep.push("X"); c.have.Metal = 0;
  assert.deepEqual(s, state());
});

test("wyczyść listę, potem cofnij: ten sam stan i ten sam obiekt", () => {
  const c = state(), s = snapCalc(c);
  clearCalc(c);
  assert.deepEqual(c, { list: [], keep: [], have: {} });
  const ref = c;
  restoreCalc(c, s);
  assert.equal(c, ref);
  assert.deepEqual(c, state());
});

test("wyzeruj „mam”, potem cofnij", () => {
  const c = state(), s = snapCalc(c);
  resetHave(c);
  assert.deepEqual(c.have, {});
  assert.deepEqual(c.list, state().list);
  restoreCalc(c, s);
  assert.deepEqual(c, state());
});

test("usuń cel, potem cofnij: wraca na to samo miejsce", () => {
  const c = state(), s = snapCalc(c);
  assert.equal(removeTarget(c, 1), "Wires");
  assert.deepEqual(c.list.map(x => x[0]), ["Anvil I", "Gear"]);
  assert.equal(removeTarget(c, 7), null);
  restoreCalc(c, s);
  assert.deepEqual(c.list, state().list);
});

test("przywrócona migawka nie dzieli tablic z migawką (druga zmiana jej nie psuje)", () => {
  const c = state(), s = snapCalc(c);
  clearCalc(c); restoreCalc(c, s);
  c.list[0][1] = 7; c.have.Metal = 1;
  restoreCalc(c, s);
  assert.deepEqual(c, state());
});
