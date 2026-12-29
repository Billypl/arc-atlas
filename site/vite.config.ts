// Vite: statyczna strona do dist/ (base "./", więc działa spod dowolnej ścieżki). Dane i pliki z gry: assets-plugin.ts.
// Mapa łupu (loot/index.html, loot/items.html) jest w buildzie tylko z VITE_LOOT=1 (`npm run build:loot`).
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { assets } from "./assets-plugin.ts";
import { pageParts } from "./page-parts-plugin.ts";

const at = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

const WITH_LOOT = !!process.env.VITE_LOOT;
const LOOT_PAGES = { loot: at("loot/index.html"), items: at("loot/items.html") };

export default defineConfig({
  base: "./",
  publicDir: false,
  plugins: [pageParts(WITH_LOOT), assets(WITH_LOOT)],
  server: { fs: { allow: [at("..")] } },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: { input: { main: at("index.html"), ...(WITH_LOOT ? LOOT_PAGES : {}) } },
  },
  test: { include: ["tests/**/*.test.ts", "src/**/*.test.ts"] },
});
