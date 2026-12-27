import { describe, expect, it } from "vitest";
import { parseAddress } from "../src/app/address";

describe("parseAddress", () => {
  it("reads a plain page address", () => {
    expect(parseAddress("")).toEqual({ path: "", loadout: null, list: null });
    expect(parseAddress("kettle-v")).toEqual({ path: "kettle-v", loadout: null, list: null });
  });

  it("separates a loadout from its weapon", () => {
    expect(parseAddress("kettle-v;lo=a.b")).toEqual({ path: "kettle-v", loadout: "a.b", list: null });
    expect(parseAddress("kettle-v%3Blo%3Da")).toEqual({ path: "kettle-v", loadout: "a", list: null });
    expect(parseAddress("kettle-v;lo=")).toEqual({ path: "kettle-v", loadout: "", list: null });
  });

  it("opens the list for a list link", () => {
    expect(parseAddress("calc=2*chemicals")).toEqual({ path: "list", loadout: null, list: "2*chemicals" });
  });

  it("keeps an address with broken escapes", () => {
    expect(parseAddress("%E0%A4%A").path).toBe("%E0%A4%A");
  });
});
