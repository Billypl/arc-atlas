import { expect, it } from "vitest";
import type { Enemies } from "../../game/machine-types";
import { en } from "./texts/en";
import raw from "../../../../data/enemies.json";

const { enemies } = raw as unknown as Enemies;

it("has a text for every part, variant and damage type", () => {
  const keys = enemies.flatMap(e => [...e.parts.flatMap(p => [`arc.k.${p.k}`, ...(p.sub ? [`arc.s.${p.sub}`] : [])]), ...e.attacks.map(a => `arc.d.${a.type}`)]);
  expect([...new Set(keys)].filter(k => !(k in en))).toEqual([]);
});
