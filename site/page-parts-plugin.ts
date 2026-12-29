/*
 * One header for all pages: `<!-- part: header -->` in an HTML file becomes src/app/parts/header.html. In a part {{home}}
 * leads from the page to the front page: empty in index.html, "../" in loot/. What stands between
 * `<!-- with the loot map -->` and `<!-- /with the loot map -->` is left out of a build without the loot map.
 */
import { readFileSync } from "node:fs";
import type { Plugin } from "vite";

const PART = /<!-- part: (\w+) -->\n?/g;
const ONLY_WITH_LOOT = /[ \t]*<!-- with the loot map -->\n([\s\S]*?)[ \t]*<!-- \/with the loot map -->\n/g;

const read = (name: string): string => readFileSync(new URL(`src/app/parts/${name}.html`, import.meta.url), "utf8");

/** `path`: where the page is served, e.g. "/loot/items.html". */
const homeFrom = (path: string): string => "../".repeat(path.split("/").length - 2);

export function insertParts(html: string, path: string, withLoot: boolean): string {
  return html
    .replace(PART, (_, name: string) => read(name))
    .replaceAll("{{home}}", homeFrom(path))
    .replace(ONLY_WITH_LOOT, withLoot ? "$1" : "");
}

/** withLoot: whether the build has the loot map. The dev server always has it. */
export function pageParts(withLoot: boolean): Plugin {
  let isDev = false;
  return {
    name: "arc-page-parts",
    configResolved({ command }) {
      isDev = command === "serve";
    },
    transformIndexHtml: {
      order: "pre",
      handler: (html, { path }) => insertParts(html, path, isDev || withLoot),
    },
  };
}
