import { expect, test } from "vitest";
import { addSelection, formatLink, isItemCode, itemCode, parseLink, rowsCode, rowsIn } from "./link";

test("a link survives being written and read", () => {
  const params = new URLSearchParams({ l: "1", q: "ammo box" });
  const hash = formatLink({ map: "TheDam_02", view: { x: 4792.4, y: 5611, zoom: 1.254 }, params });
  expect(hash).toBe("#TheDam_02/@4792,5611,1.25/l=1&q=ammo+box");
  const link = parseLink(hash);
  expect(link.map).toBe("TheDam_02");
  expect(link.view).toEqual({ x: 4792, y: 5611, zoom: 1.25 });
  expect(link.params.get("q")).toBe("ammo box");
});

test("old links and broken parts are ignored", () => {
  expect(parseLink("#TheDam_02/Standard")).toMatchObject({ map: "TheDam_02", view: null });
  expect(parseLink("#TheDam_02/@x,y,z").view).toBeNull();
  expect(parseLink("").map).toBe("");
  expect(formatLink({ map: "TheDam_02", view: null, params: new URLSearchParams() })).toBe("#TheDam_02");
});

test("the rows that are on, in base 36", () => {
  const isOn = Array.from({ length: 40 }, (_, i) => i === 1 || i === 36);
  expect(rowsCode(isOn)).toBe("1.10");
  expect(rowsIn("1.10")).toEqual(new Set([1, 36]));
  expect(rowsCode([false])).toBe("-");
  expect(rowsIn("-").size).toBe(0);
});

test("ids are shortened in the link", () => {
  const params = new URLSearchParams();
  addSelection(params, { type: "spawner", id: "ActorSpawner_UAID_12", pool: null });
  expect(params.get("s")).toBe("~12");
  addSelection(params, { type: "point", group: "BP_X.1", i: 3 });
  expect(params.get("p")).toBe("BP_X.1.3");
  expect(itemCode(["DA_Item_Salvage", "DA_Item_Other"])).toBe("Salvage");
  expect(isItemCode("Other", ["DA_Item_Salvage", "DA_Item_Other"])).toBe(true);
});
