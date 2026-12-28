// Rysuje mapę wszystkich przepisów.
import { $, esc } from "../../../shared/dom";
import { rarity } from "../../../shared/items";
import { panZoom, type BBox, type PanZoom } from "../../../shared/pan-zoom/pan-zoom";
import { rarityLegend, rarityShape } from "../../../shared/rarity";
import { hidden } from "../../../shared/settings/hidden";
import { M } from "../../../shared/settings/map";
import { V } from "../../../shared/view";
import { legendLine } from "../item/legend";
import { t, tn } from "../texts";
import { bindFind } from "./find";
import { Labels } from "./labels";
import { COLUMN, type MapLayout, type MapNode } from "./layout";
import { Selection } from "./selection";

/** Skala, w której widać nazwy (mapa ma kilkaset kropek). */
const LEGIBLE_K = 1.2;
const MAX_K = 6;

const px = (value: number): string => value.toFixed(1);

function tierName(tier: number): string {
  if (tier === -1) return t("map.tier.recycleOnly");
  return tier === 0 ? t("map.tier.raw") : t("map.tier.n", { n: tier });
}

const tiersOf = ({ nodes }: MapLayout): number[] =>
  [...new Set([...nodes.values()].map(({ tier }) => tier))].sort((a, b) => a - b);

const topOf = ({ nodes }: MapLayout): number => Math.min(...[...nodes.values()].map(({ y, r }) => y - r));

function lines({ links, nodes }: MapLayout): string {
  return links.map(({ from, to, kind }) => {
    const a = nodes.get(from)!;
    const b = nodes.get(to)!;
    const bend = (b.x - a.x) * 0.45;
    const path = `M${px(a.x)} ${px(a.y)}C${px(a.x + bend)} ${px(a.y)} ${px(b.x - bend)} ${px(b.y)} ${px(b.x)} ${px(b.y)}`;
    return `<path class="me ${kind}" data-a="${esc(from)}" data-b="${esc(to)}" d="${path}"></path>`;
  }).join("");
}

function dot({ name, x, y, r }: MapNode, isBig: boolean): string {
  return `<g class="mn${isBig ? " big" : ""}" data-id="${esc(name)}" transform="translate(${px(x)} ${px(y)})"><title>${esc(name)}</title>
    ${rarityShape(rarity(name), r)}<text x="${px(r + 4)}" y="4">${esc(name)}</text></g>`;
}

function drawing(layout: MapLayout): string {
  const y = topOf(layout) - 40;
  const captions = tiersOf(layout).map(tier =>
    `<text class="ghd mhd" x="${tier * COLUMN}" y="${y}" text-anchor="middle">${tierName(tier)}</text>`);
  const dots = [...layout.nodes.values()].map(node => dot(node, layout.big.has(node.name)));
  return `<g id="mvp">${captions.join("")}<g class="mlinks">${lines(layout)}</g><g class="mnodes">${dots.join("")}</g></g>`;
}

function legend(layout: MapLayout): string {
  const { nodes, links } = layout;
  const countIn = (tier: number): number => [...nodes.values()].filter(node => node.tier === tier).length;
  const counts = tiersOf(layout).map(tier => `${tierName(tier)}: ${countIn(tier)}`);
  const filtered = hidden.size ? `, ${t("map.hiddenCats", { list: [...hidden].map(esc).join(", ") })}` : "";
  const totals = `${tn("graph.legend.items", nodes.size)}, ${tn("graph.legend.links", links.length)}${filtered}`;
  const recycling = M.recycle ? `<span>${legendLine("recycling")} ${t("map.legend.recycling")}</span>` : "";
  return `${rarityLegend()}<span>${totals}</span><span>${counts.join(" · ")}</span>${recycling}`;
}

/* ---------- widoki ---------- */

function wholeMap(layout: MapLayout): BBox {
  const nodes = [...layout.nodes.values()];
  return {
    x0: Math.min(...nodes.map(({ x, r }) => x - r)) - 20,
    // miejsce na nazwy w ostatniej kolumnie
    x1: Math.max(...nodes.map(({ x, r }) => x + r)) + 140,
    y0: topOf(layout) - 60,
    y1: Math.max(...nodes.map(({ y, r }) => y + r)),
  };
}

/** Przedmiot i jego bezpośredni sąsiedzi; undefined, gdy nie ma go na mapie. */
function around({ nodes, chain }: MapLayout, name: string): BBox | undefined {
  if (!nodes.has(name)) return undefined;
  const ring = [name, ...chain.before.get(name)!, ...chain.after.get(name)!].map(near => nodes.get(near)!);
  const xs = ring.map(({ x }) => x);
  const ys = ring.map(({ y }) => y);
  return { x0: Math.min(...xs) - 40, x1: Math.max(...xs) + 160, y0: Math.min(...ys) - 30, y1: Math.max(...ys) + 30 };
}

export function drawMap(svg: SVGSVGElement, layout: MapLayout): void {
  const current = V.cur;
  svg.innerHTML = drawing(layout);
  const dots = new Map([...svg.querySelectorAll<SVGGElement>(".mn")].map(node => [node.dataset.id!, node]));
  const selection = new Selection(svg, layout, dots, () => labels.refresh());
  const labels: Labels = new Labels(svg, layout, dots, () => selection.marked(), () => zoom.T);
  const pin = (name: string): void => {
    labels.raise(name);
    selection.setPin(name);
  };
  const zoom: PanZoom = panZoom(svg, svg.querySelector<SVGGElement>("#mvp")!, wholeMap(layout), {
    sel: ".mn",
    maxK: MAX_K,
    start: around(layout, current),
    legibleK: LEGIBLE_K,
    onZoom: scale => {
      svg.style.setProperty("--k", scale.toFixed(3));
      labels.refresh();
    },
    onTap: tapped => tapped ? pin(tapped.dataset.id!) : selection.setPin(null),
  });
  const locate = (name: string): void => {
    pin(name);
    zoom.show(around(layout, name)!, LEGIBLE_K);
  };
  selection.bind();
  bindFind([...layout.nodes.keys()], locate);
  const showCurrent = $("#mcur");
  showCurrent.hidden = !layout.nodes.has(current);
  showCurrent.onclick = () => locate(current);
  labels.raise(current);
  selection.paint();
  $("#mlegend").innerHTML = legend(layout);
}

