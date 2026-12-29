/*
 * Dane i pliki z gry leżą poza site/: ../data/data.json i ../assets/{icons,models,loot}. Serwer deweloperski podaje je
 * pod /data.json, /icons, /models i /loot, a build kopiuje je do dist/ (build_site.py nie przenosi data.json, icons/
 * ani models/ na Pi).
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import type { ServerResponse } from "node:http";
import { basename, extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { Connect, Plugin } from "vite";

const inRepo = (path: string): string => fileURLToPath(new URL(`../${path}`, import.meta.url));
const DATA = inRepo("data/data.json");
const DIRS = { icons: inRepo("assets/icons"), models: inRepo("assets/models"), loot: inRepo("assets/loot") };

const TYPES: Record<string, string> = {
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".json": "application/json; charset=utf-8",
  ".bin": "application/octet-stream",
};

/* ---------- serwer deweloperski ---------- */

function send(res: ServerResponse, file: string): void {
  res.setHeader("Content-Type", TYPES[extname(file).toLowerCase()]);
  res.setHeader("Cache-Control", "no-cache");
  res.end(readFileSync(file));
}

/** Podaje pliki z katalogu. Czego nie ma w TYPES (strony loot/*.html), tym zajmuje się Vite. */
function serveDir(root: string): Connect.SimpleHandleFunction | Connect.NextHandleFunction {
  return (req: Connect.IncomingMessage, res: ServerResponse, next: Connect.NextFunction): void => {
    const [path] = (req.url || "/").split("?");
    const file = normalize(join(root, decodeURIComponent(path)));
    if (!TYPES[extname(file).toLowerCase()]) {
      next();
      return;
    }
    const isInside = file.startsWith(root + sep);
    if (isInside && existsSync(file) && statSync(file).isFile()) {
      send(res, file);
      return;
    }
    res.statusCode = 404;
    res.end();
  };
}

/* ---------- build ---------- */

/** Z assets/loot do builda idzie tylko to, co czyta przeglądarka mapy: bez danych renderera, modeli i zdjęć miejsc (gigabajty). */
const LOOT_DIRS = ["data", "maps", "icons", "thumbs"];
const LOOT_DATA = /^data\/(?!emissive)(index|items|spots|encyclopedia|[A-Za-z]+(_\d+)?(\.floors|\.sections)?)\.json$/;
const isLootFile = (path: string): boolean => !path.startsWith("data/") || LOOT_DATA.test(path);

/** Pliki w katalogu jako ścieżki względne („48/arc-alloy.webp”); bez katalogu: pusto. Niedokończone (.part) odpadają. */
function filesIn(dir: string, prefix = ""): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return filesIn(path, `${prefix}${name}/`);
    return name.endsWith(".part") ? [] : [prefix + name];
  });
}

const lootFiles = (): string[] => LOOT_DIRS.flatMap(dir => filesIn(join(DIRS.loot, dir), `${dir}/`)).filter(isLootFile);

/** Co build kopiuje: ścieżka w dist/ i plik w repo. */
function copied(withLoot: boolean): [string, string][] {
  const from = (dir: keyof typeof DIRS, files: string[]): [string, string][] =>
    files.map(file => [`${dir}/${file}`, join(DIRS[dir], file)]);
  return [
    ["data.json", DATA],
    ...from("icons", filesIn(DIRS.icons)),
    ...from("models", filesIn(DIRS.models)),
    ...from("loot", withLoot ? lootFiles() : []),
  ];
}

/** Modele, które ma ten build: strona nie rysuje ramki ani nie pyta o plik, którego nie ma (shared/viewer/files.ts). */
const modelFiles = (): string[] =>
  filesIn(DIRS.models).filter(file => extname(file) === ".bin").map(file => basename(file, ".bin"));

/** withLoot: czy build zawiera pliki mapy łupu. Serwer deweloperski podaje je zawsze. */
export function assets(withLoot: boolean): Plugin {
  return {
    name: "arc-assets",
    config: () => ({ define: { "import.meta.env.MODEL_FILES": JSON.stringify(modelFiles()) } }),
    configureServer({ middlewares }) {
      middlewares.use("/data.json", (_req, res) => send(res, DATA));
      for (const [url, root] of Object.entries(DIRS)) middlewares.use(`/${url}`, serveDir(root));
    },
    generateBundle() {
      for (const [fileName, path] of copied(withLoot)) {
        this.emitFile({ type: "asset", fileName, source: readFileSync(path) });
      }
    },
  };
}
