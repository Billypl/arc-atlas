import { expect, it } from "vitest";
import { findName } from "./find";

it("finds a full name while typing and a fragment on Enter", () => {
  const names = ["Kettle IV", "Kettle V", "Chemicals"];
  expect(findName(names, " kettle v ", false)).toBe("Kettle V");
  expect(findName(names, "kettle", false)).toBeUndefined();
  expect(findName(names, "kettle", true)).toBe("Kettle V");
  expect(findName(names, "  ", true)).toBeUndefined();
  expect(findName(names, "nothing", true)).toBeUndefined();
});
