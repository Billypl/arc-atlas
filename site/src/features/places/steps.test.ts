import { expect, it } from "vitest";
import type { Step } from "../../game/place-types";
import { stepList } from "./steps";

const STEPS = [{ k: "lift", who: 2 }] as unknown as Step[];

it("keeps the steps without the model, but nothing to click", () => {
  const html = stepList(STEPS, false);
  expect(html).toContain("<b>Lift</b>");
  expect(html).not.toContain("<button");
  expect(html).not.toContain("Click a step");
  expect(stepList(STEPS, true)).toContain("Click a step");
});
