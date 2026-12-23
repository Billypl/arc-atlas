import { seek, slideAt, SPAN } from "../src/ui/lasers";
import { describe, expect, it } from "vitest";
import { buildIndex } from "../src/data/index";
import type { Data, Enemies, PlaceModel, Places } from "../src/data/types";
import { slug } from "../src/data/util";
import { en } from "../src/i18n/en";
import { pl } from "../src/i18n/pl";
import rawData from "../data.json";
import rawEnemies from "../enemies.json";
import rawPlaces from "../places.json";
import rawModels from "../place-models.json";
import { TONE, chosen, countOf, marks, roomOrder, slots } from "../src/ui/places";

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
  it("has a 3D model of every place, with named parts and the counts from places.json", () => {
    const models = rawModels as unknown as PlaceModel[];
    expect(models.map(m => m.id)).toEqual(places.map(p => p.id));
    for (const { id, parts, model, vars } of models) {
      expect(parts[0].k).toBe("hull");
      expect(model.groups.reduce((n, g) => n + g[2], 0), id).toBe(model.i);
      expect([...new Set([model, ...vars || []].flatMap(c => c.groups.map(g => g[0])))].sort((a, b) => a - b), id).toEqual(parts.map((_, i) => i));
      parts.forEach((x, i) => {
        expect(TONE, id).toHaveProperty(x.k);
        if (i) expect(en).toHaveProperty([["shield", "yellow"].includes(x.k) ? `place.t.${x.k}` : `place.p.${x.k}`]);
        if (x.at) expect(x.at, `${id} ${x.k}`).toHaveLength(x.n);
      });
      for (const g of get(id).targets || []) expect(parts.find(x => x.k === g.k)?.n, id).toBe(g.n);
    }
  });
  it("lets the Emperor's route and maze be picked, one of each, with counts for the picked ones", () => {
    const m = (rawModels as unknown as PlaceModel[]).find(x => x.id === "emperor")!;
    expect(slots(m)).toEqual([["route", ["route:1A", "route:1B", "route:2A", "route:2B", "route:3A", "route:3B"]], ["maze", ["maze:1", "maze:2", "maze:3"]]]);
    for (const v of m.vars!) {
      expect(v.groups.reduce((n, g) => n + g[2], 0), v.k).toBe(v.i);
      for (const g of v.groups) expect(m.parts[g[0]], v.k).toBeDefined();
    }
    for (const x of m.parts) for (const [v, b] of Object.entries(x.by || {})) if (b.at) expect(b.at, `${x.k} ${v}`).toHaveLength(b.n);
    expect(chosen(m, {})).toEqual([1]); // 1A i 2B mają salę z celami zamiast labiryntu
    expect(chosen(m, { route: "route:2B", maze: "maze:3" })).toEqual([4]);
    expect(chosen(m, { route: "route:1B", maze: "maze:3" })).toEqual([2, 9]);
    expect(chosen(m, { route: "maze:2" })).toEqual([1]); // wariant z innego rodzaju się nie liczy
    expect(chosen(m, { route: "route:2A", maze: "maze:1" })).toEqual([3, 8]); // 2A losuje tylko labirynty 2 i 3
    for (const [k, r] of Object.entries(m.routes!)) {
      const { on, off } = roomOrder(m, { route: k });
      expect(on, k).not.toContain(-1);
      expect([...on, ...off].sort((a, b) => a - b), k).toEqual(m.rooms!.map((_, i) => i));
      expect(r.path.includes("right"), k).toBe(["route:1A", "route:3A"].includes(k)); // tylko tam wchodzi się prawym skrzydłem
    }
    expect(m.lasers!.beams).toHaveLength(24);
    expect(m.lasers!.groups).toHaveLength(m.lasers!.movers.length);
    const names = marks(m).map(i => m.parts[i].k); // pomieszczenia i widoki nie są wyróżnieniami
    expect(names).toContain("trap");
    for (const k of ["hull", "inside", "final"]) expect(names).not.toContain(k);
    for (const r of m.rooms!) {
      for (const l of [en, pl]) expect(l).toHaveProperty([`place.room.${r.k}`]);
      for (const a of [0, 1, 2]) {
        expect(r.box[a], r.k).toBeLessThan(r.box[a + 3]);
        expect(r.eye[a], r.k).toBeGreaterThan(r.box[a]); // kamera startuje w swoim pokoju
        expect(r.eye[a], r.k).toBeLessThan(r.box[a + 3]);
      }
    }
    const signal = m.parts.findIndex(x => x.k === "signal");
    expect(countOf(m, signal, [1, 7])).toBe(m.parts[signal].n + 35);
    expect(countOf(m, signal, [2, 7])).toBe(m.parts[signal].n);
    for (const k of ["var.route", "var.maze", "p.signal", "p.unstable"]) { expect(en).toHaveProperty([`place.${k}`]); expect(pl).toHaveProperty([`place.${k}`]); }
  });
  it("scrubs the lasers along the game's curve without jumping to another turn", () => {
    const keys = [0, 3, 8];
    expect([0, 1.5, 3, 5.5, 8].map(x => slideAt(x, keys))).toEqual([0, .5, 1, .5, 0]);
    expect(SPAN % keys[2]).toBe(0); // koniec osi łączy się z początkiem
    expect(seek(50, 3)).toBe(51);
    expect(Math.floor(seek(50, SPAN) / SPAN)).toBe(2);
  });
});
