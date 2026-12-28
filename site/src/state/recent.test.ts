import assert from "node:assert/strict";
import { test } from "vitest";
import { pushRecent } from "./recent";

test("pushRecent: najnowszy pierwszy, bez powtórzeń, limit", () => {
  assert.deepEqual(pushRecent([], "A"), ["A"]);
  assert.deepEqual(pushRecent(["A", "B", "C"], "B"), ["B", "A", "C"]);
  assert.deepEqual(pushRecent(["A", "B", "C"], "D", 3), ["D", "A", "B"]);
});
