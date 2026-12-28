import { describe, expect, it } from "vitest";
import { parseFx } from "./effects";

describe("parseFx", () => {
  it("reads percent effects and judges them by the stat", () => {
    expect(parseFx("40% Reduced Horizontal Recoil")).toEqual({ val: "−40%", stat: "Horizontal Recoil", good: true });
    expect(parseFx("30% Reduced ADS Speed")).toEqual({ val: "−30%", stat: "ADS Speed", good: false });
    expect(parseFx("20% Increased Durability Burn Rate").good).toBe(false);
    expect(parseFx("50% Increased Recoil Recovery Time").good).toBe(false);
    expect(parseFx("15% Increased Fire Rate").good).toBe(true);
  });
  it("reads flat effects", () => {
    expect(parseFx("-4 Magazine Size")).toEqual({ val: "−4", stat: "Magazine Size", good: false });
    expect(parseFx("+6.5 Base Damage")).toEqual({ val: "+6.5", stat: "Base Damage", good: true });
    expect(parseFx("+5/s Burn Damage")).toEqual({ val: "+5/s", stat: "Burn Damage", good: true });
  });
  it("leaves text without a number neutral", () => {
    expect(parseFx("Converts to burst")).toEqual({ val: "", stat: "Converts to burst", good: null });
  });
});
