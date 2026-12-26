// Vite: statyczna strona do dist/ (base "./", więc działa spod dowolnej ścieżki).
// Mapa łupu (arc-maploot, `npm run build:atlas`) jest osobnym projektem: serwer deweloperski podaje jej dist-atlas/ pod /loot/.
// data.json i icons/ zostają w katalogu głównym repo (tam pisze je fetch_data.py): serwer deweloperski podaje je
// pod /data.json i /icons/…, a build kopiuje je do dist/ (build_site.py nie przenosi ich na Pi: tam pisze je kontener).
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

const DATA = fileURLToPath(new URL("./data.json", import.meta.url));
const MODELS = fileURLToPath(new URL("./models", import.meta.url));
const ICONS = fileURLToPath(new URL("./icons", import.meta.url));
/** Zbudowana mapa łupu: ARC_LOOT_DIST albo arc-maploot obok tego repo. */
const LOOT = process.env.ARC_LOOT_DIST ?? fileURLToPath(new URL("../arc-maploot/dist-atlas", import.meta.url));
const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".json": "application/json; charset=utf-8", ".bin": "application/octet-stream" };

/** Wszystkie pliki w icons/ jako ścieżki względne („48/arc-alloy.webp”); bez katalogu: pusto. */
function iconFiles(dir = ICONS, pre = ""): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap(n => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? iconFiles(p, pre + n + "/") : n.endsWith(".part") ? [] : [pre + n];
  });
}

function dataJson(): Plugin {
  return {
    name: "arc-data-json",
    configureServer(server) {
      server.middlewares.use("/data.json", (_req, res) => {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache");
        res.end(readFileSync(DATA));
      });
      for (const [url, root] of [["/icons", ICONS], ["/models", MODELS], ["/loot", LOOT]]) server.middlewares.use(url, (req, res, next) => {
        const rel = decodeURIComponent((req.url || "/").split("?")[0]).replace(/^\/$/, "/index.html");
        const file = normalize(join(root, rel));
        if (!file.startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile()) { res.statusCode = 404; res.end(); return; }
        const ext = file.slice(file.lastIndexOf(".")).toLowerCase();
        if (!TYPES[ext]) { next(); return; }
        res.setHeader("Content-Type", TYPES[ext]);
        res.setHeader("Cache-Control", "no-cache");
        res.end(readFileSync(file));
      });
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "data.json", source: readFileSync(DATA) });
      for (const f of iconFiles()) this.emitFile({ type: "asset", fileName: "icons/" + f, source: readFileSync(join(ICONS, f)) });
      // modele ARC: tylko lokalny podgląd; build_site.py ich nie publikuje
      for (const f of iconFiles(MODELS)) this.emitFile({ type: "asset", fileName: "models/" + f, source: readFileSync(join(MODELS, f)) });
    },
  };
}

export default defineConfig({
  base: "./",
  publicDir: false,
  plugins: [dataJson()],
  build: { outDir: "dist", emptyOutDir: true },
  test: { include: ["tests/**/*.test.ts"] },
});
