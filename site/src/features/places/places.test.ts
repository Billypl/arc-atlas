import { curveAt, hitBox, slideAt } from "../../game/motion";
import { seek, SPAN } from "../../shared/viewer/timeline";
import { describe, expect, it } from "vitest";
import { buildIndex } from "../../game/data-index";
import type { Data } from "../../game/types";
import type { Enemies } from "../../game/machine-types";
import type { PlaceModel, Places } from "../../game/place-types";
import { slug } from "../../game/names";
import { en } from "./texts/en";
import { pl } from "./texts/pl";
import rawData from "../../../../data/data.json";
import rawEnemies from "../../../../data/enemies.json";
import rawPlaces from "../../../../data/places.json";
import publicModels from "../../../../data/place-models.json";
import { chosen, countOf, marks, roomOrder, slots } from "../../game/place-layout";
import { foes } from "../../game/place-machines";
import { TONE } from "./parts";
import { STEP_PARTS } from "./steps";

/** Pełny opis modeli z data/local/ (poza repo); bez niego testujemy ten z repo, w którym nie ma położeń stałych maszyn. */
const full = Object.values(import.meta.glob<{ default: unknown }>("../../../../data/local/place-models.json", { eager: true }))[0]?.default;
const rawModels = full ?? publicModels;

const { places, maps } = rawPlaces as unknown as Places;
const idx = buildIndex(rawData as unknown as Data);
const arcs = new Set((rawEnemies as unknown as Enemies).enemies.map(e => e.id));
const get = (id: string) => places.find(p => p.id === id)!;

