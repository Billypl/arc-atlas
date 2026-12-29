import { expect, test } from "vitest";
import { setLang } from "./i18n";
import { rarityClass, rarityLabel } from "./rarity-tag";

test("every rarity of the game has a class and a name, also Amplified", () => {
  expect(rarityClass("Amplified")).toBe("rar-amplified");
  expect(rarityClass(null)).toBe("rar-none");
  expect(rarityClass("Mythic")).toBe("rar-none");
  setLang("pl");
  expect(rarityLabel("Legendary")).toBe("Legendarne");
  expect(rarityLabel("Amplified")).toBe("Wzmocnione");
  setLang("en");
  expect(rarityLabel("Legendary")).toBe("Legendary");
  expect(rarityLabel("Mythic")).toBe("Mythic");
});
