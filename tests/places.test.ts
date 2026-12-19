import { describe, expect, it } from "vitest";
import { buildIndex } from "../src/data/index";
import type { Data, Enemies, Places } from "../src/data/types";
import { slug } from "../src/data/util";
import { en } from "../src/i18n/en";
import { pl } from "../src/i18n/pl";
import rawData from "../data.json";
import rawEnemies from "../enemies.json";
import rawPlaces from "../places.json";

const { places, maps } = rawPlaces as unknown as Places;
const idx = buildIndex(rawData as unknown as Data);
const arcs = new Set((rawEnemies as unknown as Enemies).enemies.map(e => e.id));
const get = (id: string) => places.find(p => p.id === id)!;

describe("places", () => {
  it("takes the Frigate's cores and waves from the game files", () => {
    const f = get("frigate");
    expect(f.maps).toHaveLength(5);
    expect(f.targets).toEqual([{ k: "shield", n: 26, hp: 850 }, { k: "yellow", n: 32, hp: 200 }]);
    expect(f.waves!.find(w => w.k === "cargo2")!.groups).toContainEqual([["bastion", 1, 1], ["hornet", 1, 1]]);
  });
  it("only refers to known machines, maps and texts", () => {
    for (const p of places) {
      for (const id of [...(p.guards || []), ...(p.waves || []).flatMap(w => w.groups.flat().map(k => k[0]))]) expect(arcs, p.id).toContain(id);
      for (const m of p.maps) expect(maps, p.id).toHaveProperty(m);
      for (const k of [...["lead", "how", "danger"].map(x => `place.${p.id}.${x}`), ...(p.targets || []).map(x => `place.t.${x.k}`), ...(p.waves || []).map(w => `place.wave.${w.k}`)]) expect(en).toHaveProperty([k]);
    }
  });
  it("has the same places in data.json, each with loot", () => {
    const d = idx.D.places!;
    expect(d.map(p => p.id)).toEqual(places.map(p => p.id));
    for (const p of d) expect(p.loot.length, p.id).toBeGreaterThan(0);
  });
  it("links every [[target]] in the texts, with the same number of steps in both languages", () => {
    for (const p of places) for (const k of ["lead", "how", "danger"]) {
      const key = `place.${p.id}.${k}` as keyof typeof en, texts = [en[key], pl[key]] as string[];
      expect(texts[0].split("\n").length, key).toBe(texts[1].split("\n").length);
      for (const s of texts) for (const [, kind, id] of s.matchAll(/\[\[(?:(arc|place):)?([^\]|]+)(?:\|[^\]]+)?\]\]/g))
        expect(kind === "arc" ? arcs.has(id) : kind === "place" ? !!get(id) : idx.SLUG.get(slug(id)) === id, `${key}: ${id}`).toBe(true);
    }
  });
  it("finds places by wiki names, misspellings included, and by item", () => {
    expect(idx.PLACESLUG.get("fallen-emporer")).toBe("emperor");
    expect(idx.PLACESLUG.get("courier")).toBe("courier");
    expect(idx.placesOf.get("Pneumatic Actuator")!.map(p => p.id)).toEqual(["frigate", "emperor"]);
  });
});
