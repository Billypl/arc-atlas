/*
 * Rozkład mapy przepisów: poziomy craftowania w kolumnach, a w nich przedmioty rozsunięte symulacją sił.
 * d3-force (tylko symulacja, z npm) to osobny kawałek paczki, wczytywany przy pierwszym otwarciu mapy.
 */
import type { Simulation, SimulationLinkDatum, SimulationNodeDatum } from "d3-force";
import { linksOf, type Links } from "../../../game/graph-walk";
import { recipeMap, type LinkKind, type MapItem, type MapLink } from "../../../game/recipe-map";
import { typeOf } from "../../../shared/items";
import { hidden } from "../../../shared/settings/hidden";
import { M } from "../../../shared/settings/map";
import { idx } from "../../../shared/view";
import { t } from "../texts";

type D3Force = typeof import("d3-force");

export interface MapNode extends MapItem, SimulationNodeDatum {
  /** promień kropki */
  r: number;
  x: number;
  y: number;
}

/** Symulacja zamienia nazwy na węzły, dlatego dostaje kopie powiązań. */
interface Spring extends SimulationLinkDatum<MapNode> {
  kind: LinkKind;
}

export interface MapLayout {
  nodes: Map<string, MapNode>;
  links: MapLink[];
  /** nazwy z największą liczbą połączeń: widać je też z daleka */
  big: Set<string>;
  /** same przepisy, bez recyklingu */
  chain: Links;
}

/** Odległość kolumn. */
export const COLUMN = 260;
const TICKS = 320;
const BIG = 28;
const SEED = 7;

let library: Promise<D3Force> | null = null;
let drawn: { key: string; layout: MapLayout } | null = null;

/** Błąd wczytania (np. stara wersja strony po wdrożeniu nowej) pozwala spróbować ponownie przy następnym otwarciu. */
export function loadForces(): Promise<D3Force> {
  library ??= import("d3-force").catch(() => {
    library = null;
    throw new Error(t("map.d3error"));
  });
  return library;
}

/** Zawsze te same liczby losowe, żeby mapa wyglądała tak samo przy każdym otwarciu. */
function steadyRandom(): () => number {
  let seed = SEED;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

function startNode(item: MapItem, random: () => number): MapNode {
  const x = item.tier * COLUMN + (random() - .5) * 120;
  const y = (random() - .5) * 900;
  return { ...item, r: 3.5 + Math.sqrt(item.links) * 1.5, x, y };
}

function simulation(d3: D3Force, nodes: MapNode[], links: MapLink[], random: () => number): Simulation<MapNode, Spring> {
  const springs = links.map(({ from, to, kind }): Spring => ({ source: from, target: to, kind }));
  const spring = d3.forceLink<MapNode, Spring>(springs).id(({ name }) => name).distance(70)
    .strength(({ kind }) => kind === "craft" ? 0.05 : 0.01);
  return d3.forceSimulation<MapNode, Spring>(nodes).randomSource(random)
    .force("link", spring)
    .force("charge", d3.forceManyBody().strength(-55).distanceMax(450))
    .force("x", d3.forceX<MapNode>(({ tier }) => tier * COLUMN).strength(0.35))
    .force("y", d3.forceY(0).strength(0.035))
    .force("collide", d3.forceCollide<MapNode>(({ r }) => r + 4))
    .stop();
}

function layout(d3: D3Force): MapLayout {
  const { items, links } = recipeMap(idx, name => !hidden.has(typeOf(name)), M.recycle);
  const random = steadyRandom();
  const nodes = items.map(item => startNode(item, random));
  simulation(d3, nodes, links, random).tick(TICKS);
  const busiest = [...nodes].sort((a, b) => b.links - a.links).slice(0, BIG);
  const names = nodes.map(({ name }) => name);
  return {
    nodes: new Map(nodes.map(node => [node.name, node])),
    links,
    big: new Set(busiest.map(({ name }) => name)),
    chain: linksOf(names, links.filter(({ kind }) => kind === "craft")),
  };
}

/** Symulacja trwa, więc rozkład zostaje do zmiany filtrów albo ustawień mapy. */
export function mapLayout(d3: D3Force): MapLayout {
  const key = [...hidden].sort().join("|") + "#" + M.recycle;
  if (drawn?.key !== key) drawn = { key, layout: layout(d3) };
  return drawn.layout;
}
