// Rysuje graf otwartego przedmiotu.
import type { Box } from "../../../game/graph-layers";
import { layoutGraph, type GraphLayout } from "../../../game/graph-layout";
import { ITEM, itemGraph, type ItemGraph } from "../../../game/item-graph";
import { bestPaths, pathCmp } from "../../../game/sources";
import { $, $opt, esc } from "../../../shared/dom";
import { rarity, recipe, vis } from "../../../shared/items";
import { panZoom } from "../../../shared/pan-zoom/pan-zoom";
import { rarityShape } from "../../../shared/rarity";
import { curSourcePaths } from "../../../shared/recycling-paths";
import { G } from "../../../shared/settings/graph";
import { opt } from "../../../shared/settings/options";
import { V, idx } from "../../../shared/view";
import { directionCaptions, downCaption, levelCaptions } from "./captions";
import { arrowHeads, downEdges, sideEdges } from "./edges";
import { legend } from "./legend";
import { Selection } from "./selection";
import { nameWidth } from "./text-width";
import { LEGIBLE_K, startView, wholeGraph } from "./views";

/** Przy tylu krawędziach liczby sztuk widać od razu, przy większej liczbie dopiero na zaznaczonym łańcuchu. */
const FEW_EDGES = 24;

function node({ id, name, x, y, h, w }: Box): string {
  const isItem = id === ITEM;
  const mark = rarityShape(rarity(name), 4, "gd", `${isItem ? 17 : 15} ${h / 2}`);
  return `<g class="n${isItem ? " root" : ""}" data-id="${esc(id)}" transform="translate(${x} ${y})"><title>${esc(name)}</title>
    <rect class="box" width="${w}" height="${h}" rx="4"></rect>
    ${mark}
    <text x="${isItem ? 28 : 25}" y="${h / 2 + 4.5}">${esc(name)}</text></g>`;
}

const drawing = (layout: GraphLayout): string =>
  arrowHeads() + `<g id="vp">${levelCaptions(layout)}${sideEdges(layout)}`
  + (layout.down.length ? downEdges(layout) + downCaption(layout) : "")
  + `${directionCaptions(layout)}${layout.items.map(node).join("")}</g>`;

function currentGraph(): { graph: ItemGraph; sourceCount: number } {
  const sources = G.src ? bestPaths(curSourcePaths(), pathCmp(opt.sort)) : [];
  const graph = itemGraph({
    idx,
    item: V.cur,
    isShown: vis,
    recipeOf: recipe,
    depth: G.up,
    hasIngredients: G.craft,
    hasBreakdown: G.down,
    sources: sources.slice(0, G.src),
  });
  return { graph, sourceCount: sources.length };
}

/** Szerszy rząd pod przedmiotem nie zmieściłby się w czytelnej skali. */
const rowLimit = ({ clientWidth }: SVGSVGElement): number =>
  clientWidth ? (clientWidth - 40) / LEGIBLE_K : Infinity;

export function drawGraph(): void {
  const svg = $opt<SVGSVGElement>("#gsvg");
  if (!svg) return;
  const { graph, sourceCount } = currentGraph();
  const layout = layoutGraph(graph, nameWidth, rowLimit(svg));
  svg.innerHTML = drawing(layout);
  svg.classList.toggle("g-small", graph.edges.length <= FEW_EDGES);
  $("#glegend").innerHTML = legend(graph, layout, sourceCount);
  const selection = new Selection(svg, layout);
  const { dragging } = panZoom(svg, svg.querySelector<SVGGElement>("#vp")!, wholeGraph(layout), {
    start: startView(layout, svg.clientWidth, svg.clientHeight),
    legibleK: LEGIBLE_K,
    onTap: tapped => selection.select(tapped?.dataset.id ?? null),
  });
  selection.bind(dragging);
}
