/* ---------- graph ---------- */
import { breakdownOutputs, pathCmp, type SourcePath } from "../game/sources";
import type { RecycleType } from "../game/types";
import { push, slug } from "../game/names";
import { t, tn } from "../i18n";
import { G, opt, saveGraph } from "../state/options";
import { go, renderPanel } from "../shared/page";
import { $, $opt, desc, esc, fmt, help, moreOpts, rarity, rarityDot, rarityLegend, rarityShape, recipe, vis } from "../shared/common";
import { panZoom } from "./panzoom";
import { curSourcePaths, sortLabel } from "./sources";
import { V, idx } from "../shared/view";
import { raidToggle, bindRaid } from "./raid";
import { icon } from "../shared/icons";

type Side = "c" | "l" | "r" | "d";
type EdgeKind = "craft" | RecycleType;
interface GNode {
  id: string;
  name: string;
  side?: Side;
  level: number;
  ord: number;
  bc: number;
  x: number;
  y: number;
  w: number;
  h: number;
  dummy: boolean;
}
interface GEdge {
  from: string;
  to: string;
  kind: EdgeKind;
  qty: number;
  via: string[];
  y1: number;
  y2: number;
  i: number;
  lx: number;
  ly: number;
}
interface Graph { nodes: Map<string, GNode>; edges: GEdge[]; D: number; full: number; srcN: number }

