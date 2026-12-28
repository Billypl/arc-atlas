import { expect, it } from "vitest";
import { slug } from "./names";

// ten sam przykład ma pipeline/tests/test_loot_data.py: mapa łupów robi z nazw te same adresy
it("makes the address of an item from its name", () => {
  expect(slug("Anvil Mk. II (Épée)")).toBe("anvil-mk-ii-e-pe-e");
  expect(slug("Kettle IV")).toBe("kettle-iv");
});
