// Vite: statyczna strona do dist/ (base "./", więc działa spod dowolnej ścieżki).
// Dane i pliki z gry leżą poza site/: ../data/data.json i ../assets/{icons,models,loot}. Serwer deweloperski podaje je pod
// /data.json, /icons, /models i /loot, a build kopiuje je do dist/ (build_site.py nie przenosi data.json, icons/ ani models/ na Pi).
// Mapa łupu (loot/index.html, loot/items.html) jest w buildzie tylko z VITE_LOOT=1 (`npm run build:loot`).
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

const at = (p: string): string => fileURLToPath(new URL(p, import.meta.url));
const DATA = at("../data/data.json");
const DIRS = { icons: at("../assets/icons"), models: at("../assets/models"), loot: at("../assets/loot") };
const LOOT = !!process.env.VITE_LOOT;
/** Z assets/loot do builda idzie tylko to, co czyta przeglądarka mapy: bez danych renderera, modeli i zdjęć miejsc (gigabajty). */
const LOOT_FILES = /^(maps|icons|thumbs)\/|^data\/(?!emissive)(index|items|spots|encyclopedia|[A-Za-z]+(_\d+)?(\.floors|\.sections)?)\.json$/;
const TYPES: Record<string, string> = { ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".json": "application/json; charset=utf-8", ".bin": "application/octet-stream" };

/** Pliki w katalogu jako ścieżki względne („48/arc-alloy.webp”); bez katalogu: pusto. */
function files(dir: string, pre = ""): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap(n => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p, pre + n + "/") : n.endsWith(".part") ? [] : [pre + n];
  });
}

function assets(): Plugin {
  return {
    name: "arc-assets",
    configureServer(server) {
      server.middlewares.use("/data.json", (_req, res) => {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache");
        res.end(readFileSync(DATA));
      });
      for (const [url, root] of Object.entries(DIRS)) server.middlewares.use("/" + url, (req, res, next) => {
        const file = normalize(join(root, decodeURIComponent((req.url || "/").split("?")[0])));
        const type = TYPES[file.slice(file.lastIndexOf(".")).toLowerCase()];
        if (!type) { next(); return; } // strony loot/*.html obsługuje Vite
        if (!file.startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile()) { res.statusCode = 404; res.end(); return; }
        res.setHeader("Content-Type", type);
        res.setHeader("Cache-Control", "no-cache");
        res.end(readFileSync(file));
      });
    },
    generateBundle() {
      const emit = (fileName: string, path: string): void => { this.emitFile({ type: "asset", fileName, source: readFileSync(path) }); };
      emit("data.json", DATA);
      for (const d of ["icons", "models"] as const) for (const f of files(DIRS[d])) emit(`${d}/${f}`, join(DIRS[d], f));
      if (LOOT) for (const d of ["data", "maps", "icons", "thumbs"]) for (const f of files(join(DIRS.loot, d), d + "/")) if (LOOT_FILES.test(f)) emit("loot/" + f, join(DIRS.loot, f));
    },
  };
}

export default defineConfig({
  base: "./",
  publicDir: false,
  plugins: [assets()],
  server: { fs: { allow: [at("..")] } },
  build: {
    outDir: "dist", emptyOutDir: true,
    rollupOptions: { input: { main: at("index.html"), ...(LOOT ? { loot: at("loot/index.html"), items: at("loot/items.html") } : {}) } },
  },
  test: { include: ["tests/**/*.test.ts", "src/**/*.test.ts"] },
});
