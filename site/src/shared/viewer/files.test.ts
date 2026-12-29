import { expect, it } from "vitest";
import { dropModel, hasModel } from "./files";

/** Pliki modeli są poza repo, więc świeży checkout nie ma żadnego. */
const [file] = import.meta.env.MODEL_FILES;

it("does not know a file that the build has not", () => {
  expect(hasModel("no-such-machine")).toBe(false);
});

it.skipIf(!file)("forgets a file that failed to load", () => {
  expect(hasModel(file)).toBe(true);
  dropModel(file);
  expect(hasModel(file)).toBe(false);
});
