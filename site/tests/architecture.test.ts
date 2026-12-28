// Pilnuje zasad importów z CLAUDE.md: app → features → shared → game, funkcje nie importują siebie nawzajem,
// pliki nie importują się w kółko, a spoza src/ wolno sięgać tylko do data/.
// Stare foldery mają przypisaną warstwę do czasu przeniesienia.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = fileURLToPath(new URL("../src", import.meta.url));
const REPO = fileURLToPath(new URL("../..", import.meta.url));
const TARGET_LAYERS = { app: 4, features: 2, shared: 1, game: 0 };
const OLD_LAYERS = { ui: 3, state: 1, i18n: 1, calc: 0, data: 0 };
const LAYER: Record<string, number> = { ...TARGET_LAYERS, ...OLD_LAYERS };
const IMPORT = /(?:\bfrom\s*|\bimport\s*\(?\s*|\bimport\.meta\.glob(?:<[^(]*>)?\(\s*)["'](\.[^"']+)["']/g;

type Graph = Map<string, string[]>;

/** Powód, dla którego plik nie może tego importować, albo null. Ścieżki względem repo. */
export function broken(from: string, to: string): string | null {
  const source = relative("site/src", from).split(sep);
  const target = relative("site/src", to).split(sep);
  if (target[0] === "..") return to.startsWith("data" + sep) ? null : "outside src/ only data/ may be imported";
  if (target[0] === "styles" || target[0] === "assets" || source.length === 1) return null;
  if (source[0] === "features" && target[0] === "features" && source[1] !== target[1]) return "features must not import each other";
  return LAYER[source[0]] >= LAYER[target[0]] ? null : `${source[0]} must not import ${target[0]}`;
}

function codeFiles(): string[] {
  const names = readdirSync(SRC, { recursive: true }) as string[];
  return names.filter(name => /\.(ts|js)$/.test(name));
}

/** Ścieżki z importów pliku, tak jak są zapisane, już względem src/. */
function importsOf(name: string): string[] {
  const code = readFileSync(join(SRC, name), "utf8");
  return [...code.matchAll(IMPORT)].map(match => join(dirname(name), match[1]));
}

function resolveFile(path: string): string | undefined {
  return [path, `${path}.ts`, join(path, "index.ts")].find(p => /\.(ts|js)$/.test(p) && existsSync(join(SRC, p)));
}

/** Pierwsze znalezione kółko importów jako ścieżka plików, albo null. */
export function findCycle(graph: Graph): string[] | null {
  const done = new Set<string>();
  const walk = (file: string, path: string[]): string[] | null => {
    if (path.includes(file)) return [...path.slice(path.indexOf(file)), file];
    if (done.has(file)) return null;
    for (const next of graph.get(file) ?? []) {
      const cycle = walk(next, [...path, file]);
      if (cycle) return cycle;
    }
    done.add(file);
    return null;
  };
  for (const file of graph.keys()) {
    const cycle = walk(file, []);
    if (cycle) return cycle;
  }
  return null;
}

describe("import rules", () => {
  it("catches each kind of violation", () => {
    const inSite = (from: string, to: string): boolean => broken(`site/src/${from}`, `site/src/${to}`) !== null;
    expect(inSite("features/a/x.ts", "features/b/y.ts")).toBe(true);
    expect(inSite("game/x.ts", "features/a/y.ts")).toBe(true);
    expect(inSite("game/x.ts", "shared/y.ts")).toBe(true);
    expect(inSite("calc/x.ts", "i18n/y.ts")).toBe(true);
    expect(inSite("ui/x.ts", "app/y.ts")).toBe(true);
    expect(inSite("features/a/x.ts", "ui/y.ts")).toBe(true);
    expect(broken("site/src/ui/x.ts", "pipeline/maps/x.json")).not.toBeNull();

    expect(inSite("features/a/x.ts", "features/a/y.ts")).toBe(false);
    expect(inSite("features/a/x.ts", "game/y.ts")).toBe(false);
    expect(inSite("shared/x.ts", "game/y.ts")).toBe(false);
    expect(inSite("app/x.ts", "ui/y.ts")).toBe(false);
    expect(broken("site/src/ui/x.ts", "data/places.json")).toBeNull();
  });

  it("finds a circle of imports", () => {
    expect(findCycle(new Map([["a", ["b"]], ["b", ["c"]], ["c", ["b"]]]))).toEqual(["b", "c", "b"]);
    expect(findCycle(new Map([["a", ["b", "c"]], ["b", ["c"]], ["c", []]]))).toBeNull();
  });

  it("holds in every file", () => {
    const found: string[] = [];
    for (const name of codeFiles()) {
      if (name.includes(sep)) expect(LAYER, `${name}: unknown folder`).toHaveProperty(name.split(sep)[0]);
      for (const path of importsOf(name)) {
        const reason = broken(relative(REPO, join(SRC, name)), relative(REPO, join(SRC, path)));
        if (reason) found.push(`${name} → ${path}: ${reason}`);
      }
    }
    expect(found).toEqual([]);
  });

  it("has no circles", () => {
    const graph: Graph = new Map();
    for (const name of codeFiles()) {
      graph.set(name, importsOf(name).map(resolveFile).filter(path => path !== undefined));
    }
    expect(findCycle(graph)).toBeNull();
  });
});
