import { expect, test } from "vitest";
import { CLASS_NAMES, SOCKET_NAMES, conditionName } from "./object-names";

test("every name of ours is in both languages, and one English name has one Polish name", () => {
  const polish = new Map<string, string>();
  for (const [, en, pl] of [...SOCKET_NAMES, ...CLASS_NAMES]) {
    expect(pl, en).not.toBe("");
    expect(polish.get(en) ?? pl, en).toBe(pl);
    polish.set(en, pl);
  }
});

test("conditions: the game's own names, or the internal one split into words", () => {
  expect(conditionName("HuskusPocus")).toEqual({ en: "Husk Graveyard", pl: "Cmentarzysko wraków" });
  expect(conditionName("SomethingNew")).toEqual({ en: "Something New" });
});
