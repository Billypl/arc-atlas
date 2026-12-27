// Pilnuje zasad importów z CLAUDE.md: app → features → game → shared, funkcje nie importują siebie nawzajem,
// a spoza src/ wolno sięgać tylko do data/. Stare foldery mają przypisaną warstwę do czasu przeniesienia.
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = fileURLToPath(new URL("../src", import.meta.url));
const REPO = fileURLToPath(new URL("../..", import.meta.url));
const LAYER: Record<string, number> = { app: 3, features: 2, game: 1, shared: 0, /* do przeniesienia: */ ui: 3, calc: 1, data: 1, state: 1, i18n: 1 };

/** Powód, dla którego plik nie może tego importować, albo null. Ścieżki względem repo. */
export function broken(from: string, to: string): string | null {
  const part = (p: string): string[] => relative("site/src", p).split(sep), [a, b] = [part(from), part(to)];
  if (b[0] === "..") return to.startsWith("data" + sep) ? null : "outside src/ only data/ may be imported";
  if (b[0] === "styles" || b[0] === "assets" || a.length === 1) return null;
  if (a[0] === "features" && b[0] === "features" && a[1] !== b[1]) return "features must not import each other";
  return LAYER[a[0]] >= LAYER[b[0]] ? null : `${a[0]} must not import ${b[0]}`;
}

describe("import rules", () => {
  it("catches each kind of violation", () => {
    const f = (a: string, b: string): boolean => !!broken(`site/src/${a}`, b.startsWith("^") ? b.slice(1) : `site/src/${b}`);
    expect(f("features/a/x.ts", "features/b/y.ts")).toBe(true);
    expect(f("game/x.ts", "features/a/y.ts")).toBe(true);
    expect(f("features/a/x.ts", "ui/app.ts")).toBe(true);
    expect(f("ui/x.ts", "^pipeline/maps/x.json")).toBe(true);
    expect([f("features/a/x.ts", "features/a/y.ts"), f("features/a/x.ts", "game/y.ts"), f("ui/x.ts", "^data/places.json")]).toEqual([false, false, false]);
  });
  it("holds in every file", () => {
    const bad: string[] = [];
    for (const n of readdirSync(SRC, { recursive: true }) as string[]) {
      if (!/\.(ts|js)$/.test(n)) continue;
      const file = join(SRC, n);
      expect(n.includes(sep) ? Object.hasOwn(LAYER, n.split(sep)[0]) : true, `${n}: unknown folder`).toBe(true);
      for (const m of readFileSync(file, "utf8").matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\bimport\.meta\.glob(?:<[^(]*>)?\(\s*)["'](\.[^"']+)["']/g)) {
        const to = join(dirname(file), m[1]), why = broken(relative(REPO, file), relative(REPO, to));
        if (why) bad.push(`${n} → ${m[1]}: ${why}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