const NODE_H = 28, VGAP = 10, CGAP = 96;
// Gałąź w dół (co daje rozłożenie): rząd pod przedmiotem, odstęp od niego i minimalny rozstaw węzłów,
// żeby etykiety „BASE ×3” / „RAID ×2” sąsiednich węzłów się nie stykały.
const DGAP = 64, DSLOT = 112, DHG = 24;
// Wąski kontener (telefon): rząd nie mieści się w skali czytelnej, więc łamie się zygzakiem na dwa rzędy.
// Co drugi wynik schodzi niżej, w lukę między wynikami górnego rzędu, a jego krawędź biegnie przez tę lukę
// (DLANE: odstęp toru od slotu sąsiada, DROW: odstęp rzędów, mieszczący etykiety dolnego rzędu).
const DLANE = 20, DROW = 40;
/** Skala startowa, poniżej której napisy przestają być czytelne (panZoom legibleK). */
const LEGIBLE_K = 0.8;
let measureCtx: CanvasRenderingContext2D | null = null;
function textW(s: string, root: boolean): number {
  measureCtx = measureCtx || document.createElement("canvas").getContext("2d")!;
  // te same kroje co w CSS (.n text, .n.root text): Archivo, zwykła szerokość
  measureCtx.font = root ? "800 14px Archivo, sans-serif" : "500 13px Archivo, sans-serif";
  return Math.ceil(measureCtx.measureText(s).width);
}
/** Szerokość podpisu .ghd (10px, wersaliki, odstęp .1em między literami). */
function capW(s: string): number {
  measureCtx = measureCtx || document.createElement("canvas").getContext("2d")!;
  measureCtx.font = "650 10px Archivo, sans-serif";
  return Math.ceil(measureCtx.measureText(s.toUpperCase()).width + s.length * 1);
}
function upNodes(D: number): Set<string> {
  const seen = new Set([V.cur]); let frontier = [V.cur];
  for (let d = 1; d <= D && frontier.length; d++) {
    const next: string[] = [];
    for (const n of frontier) for (const r of idx.byIn.get(n) || []) if (!seen.has(r.out) && vis(r.out)) { seen.add(r.out); next.push(r.out); }
    frontier = next;
  }
  return seen;
}
function maxUpDepth(): number { let d = 0, prev = 1; while (d < 12) { const s = upNodes(d + 1).size; if (s === prev) break; prev = s; d++; } return d; }
const blank = (id: string, name: string): GNode => ({ id, name, level: 0, ord: 0, bc: 0, x: 0, y: 0, w: 0, h: 0, dummy: false });
function buildGraph(): Graph {
  const cur = V.cur;
  const nodes = new Map<string, GNode>(), edges = new Map<string, GEdge>();
  const node = (id: string, name: string, side: Side) => { if (!nodes.has(id)) nodes.set(id, { ...blank(id, name), side }); return id; };
  const edge = (from: string, to: string, kind: EdgeKind, qty: number) => { const k = `${from}>${to}>${kind}`; if (!edges.has(k)) edges.set(k, { from, to, kind, qty, via: [], y1: 0, y2: 0, i: 0, lx: 0, ly: 0 }); };
  node("C", cur, "c");
  // right: uses
  const full = maxUpDepth();
  let D = G.up || 0;
  if (!D) { D = 1; for (let d = 1; d <= full; d++) { if (upNodes(d).size <= 70) D = d; else break; } }
  D = Math.min(D, full);
  const inc = full ? upNodes(D) : new Set([cur]);
  const rid = (n: string) => n === cur ? "C" : "R:" + n;
  for (const n of inc) {
    if (n !== cur) node(rid(n), n, "r");
    for (const r of idx.byIn.get(n) || []) if (inc.has(r.out) && r.out !== cur) {
      node(rid(r.out), r.out, "r");
      edge(rid(n), rid(r.out), "craft", r.in.find(x => x[0] === n)![1] / r.qty);
    }
  }
  // left: crafting ingredients
  const lid = (n: string) => n === cur ? "C" : "L:" + n;
  if (G.craft) {
    const rec = (item: string, path: Set<string>, d: number) => {
      const r = recipe(item);
      if (r) for (const [m, q] of r.in) {
        if (path.has(m) || !vis(m)) continue;
        node(lid(m), m, "l"); edge(lid(m), lid(item), "craft", q / r.qty);
        if (d < 3) rec(m, new Set([...path, m]), d + 1);
      }
    };
    rec(cur, new Set([cur]), 1);
  }
  // left: best recycling paths
  let srcN = 0;
  if (G.src) {
    const cmp = pathCmp(opt.sort), best = new Map<string, SourcePath>();
    for (const p of curSourcePaths()) { const o = best.get(p.src); if (!o || cmp(p, o) < 0) best.set(p.src, p); }
    const top = [...best.values()].sort(cmp).slice(0, G.src);
    srcN = best.size;
    for (const p of top) for (const s of p.steps) {
      node(lid(s.from), s.from, "l"); if (s.to !== cur) node(lid(s.to), s.to, "l");
      edge(lid(s.from), lid(s.to), s.type, s.qty);
    }
  }
  // down: what breaking the item down gives (one step); one node per output, one edge per kind
  if (G.down) for (const o of breakdownOutputs(idx, cur, { recycling: true, salvaging: true }, vis)) {
    const id = node("D:" + o.item, o.item, "d");
    for (const k of ["recycling", "salvaging"] as const) if (o[k]) edge("C", id, k, o[k]!);
  }
  return { nodes, edges: [...edges.values()], D, full, srcN };
}
const isDown = (g: Graph, e: GEdge): boolean => g.nodes.get(e.to)!.side === "d";
function layoutGraph(g: Graph, maxRowW: number) {
  const preds = new Map<string, string[]>(), succs = new Map<string, string[]>();
  for (const n of g.nodes.keys()) { preds.set(n, []); succs.set(n, []); }
  for (const e of g.edges) { succs.get(e.from)!.push(e.to); preds.get(e.to)!.push(e.from); }
  // longest-path layering, cycle-safe
  const memo = new Map<string, number>();
  const depth = (id: string, nb: Map<string, string[]>, seen = new Set<string>()): number => {
    if (id === "C") return 0;
    const k = id; if (memo.has(k)) return memo.get(k)!;
    seen.add(id); let best = 1;
    for (const p of nb.get(id)!) if (!seen.has(p) && (p === "C" || g.nodes.get(p)!.side === g.nodes.get(id)!.side)) best = Math.max(best, depth(p, nb, seen) + 1);
    seen.delete(id); memo.set(k, best); return best;
  };
  // the down row is placed by hand under the item, outside the column layering
  const downs = [...g.nodes.values()].filter(n => n.side === "d");
  for (const n of g.nodes.values()) n.level = n.side === "c" || n.side === "d" ? 0 : n.side === "r" ? depth(n.id, preds) : -depth(n.id, succs);
  // A long edge (skipping columns) gets an invisible waypoint in every column it crosses. Waypoints are ordered
  // together with the boxes, so the edge gets its own lane between them instead of running through them.
  const all = new Map([...g.nodes].filter(([, n]) => n.side !== "d")), lp = new Map<string, string[]>(), ls = new Map<string, string[]>();
  for (const id of all.keys()) { lp.set(id, []); ls.set(id, []); }
  const join = (a: string, b: string) => { ls.get(a)!.push(b); lp.get(b)!.push(a); };
  for (const e of g.edges) {
    if (isDown(g, e)) continue;
    const a = g.nodes.get(e.from)!, b = g.nodes.get(e.to)!;
    let prev = e.from; e.via = [];
    for (let l = a.level + 1; l < b.level; l++) {
      const id = `V:${e.from}>${e.to}>${e.kind}@${l}`;
      all.set(id, { ...blank(id, a.name), level: l, dummy: true }); lp.set(id, []); ls.set(id, []);
      join(prev, id); e.via.push(id); prev = id;
    }
    join(prev, e.to);
  }
  const layers = new Map<number, GNode[]>();
  for (const n of all.values()) push(layers, n.level, n);
  const lv = [...layers.keys()].sort((a, b) => a - b);
  for (const l of lv) layers.get(l)!.sort((a, b) => a.name.localeCompare(b.name) || (+a.dummy - +b.dummy)).forEach((n, i) => n.ord = i);
  const pos = (n: GNode) => n.ord - (layers.get(n.level)!.length - 1) / 2;
  const sweep = (order: number[]) => {
    for (const l of order) {
      if (l === 0) continue;
      const L = layers.get(l)!;
      for (const n of L) {
        const nb = [...lp.get(n.id)!, ...ls.get(n.id)!].map(id => all.get(id)!).filter(m => m.level !== l);
        n.bc = nb.length ? nb.reduce((s, m) => s + pos(m), 0) / nb.length : pos(n);
      }
      L.sort((a, b) => a.bc - b.bc).forEach((n, i) => n.ord = i);
    }
  };
  const right = lv.filter(l => l > 0), left = lv.filter(l => l < 0).reverse();
  for (let i = 0; i < 8; i++) { sweep(i % 2 ? [...right].reverse() : right); sweep(i % 2 ? [...left].reverse() : left); }
  // coordinates
  const colW = new Map<number, number>();
  for (const l of lv) colW.set(l, Math.max(0, ...layers.get(l)!.filter(n => !n.dummy).map(n => (n.w = textW(n.name, l === 0) + (l === 0 ? 40 : 34)))));
  for (const n of downs) n.w = textW(n.name, false) + 34;
  const slotW = (n: GNode) => Math.max(n.w, DSLOT);
  // x of each down node relative to the row's left edge, y as 0 (first row) or 1 (second row)
  const dpos: [number, number][] = [];
  let rowW = downs.reduce((s, n) => s + slotW(n), 0) + DHG * Math.max(0, downs.length - 1);
  if (rowW <= maxRowW || downs.length < 2) {
    let dx = 0;
    for (const n of downs) { const sw = slotW(n); dpos.push([dx + (sw - n.w) / 2, 0]); dx += sw + DHG; }
  } else {
    // zigzag: even outputs on the first row, odd ones below, each centred on a lane past the previous first-row slot
    let curA = 0, curB = 0, lane = -Infinity;
    downs.forEach((n, i) => {
      if (i % 2 === 0) { const x = Math.max(curA, lane + DLANE); const sw = slotW(n); dpos.push([x + (sw - n.w) / 2, 0]); curA = x + sw; }
      else { lane = Math.max(curA + DLANE, curB + n.w / 2); dpos.push([lane - n.w / 2, 1]); curB = lane + n.w / 2 + DHG; curA = lane + DLANE; }
    });
    const x0 = Math.min(...dpos.map(([x]) => x));
    dpos.forEach(p => p[0] -= x0);
    rowW = Math.max(...downs.map((n, i) => dpos[i][0] + n.w));
  }
  // a down row wider than the item pushes the first column on each side out, so the row never sits under a column
  const extra = Math.max(0, rowW / 2 - (colW.get(0)! / 2 + CGAP - 24));
  const colX = new Map([[0, -colW.get(0)! / 2]]);
  let x = colX.get(0)! + colW.get(0)!;
  for (const [i, l] of right.entries()) { x += CGAP + (i ? 0 : extra); colX.set(l, x); x += colW.get(l)!; }
  x = colX.get(0)!;
  for (const [i, l] of left.entries()) { x -= CGAP + (i ? 0 : extra) + colW.get(l)!; colX.set(l, x); }
  const LANE = 12;
  for (const l of lv) {
    const L = layers.get(l)!, W = colW.get(l)!;
    for (const n of L) {
      if (n.dummy) { n.x = colX.get(l)!; n.w = W; n.h = 0; continue; }
      n.w = l === 0 ? W : n.w;
      n.x = l < 0 ? colX.get(l)! + W - n.w : colX.get(l)!;
      n.h = l === 0 ? 36 : NODE_H;
    }
    // boxes take a full slot, waypoints only a narrow lane
    const slot = (n: GNode) => n.dummy ? LANE : n.h + VGAP;
    let y = -L.reduce((s, n) => s + slot(n), 0) / 2;
    for (const n of L) { n.y = n.dummy ? y + LANE / 2 : y + VGAP / 2; y += slot(n); }
  }
  const C = g.nodes.get("C")!;
  const dx = C.x + C.w / 2 - rowW / 2;
  downs.forEach((n, i) => {
    n.x = dx + dpos[i][0]; n.y = C.y + C.h + DGAP + dpos[i][1] * (NODE_H + DROW); n.h = NODE_H;
    all.set(n.id, n);
  });
  const tops = new Map(lv.map(l => [l, Math.min(...layers.get(l)!.map(n => n.y))]));
  return { preds, succs, layers, lv, colX, colW, tops, all, downs };
}
/** Lista wyboru w kontrolkach (liczby poziomów, źródeł): jedna kontrolka zamiast rzędu przycisków. */
export const pick = (attr: string, id: string, label: string, cur: number, vals: [number, string][]): string =>
  `<label class="ctl" for="${id}">${label} <span class="selw"><select class="field" id="${id}" ${attr}>${vals.map(([v, l]) => `<option value="${v}"${v === cur ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>${icon("chevron", 12, "cv")}</span></label>`;

export function renderGraphShell(): string {
  const full = maxUpDepth();
  const ups: [number, string][] = [[0, t("graph.auto")], ...Array.from({ length: full }, (_, i): [number, string] => [i + 1, i + 1 === full ? t("graph.levelsAll", { n: i + 1 }) : String(i + 1)])];
  const raid = G.craft ? raidToggle([V.cur]) : "";
  const more = moreOpts("graph", (G.src !== 8 ? 1 : 0) + (raid && opt.raid ? 1 : 0),
    `${pick('data-g="src"', "gsrc", t("graph.src"), G.src, [0, 5, 8, 15, 30].map((n): [number, string] => [n, n ? String(n) : t("graph.src.none")]))}${raid}`);
  return `<div class="sec">
    <h2>${t("graph.title")}</h2>
    ${help("graph", t("graph.line", { item: `<b>${esc(V.cur)}</b>` }), `<p>${t("graph.how", { item: esc(V.cur) })}</p>`)}
    <div class="controls">
      ${pick('data-g="up"', "gup", t("graph.uses"), Math.min(G.up, full), ups)}
      <label class="ctl" for="gcraft"><input type="checkbox" id="gcraft" ${G.craft ? "checked" : ""}> ${t("graph.craft")}</label>
      <label class="ctl" for="gdown"><input type="checkbox" id="gdown" ${G.down ? "checked" : ""}> ${t("graph.down")}</label>
      ${more}
    </div>
    <div class="gwrap" id="gwrap">
      ${zoomTools()}
      <div class="minfo" id="minfo" hidden></div>
      <svg id="gsvg" role="img" tabindex="0" aria-label="${esc(t("graph.aria", { item: V.cur }))}" aria-describedby="gkeys"></svg>
      <p class="gkeys" id="gkeys">${t("zoom.keys")}</p>
    </div>
    <div class="legend" id="glegend"></div>
  </div>`;
}
export const zoomTools = (): string => `<div class="gtools" role="group" aria-label="${esc(t("zoom.aria"))}"><button class="btn ico" id="gzi" aria-label="${esc(t("zoom.in"))}" title="${esc(t("zoom.in"))}">${icon("plus", 16)}</button><button class="btn ico" id="gzo" aria-label="${esc(t("zoom.out"))}" title="${esc(t("zoom.out"))}">${icon("minus", 16)}</button><button class="btn ico" id="gfit" aria-label="${esc(t("zoom.fit"))}" title="${esc(t("zoom.fit"))}">${icon("fit", 16)}</button></div>`;
export function bindGraph(): void {
  $("#panel").querySelectorAll<HTMLSelectElement>("select[data-g]").forEach(sl => sl.onchange = () => { G[sl.dataset.g as "up" | "src"] = +sl.value; saveGraph(); renderPanel(); $opt<HTMLElement>("#" + sl.id)?.focus(); });
  $<HTMLInputElement>("#gcraft").onchange = e => { G.craft = (e.target as HTMLInputElement).checked; saveGraph(); renderPanel(); $opt<HTMLElement>("#gcraft")?.focus(); };
  $<HTMLInputElement>("#gdown").onchange = e => { G.down = (e.target as HTMLInputElement).checked; saveGraph(); renderPanel(); $opt<HTMLElement>("#gdown")?.focus(); };
  bindRaid();
  (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(drawGraph);
}
const legendLine = (kind: string) => `<svg width="28" height="8" aria-hidden="true"><path class="e ${kind}" d="M0 4H28"></path></svg>`;
function drawGraph(): void {
  const svg = $opt<SVGSVGElement>("#gsvg"); if (!svg) return;
  const g = buildGraph(), L = layoutGraph(g, svg.clientWidth ? (svg.clientWidth - 40) / LEGIBLE_K : Infinity);
  const nodes = [...g.nodes.values()];
  let s = `<defs>${["craft", "recycling", "salvaging"].map(k => `<marker id="mk-${k}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path class="mk-${k}" d="M0 1L9 5L0 9z"></path></marker>`).join("")}</defs><g id="vp">`;
  for (const l of L.lv) if (l !== 0) {
    const x = L.colX.get(l)! + (l < 0 ? L.colW.get(l)! : 0);
    s += `<text class="ghd" x="${x}" y="${L.tops.get(l)! - 12}" text-anchor="${l < 0 ? "end" : "start"}">${l < 0 ? t("graph.stepBack", { n: -l }) : t("graph.level", { n: l })}</text>`;
  }
  const A = L.all, cy = (n: GNode) => n.y + n.h / 2;
  const side = g.edges.filter(e => !isDown(g, e)), downE = g.edges.filter(e => isDown(g, e));
  const ins = new Map<string, GEdge[]>(), outs = new Map<string, GEdge[]>();
  for (const e of side) { push(outs, e.from, e); push(ins, e.to, e); }
  const first = (e: GEdge) => A.get(e.via.length ? e.via[0] : e.to)!, last = (e: GEdge) => A.get(e.via.length ? e.via[e.via.length - 1] : e.from)!;
  // ports: edges leaving or entering one box are spread over its height (in the order of where they go),
  // so they neither start from one point nor stack their arrowheads
  const spread = (n: GNode, list: GEdge[], other: (e: GEdge) => GNode, key: "y1" | "y2") => {
    list.sort((p, q) => cy(other(p)) - cy(other(q)));
    const k = list.length, span = Math.min(n.h - 10, (k - 1) * 6);
    list.forEach((e, i) => e[key] = cy(n) + (k > 1 ? span * (i / (k - 1) - .5) : 0));
  };
  for (const [id, list] of outs) spread(g.nodes.get(id)!, list, first, "y1");
  for (const [id, list] of ins) spread(g.nodes.get(id)!, list, last, "y2");
  const curve = (x1: number, y1: number, x2: number, y2: number) => { const dx = Math.max(30, (x2 - x1) / 2); return `C${x1 + dx} ${y1} ${x2 - dx} ${y2} ${x2} ${y2}`; };
  g.edges.forEach((e, i) => {
    if (isDown(g, e)) return;
    const a = g.nodes.get(e.from)!, b = g.nodes.get(e.to)!;
    let x = a.x + a.w, y = e.y1, d = `M${x} ${y}`;
    for (const v of e.via.map(id => A.get(id)!)) { d += curve(x, y, v.x, v.y) + `L${v.x + v.w} ${v.y}`; x = v.x + v.w; y = v.y; }
    const x2 = b.x - 2, y2 = e.y2;
    d += curve(x, y, x2, y2);
    e.i = i; e.lx = (x + x2) / 2; e.ly = (y + y2) / 2;
    s += `<path class="e ${e.kind}" data-e="${i}" d="${d}" marker-end="url(#mk-${e.kind})"></path>`;
  });
  side.forEach(e => { s += `<text class="elab" data-e="${e.i}" x="${e.lx}" y="${e.ly + 4}" text-anchor="middle">${fmt(e.qty)}×</text>`; });
  // Down: dashed edges from the bottom of the item to each output, base (recycling) and raid (salvaging) side by side
  // into one box; the tag-style label sits beside the arrow: BASE on the left of its line, RAID on the right.
  if (downE.length) {
    const C = g.nodes.get("C")!, cc = C.x + C.w / 2, k = downE.length, span = Math.min(C.w - 24, (k - 1) * 14);
    const B = (e: GEdge) => g.nodes.get(e.to)!, base = (e: GEdge) => e.kind === "recycling";
    downE.sort((p, q) => (B(p).x - B(q).x) || (+base(q) - +base(p)));
    downE.forEach((e, j) => {
      const b = B(e), pair = downE.some(f => f !== e && f.to === e.to), sgn = base(e) ? -1 : 1;
      const x1 = cc + (k > 1 ? span * (j / (k - 1) - .5) : 0), y1 = C.y + C.h, x2 = b.x + b.w / 2 + (pair ? 7 * sgn : 0), y2 = b.y - 2, m = (y2 - y1) / 2;
      e.i = g.edges.indexOf(e);
      s += `<path class="e ${e.kind} down" data-e="${e.i}" d="M${x1} ${y1}C${x1} ${y1 + m} ${x2} ${y2 - m} ${x2} ${y2}" marker-end="url(#mk-${e.kind})"></path>`;
      s += `<text class="dlab ${e.kind}" data-e="${e.i}" x="${x2 + 11 * sgn}" y="${b.y - 8}" text-anchor="${base(e) ? "end" : "start"}">${esc(t(base(e) ? "tag.base" : "tag.raid").toUpperCase())} ×${fmt(e.qty)}</text>`;
    });
    const bot = Math.max(...L.downs.map(n => n.y + n.h));
    s += `<text class="ghd" x="${cc}" y="${bot + 22}" text-anchor="middle">${t("graph.downHead")}</text>`;
  }
  // Above the item: which way each side reads. Both captions start at the item's centre and run outward, each with
  // its arrow at the outer end, so they never overlap however short the item's name is.
  {
    const C = g.nodes.get("C")!, y = C.y - 12, cc = C.x + C.w / 2, has = (sd: Side) => [...g.nodes.values()].some(n => n.side === sd);
    const one = has("l") && has("r") ? 8 : 0;
    if (has("l")) {
      const tx = one ? cc - one : cc + capW(t("graph.fromHead")) / 2 + 13, ax = tx - capW(t("graph.fromHead")) - 5;
      s += `<rect class="gbk" x="${ax - 26}" y="${y - 13}" width="${tx - ax + 32}" height="18" rx="3"></rect><path class="gar" d="M${ax} ${y - 3.5}h-18m5 -4l-5 4l5 4"></path><text class="ghd" x="${tx}" y="${y}" text-anchor="end">${t("graph.fromHead")}</text>`;
    }
    if (has("r")) {
      const tx = one ? cc + one : cc - capW(t("graph.intoHead")) / 2 - 13, ax = tx + capW(t("graph.intoHead")) + 5;
      s += `<rect class="gbk" x="${tx - 6}" y="${y - 13}" width="${ax - tx + 32}" height="18" rx="3"></rect><path class="gar" d="M${ax} ${y - 3.5}h18m-5 -4l5 4l-5 4"></path><text class="ghd" x="${tx}" y="${y}" text-anchor="start">${t("graph.intoHead")}</text>`;
    }
  }
  for (const n of nodes) {
    const root = n.side === "c";
    s += `<g class="n${root ? " root" : ""}" data-id="${esc(n.id)}" transform="translate(${n.x} ${n.y})"><title>${esc(n.name)}</title>
      <rect class="box" width="${n.w}" height="${n.h}" rx="4"></rect>
      ${rarityShape(rarity(n.name), 4, "gd", `${root ? 17 : 15} ${n.h / 2}`)}
      <text x="${root ? 28 : 25}" y="${n.h / 2 + 4.5}">${esc(n.name)}</text></g>`;
  }
  svg.innerHTML = s + "</g>";
  svg.classList.toggle("g-small", g.edges.length <= 24);
  const vp = svg.querySelector<SVGGElement>("#vp")!;

  // legend + notes
  const kinds = new Set(side.map(e => e.kind));
  const notes: string[] = [];
  if (kinds.has("craft")) notes.push(`<span>${legendLine("craft")} ${t("graph.legend.craft")}</span>`);
  if (kinds.has("recycling")) notes.push(`<span>${legendLine("recycling")} ${t("graph.legend.recycling")}</span>`);
  if (kinds.has("salvaging")) notes.push(`<span>${legendLine("salvaging")} ${t("graph.legend.salvaging")}</span>`);
  if (downE.length) notes.push(`<span>${legendLine("recycling down")}${legendLine("salvaging down")} ${t("graph.legend.down", { item: esc(V.cur) })}</span>`);
  if (g.full > g.D) notes.push(`<span>${t("graph.legend.depth", { d: g.D, full: g.full })}</span>`);
  if (G.src && g.srcN > G.src) notes.push(`<span>${t("graph.legend.src", { n: G.src, total: g.srcN, sort: sortLabel(opt.sort) })}</span>`);
  notes.push(`<span>${tn("graph.legend.items", nodes.length)}, ${tn("graph.legend.links", g.edges.length)}</span>`);
  $("#glegend").innerHTML = rarityLegend() + notes.join("");

  const ext = [...L.all.values()];
  const bb = { x0: Math.min(...nodes.map(n => n.x)), x1: Math.max(...nodes.map(n => n.x + n.w)), y0: Math.min(...ext.map(n => n.y)) - 30, y1: Math.max(...ext.map(n => n.y + n.h)) + (downE.length ? 30 : 0) };
  // Start: przedmiot i jego pierwszy krąg (bezpośrednie składniki i zastosowania) w czytelnej skali;
  // „dopasuj” pokazuje cały graf.
  const ring = nodes.filter(n => Math.abs(n.level) <= 1);
  const ringBox = { x0: Math.min(...ring.map(n => n.x)) - 20, x1: Math.max(...ring.map(n => n.x + n.w)) + 20, y0: Math.min(...ring.map(n => n.y)) - 34, y1: Math.max(...ring.map(n => n.y + n.h)) + (downE.length ? 30 : 10) };
  // Wąski widok: gdy w skali startowej krąg się nie mieści i ucina wiersz „rozkłada się na”, start
  // wyśrodkowuje się w poziomie na przedmiocie i tym wierszu (pionowo bez zmian).
  if (L.downs.length) {
    const W = svg.clientWidth, H = svg.clientHeight, C = g.nodes.get("C")!;
    const k = Math.min(1.25, Math.max(LEGIBLE_K, Math.min((W - 40) / (ringBox.x1 - ringBox.x0), (H - 60) / (ringBox.y1 - ringBox.y0))));
    const dx0 = Math.min(C.x, ...L.downs.map(n => n.x)) - 20, dx1 = Math.max(C.x + C.w, ...L.downs.map(n => n.x + n.w)) + 20;
    const cx = (ringBox.x0 + ringBox.x1) / 2, half = W / 2 / k;
    if (dx0 < cx - half || dx1 > cx + half) { const m = (dx0 + dx1) / 2, hw = Math.max((dx1 - dx0) / 2, half); ringBox.x0 = m - hw; ringBox.x1 = m + hw; }
  }
  let sel: string | null = null, hover: string | null = null;
  const pz = panZoom(svg, vp, bb, {
    start: ringBox, legibleK: LEGIBLE_K,
    onTap: el => { sel = el ? el.dataset.id! : null; paint(); },
  });
  const drag = () => pz.dragging();

  // Zaznaczenie (klik / dotyk) pokazuje łańcuch przedmiotu i kartę z „Otwórz”; najechanie myszą to tylko podgląd,
  // gdy nic nie jest zaznaczone.
  const reach = (start: string, nb: Map<string, string[]>) => { const seen = new Set([start]), st = [start]; while (st.length) for (const m of nb.get(st.pop()!)!) if (!seen.has(m)) { seen.add(m); st.push(m); } return seen; };
  const hl = (id: string) => {
    const up = reach(id, L.preds), down = reach(id, L.succs);
    const on = new Set([...up, ...down]);
    svg.classList.add("dim");
    svg.querySelectorAll<SVGGElement>(".n").forEach(el => { el.classList.toggle("hl", on.has(el.dataset.id!)); el.classList.toggle("sel", el.dataset.id === sel); });
    g.edges.forEach(e => {
      const yes = (up.has(e.from) && up.has(e.to)) || (down.has(e.from) && down.has(e.to));
      svg.querySelectorAll(`[data-e="${e.i}"]`).forEach(el => el.classList.toggle("hl", yes));
    });
  };
  const clear = () => { svg.classList.remove("dim"); svg.querySelectorAll(".hl, .sel").forEach(el => el.classList.remove("hl", "sel")); };
  // Karta liczy z danych, nie z tego, co mieści się w grafie: składniki przepisu i wszystko, do czego trafia.
  const info = (id: string | null) => {
    const box = $("#minfo");
    if (!id) { box.hidden = true; return; }
    const n = g.nodes.get(id)!.name, it = idx.ITEMS[n] || {}, r = recipe(n);
    const chain = { up: r ? r.in.filter(([m]) => vis(m)).length : 0, down: desc(n).size };
    box.innerHTML = `<div class="mi-n">${rarityDot(n)}<b>${esc(n)}</b></div>
      <div class="mi-f">${esc(it.type || t("filters.other"))}${it.rarity ? ` · ${esc(it.rarity)}` : ""}</div>
      <div class="mi-f">${t("map.info.from", { n: chain.up })} · ${t("map.info.to", { n: chain.down })}</div>
      ${id === "C" ? `<div class="mi-f">${t("map.info.current")}</div>` : `<button class="btn sm" id="mopen">${t("map.info.open", { item: esc(n) })}${icon("arrow", 12)}</button>`}
      <button class="btn sm ghost ico mi-x" id="mclose" aria-label="${esc(t("graph.clear"))}">${icon("close", 14)}</button>`;
    box.hidden = false;
    const o = $opt("#mopen"); if (o) o.onclick = () => go(slug(n));
    $("#mclose").onclick = () => { sel = null; paint(); svg.focus(); };
  };
  function paint() {
    const main = sel || hover;
    if (!main) { clear(); info(null); return; }
    hl(main);
    info(sel);
  }
  svg.querySelectorAll<SVGGElement>(".n").forEach(el => {
    el.addEventListener("pointerenter", e => { if (e.pointerType === "mouse" && !drag() && !sel) { hover = el.dataset.id!; paint(); } });
    el.addEventListener("pointerleave", e => { if (e.pointerType === "mouse" && hover) { hover = null; paint(); } });
  });
  svg.addEventListener("keydown", e => { if (e.key === "Escape" && sel) { sel = null; paint(); } });
}
