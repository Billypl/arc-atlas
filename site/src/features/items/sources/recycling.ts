// Sekcja „Z recyklingu”: ustawienia, tabela i legenda.
import { SORT_KEYS, bestPaths, pathCmp, type SortKey, type SourcePath } from "../../../game/sources";
import { CAP, capBar, capped, help, moreOpts } from "../../../shared/disclosure";
import { $opt, esc } from "../../../shared/dom";
import { renderPanel } from "../../../shared/page";
import { curSourcePaths, sortLabel } from "../../../shared/recycling-paths";
import { opt, saveOpt } from "../../../shared/settings/options";
import { V } from "../../../shared/view";
import { t } from "../texts";
import { bindPathPopovers } from "./path-popover";
import { recyclingTable } from "./recycling-table";

const DEFAULT_DEPTH = 2;
const DEPTHS = [1, 2, 3];

/** Ścieżki według ustawień: wszystkie albo po jednej z przedmiotu, od najlepszej. */
function sortedPaths(): SourcePath[] {
  const compare = pathCmp(opt.sort);
  return opt.best ? bestPaths(curSourcePaths(), compare) : curSourcePaths().sort(compare);
}

const choice = (name: "sort" | "depth", value: string | number, label: string): string =>
  `<button data-opt="${name}" data-val="${value}" aria-pressed="${String(opt[name]) === String(value)}">${label}</button>`;

const kindButton = (kind: "recycling" | "salvaging"): string =>
  `<button data-flag="${kind}" aria-pressed="${opt[kind]}">${t(`src.kind.${kind}`)}</button>`;

const control = (label: string, buttons: string[]): string =>
  `<span class="ctl">${label} <span class="seg">${buttons.join("")}</span></span>`;

function controls(): string {
  const changed = [opt.depth !== DEFAULT_DEPTH, !opt.best].filter(Boolean).length;
  const steps = control(t("src.steps"), DEPTHS.map(depth => choice("depth", depth, String(depth))));
  const checkbox = `<input type="checkbox" id="best" ${opt.best ? "checked" : ""}>`;
  const bestOnly = `<label class="ctl" for="best">${checkbox} ${t("src.bestOnly")}</label>`;
  return `<div class="controls">
    ${control(t("src.kind"), [kindButton("recycling"), kindButton("salvaging")])}
    ${control(t("src.best"), SORT_KEYS.map(key => choice("sort", key, sortLabel(key))))}
    ${moreOpts("sources", changed, `${steps} ${bestOnly}`)}
  </div>`;
}

function emptyNote(): string {
  // włączenie reszty ustawień mogłoby coś znaleźć
  const hasMore = !opt.recycling || !opt.salvaging || opt.depth < DEPTHS.length;
  const text = t("src.none", { item: `<b>${esc(V.cur)}</b>` });
  return `<p class="empty">${text}${hasMore ? ` ${t("src.none.hint")}` : ""}</p>`;
}

function table(paths: SourcePath[]): string {
  if (!paths.length) return emptyNote();
  const best = Math.max(...paths.map(path => path[opt.sort] ?? 0), 0) || 1;
  const shown = capped("src", paths.length) ? paths.slice(0, CAP) : paths;
  return recyclingTable(shown, opt.sort, best) + capBar("src", paths.length);
}

function legend(): string {
  const notes = [
    `<span class="tg recycling">${t("tag.base")}</span> ${t("src.legend.base")}`,
    `<span class="tg salvaging">${t("tag.raid")}</span> ${t("src.legend.raid")}`,
    `<b>${t("th.val")}</b> ${t("src.legend.val")}`,
    `<b>${t("th.kg")}</b> ${t("src.legend.kg")}`,
  ];
  return `<div class="legend">${notes.map(note => `<span>${note}</span>`).join("")}</div>`;
}

/** count: z ilu różnych przedmiotów. */
export function recyclingSection(): { html: string; count: number } {
  const paths = sortedPaths();
  const item = `<b>${esc(V.cur)}</b>`;
  const html = `<div class="sec">
    <h3>${t("src.title")}</h3>
    ${help("sources", t("src.line", { item }), `<p>${t("src.how", { item })}</p>`)}
    <div class="blk">${controls()}${table(paths)}${legend()}</div>
  </div>`;
  return { html, count: new Set(paths.map(({ src }) => src)).size };
}

function apply(change: () => void): void {
  change();
  saveOpt();
  renderPanel();
}

export function bindRecycling(panel: HTMLElement): void {
  for (const button of panel.querySelectorAll<HTMLElement>("[data-flag]")) {
    const kind = button.dataset.flag as "recycling" | "salvaging";
    button.onclick = () => apply(() => {
      opt[kind] = !opt[kind];
    });
  }
  for (const button of panel.querySelectorAll<HTMLElement>("[data-opt]")) {
    const { opt: name, val } = button.dataset;
    button.onclick = () => apply(() => {
      if (name === "depth") opt.depth = Number(val);
      else opt.sort = val as SortKey;
    });
  }
  const best = $opt<HTMLInputElement>("#best");
  if (best) {
    best.onchange = () => apply(() => {
      opt.best = best.checked;
    });
  }
  bindPathPopovers(panel);
}
