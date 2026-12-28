// Zakładka „Graf” przedmiotu: ustawienia i ramka, w której rysuje go draw.ts.
import { usesDepth } from "../../../game/item-graph";
import { help, moreOpts } from "../../../shared/disclosure";
import { $, $opt, esc } from "../../../shared/dom";
import { vis } from "../../../shared/items";
import { renderPanel } from "../../../shared/page";
import { bindRaid, raidToggle } from "../../../shared/raid-toggle";
import { options, selectBox } from "../../../shared/select";
import { G, saveGraph } from "../../../shared/settings/graph";
import { opt } from "../../../shared/settings/options";
import { V, idx } from "../../../shared/view";
import { EMPTY_CARD } from "../item-card";
import { t } from "../texts";
import { zoomKeys, zoomTools } from "../zoom-tools";
import { drawGraph } from "./draw";
import "../graph.css";

const DEFAULT_SOURCES = 8;
const SOURCE_COUNTS = [0, 5, DEFAULT_SOURCES, 15, 30];

function usesBox(): string {
  const full = usesDepth({ idx, item: V.cur, isShown: vis });
  const current = Math.min(G.up, full);
  const levels = Array.from({ length: full }, (_, i) => i + 1);
  const labelOf = (level: number): string => level === full ? t("graph.levelsAll", { n: level }) : String(level);
  const choices = [{ value: 0, label: t("graph.auto") }, ...levels.map(level => ({ value: level, label: labelOf(level) }))];
  return selectBox({
    id: "gup",
    label: t("graph.uses"),
    options: options(choices.map(choice => ({ ...choice, selected: choice.value === current }))),
    attributes: ' data-g="up"',
  });
}

function sourcesBox(): string {
  const labelOf = (count: number): string => count ? String(count) : t("graph.src.none");
  return selectBox({
    id: "gsrc",
    label: t("graph.src"),
    options: options(SOURCE_COUNTS.map(count => ({ value: count, label: labelOf(count), selected: count === G.src }))),
    attributes: ' data-g="src"',
  });
}

const checkbox = (id: string, isOn: boolean, label: string): string =>
  `<label class="ctl" for="${id}"><input type="checkbox" id="${id}" ${isOn ? "checked" : ""}> ${label}</label>`;

function more(): string {
  const raid = G.craft ? raidToggle([V.cur]) : "";
  const changed = [G.src !== DEFAULT_SOURCES, raid !== "" && opt.raid].filter(Boolean).length;
  return moreOpts("graph", changed, sourcesBox() + raid);
}

export function renderGraph(): string {
  const item = esc(V.cur);
  return `<div class="sec">
    <h2>${t("graph.title")}</h2>
    ${help("graph", t("graph.line", { item: `<b>${item}</b>` }), `<p>${t("graph.how", { item })}</p>`)}
    <div class="controls">
      ${usesBox()}
      ${checkbox("gcraft", G.craft, t("graph.craft"))}
      ${checkbox("gdown", G.down, t("graph.down"))}
      ${more()}
    </div>
    <div class="gwrap" id="gwrap">
      ${zoomTools()}
      ${EMPTY_CARD}
      <svg id="gsvg" role="img" tabindex="0" aria-label="${esc(t("graph.aria", { item: V.cur }))}" aria-describedby="gkeys"></svg>
      ${zoomKeys()}
    </div>
    <div class="legend" id="glegend"></div>
  </div>`;
}

/** Zapisuje ustawienie i rysuje kartę od nowa; fokus zostaje na tej samej kontrolce. */
function apply(id: string): void {
  saveGraph();
  renderPanel();
  $opt("#" + id)?.focus();
}

export function bindGraph(): void {
  for (const select of $("#panel").querySelectorAll<HTMLSelectElement>("select[data-g]")) {
    select.onchange = () => {
      G[select.dataset.g as "up" | "src"] = Number(select.value);
      apply(select.id);
    };
  }
  for (const [id, key] of [["gcraft", "craft"], ["gdown", "down"]] as const) {
    const box = $<HTMLInputElement>("#" + id);
    box.onchange = () => {
      G[key] = box.checked;
      apply(id);
    };
  }
  bindRaid();
  // nazwy mierzy się docelowym krojem
  void document.fonts.ready.then(drawGraph);
}