/** Miejsca z krokami przy przyciskach nie mają osobnego opisu „how”. */
const stepsOf = (id: string) => (rawModels as unknown as PlaceModel[]).find(x => x.id === id)?.steps;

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
      for (const k of [...["lead", ...(stepsOf(p.id) ? [] : ["how"]), "danger"].map(x => `place.${p.id}.${x}`), ...(p.targets || []).map(x => `place.t.${x.k}`), ...(p.waves || []).map(w => `place.wave.${w.k}`)]) expect(en).toHaveProperty([k]);
    }
  });
  it("has the same places in data.json, each with loot", () => {
    const d = idx.D.places!;
    expect(d.map(p => p.id)).toEqual(places.map(p => p.id));
    for (const p of d) expect(p.loot.length, p.id).toBeGreaterThan(0);
  });
  it("links every [[target]] in the texts, with the same number of steps in both languages", () => {
    for (const p of places) for (const k of ["lead", ...(stepsOf(p.id)?.flatMap(s => [`step.${s.k}.do`, `step.${s.k}.opens`]) ?? ["how"]), "danger"]) {
      const key = (k.startsWith("step.") ? `place.${k}` : `place.${p.id}.${k}`) as keyof typeof en, texts = [en[key], pl[key]] as string[];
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
        const foe = (rawEnemies as unknown as Enemies).enemies.some(e => e.id === x.k); // nazwy maszyn są w enemies.json
        if (i && !foe) expect(en).toHaveProperty([["shield", "yellow"].includes(x.k) ? `place.t.${x.k}` : `place.p.${x.k}`]);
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
    for (const k of ["press", "carrier", "hydra"]) expect(names).toContain(k);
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
  it.skipIf(!full)("puts the Emperor's fixed machines and moving parts where the route has them", () => {
    const m = (rawModels as unknown as PlaceModel[]).find(x => x.id === "emperor")!, part = (k: string) => m.parts.findIndex(x => x.k === k);
    expect(foes(m, "route:1A").find(f => f[0] === "hydra")).toEqual(["hydra", 3, 3, 3, 7]); // korytarz i 2 z 6 miejsc w magazynie
    expect(foes(m, "route:1B").find(f => f[0] === "hydra")).toEqual(["hydra", 4, 4, 4, 4]);
    expect(foes(m, "route:1A", "maze")).toEqual([["fireball", 1, 3, 1, 1], ["pop", 2, 4, 1, 1], ["shredder", 1, 1, 1, 1]]);
    expect(foes(m, "route:3B", "maze")).toEqual([["fireball", 1, 4, 1, 1], ["pop", 4, 7, 2, 2]]);
    expect(foes(m, "route:3B", "tunnels")).toEqual([]);
    for (const [k, on, n] of [["hydra", [1], 7], ["hydra", [2], 4], ["turret", [1], 7], ["shredder", [2, 7], 0], ["shredder", [1], 1]] as const) expect(countOf(m, part(k), [...on]), `${k} ${on}`).toBe(n);
    for (const c of [m.model, ...m.vars!]) for (const g of c.groups) {
      const moves = ["press", "magnet", "piston", "carrier", "tower"].includes(m.parts[g[0]].k);
      expect(g[3] !== undefined, m.parts[g[0]].k).toBe(moves);
      if (moves) expect(m.movers![g[3]!]).toBeDefined();
    }
    for (const x of m.movers!) if ("keys" in x) { // ruch zaczyna się w spoczynku, a czas rośnie
      expect(x.keys[0]).toEqual([0, 0]);
      x.keys.slice(1).forEach((k, i) => expect(k[0]).toBeGreaterThan(x.keys[i][0]));
    }
    for (const k of ["press", "magnet", "piston", "carrier", "tower"]) for (const l of [en, pl]) expect(l).toHaveProperty([`place.mv.${k}`]);
  });
  it("moves machines along the game's keys", () => {
    const keys: [number, number][] = [[0, 0], [1, 0], [7, 1], [8, 1], [14, 0], [15, 0]];
    expect([0, .5, 1, 4, 7, 7.5, 11, 14.5, 15, 19].map(x => curveAt(x, keys))).toEqual([0, 0, 0, .5, 1, 1, .5, 0, 0, .5]);
    expect(seek(130, 5, 60)).toBe(125);
  });
  it("knows which laser hits cover", () => {
    const box = [0, 0, 0, 2, 0, 0, 0, 1, 0, 0, 0, 1];
    expect(hitBox([-10, 0, 0], [10, 0, 0], box)).toBe(.5);
    expect(hitBox([-10, 0, 0], [30, 0, 0], box)).toBe(.25);
    expect(hitBox([-10, 1.5, 0], [10, 1.5, 0], box)).toBeNull();
    expect(hitBox([3, 0, 0], [10, 0, 0], box)).toBeNull(); // osłona za końcem promienia
    const c = Math.SQRT1_2; // obrócona o 45°
    expect(hitBox([-10, 1.2, 0], [10, 1.2, 0], [0, 0, 0, 2 * c, 2 * c, 0, -c, c, 0, 0, 0, 1])).not.toBeNull();
    const m = (rawModels as unknown as PlaceModel[]).find(x => x.id === "emperor")!;
    expect(new Set(Object.values(m.routes!).map(r => r.cover))).toEqual(new Set([1, 2]));
    expect(m.lasers!.cover!.map(x => x.length)).toEqual([21, 24]);
  });
  it("walks through the frigate's buttons", () => {
    const m = (rawModels as unknown as PlaceModel[]).find(x => x.id === "frigate")!;
    expect(m.steps!.map(s => [s.k, s.who])).toEqual([["lift", 2], ["three", 3], ["pair", 1], ["bridge", 2], ["ladder", 1], ["deck", 1], ["doors", 1], ["inner", 1], ["latch", 2], ["drum", 2]]);
    for (const s of m.steps!) {
      expect(STEP_PARTS[s.k].every(k => m.parts.some(x => x.k === k)), s.k).toBe(true);
      for (const l of [en, pl]) for (const k of ["", ".do", ".opens"]) expect(l).toHaveProperty([`place.step.${s.k}${k}`]);
      for (const v of [...s.at, ...s.to]) v.forEach((x, i) => { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(m.model.size[i] / m.model.cm * 65535 + 1); });
    }
  });
});
