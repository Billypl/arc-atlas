import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { insertParts } from "../page-parts-plugin";

const PAGES = ["/index.html", "/loot/index.html", "/loot/items.html"];
const page = (path: string, withLoot = true): string =>
  insertParts(readFileSync(new URL(`..${path}`, import.meta.url), "utf8"), path, withLoot);
const headerOf = (html: string): string => html.slice(html.indexOf('<header class="top"'), html.indexOf("</header>"));

describe("parts shared by the pages", () => {
  it("gives every page the same header; only the way home differs", () => {
    const [atlas, map, items] = PAGES.map(path => headerOf(page(path)));
    expect(atlas).toContain('href="#items"');
    expect(map).toContain('href="../#items"');
    expect(map).toBe(items);
    expect(map.replaceAll('"../', '"')).toBe(atlas);
  });

  it("leaves nothing to fill in", () => {
    for (const path of PAGES) expect(page(path)).not.toMatch(/<!-- part:|\{\{|with the loot map/);
  });

  it("has the loot map in the menu only in a build with the map", () => {
    expect(headerOf(page("/index.html"))).toContain('href="loot/"');
    expect(headerOf(page("/index.html", false))).not.toContain("loot/");
  });

  it("uses each id once", () => {
    for (const path of PAGES) {
      const ids = [...page(path).matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id);
      expect(new Set(ids).size, path).toBe(ids.length);
    }
  });
});
