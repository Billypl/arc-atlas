// Legenda pod grafem przedmiotu: co znaczą linie i czego graf nie pokazuje.
import type { GraphLayout } from "../../../game/graph-layout";
import type { ItemGraph } from "../../../game/item-graph";
import { esc } from "../../../shared/dom";
import { rarityLegend } from "../../../shared/rarity";
import { sortLabel } from "../../../shared/recycling-paths";
import { G } from "../../../shared/settings/graph";
import { opt } from "../../../shared/settings/options";
import { V } from "../../../shared/view";
import { t, tn } from "../texts";
import { isDown } from "./edges";

export const legendLine = (kind: string): string =>
  `<svg width="28" height="8" aria-hidden="true"><path class="e ${kind}" d="M0 4H28"></path></svg>`;

/** sourceCount: z ilu przedmiotów da się odzyskać ten; graf pokazuje najlepsze. */
export function legend(graph: ItemGraph, layout: GraphLayout, sourceCount: number): string {
  const down = layout.edges.filter(edge => isDown(layout, edge));
  const kinds = new Set(layout.edges.filter(edge => !isDown(layout, edge)).map(({ kind }) => kind));
  const notes: string[] = [];
  for (const kind of ["craft", "recycling", "salvaging"] as const) {
    if (kinds.has(kind)) notes.push(`${legendLine(kind)} ${t(`graph.legend.${kind}`)}`);
  }
  if (down.length) {
    notes.push(`${legendLine("recycling down")}${legendLine("salvaging down")} ${t("graph.legend.down", { item: esc(V.cur) })}`);
  }
  if (graph.fullDepth > graph.depth) notes.push(t("graph.legend.depth", { d: graph.depth, full: graph.fullDepth }));
  if (G.src && sourceCount > G.src) {
    notes.push(t("graph.legend.src", { n: G.src, total: sourceCount, sort: sortLabel(opt.sort) }));
  }
  notes.push(`${tn("graph.legend.items", graph.nodes.size)}, ${tn("graph.legend.links", graph.edges.length)}`);
  return rarityLegend() + notes.map(note => `<span>${note}</span>`).join("");
}
