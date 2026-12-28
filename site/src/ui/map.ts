/* ---------- map of everything ---------- */
// d3-force (tylko symulacja sił, z npm) to osobny kawałek paczki, wczytywany przy pierwszym otwarciu mapy.
import type { SimulationLinkDatum, SimulationNodeDatum } from "d3-force";
import { t, tn } from "../shared/i18n";
import { M, hidden, saveMap } from "../shared/settings/options";
import { go, renderPanel } from "../shared/page";
import { $, $opt, esc, help, rarity, rarityDot, rarityLegend, rarityShape, typeOf } from "../shared/common";
import { icon } from "../shared/icons";
import { zoomTools } from "./graph";
import { panZoom } from "../shared/pan-zoom/pan-zoom";
import { V, idx } from "../shared/view";
import { slug } from "../game/names";

interface MapNode extends SimulationNodeDatum {
  id: string;
  deg: number;
  tier: number;
  r: number;
  x: number;
  y: number;
}
type LinkKind = "craft" | "recycling";
interface SimLink extends SimulationLinkDatum<MapNode> { kind: LinkKind; qty: number }
interface MapLink { source: MapNode; target: MapNode; kind: LinkKind; qty: number }
interface MapCache {
  key: string;
  nodes: Map<string, MapNode>;
  arr: MapNode[];
  links: MapLink[];
  big: Set<string>;
  preds: Map<string, string[]>;
  succs: Map<string, string[]>;
}

type D3Force = typeof import("d3-force");
let d3p: Promise<D3Force> | null = null, mapCache: MapCache | null = null, mapPin: string | null = null;
// Błąd wczytania (np. stara wersja strony po wdrożeniu nowej) pozwala spróbować ponownie przy następnym otwarciu.
const loadD3 = (): Promise<D3Force> => d3p || (d3p = import("d3-force").catch(() => { d3p = null; throw new Error(t("map.d3error")); }));
const COLX = 260;
function mapData(d3: D3Force): MapCache {
  const key = [...hidden].sort().join("|") + "#" + M.recycle;
  if (mapCache && mapCache.key === key) return mapCache;
  const ok = (n: string) => !hidden.has(typeOf(n));
  const nodes = new Map<string, MapNode>(), links: SimLink[] = [];
  const add = (n: string) => { if (!nodes.has(n)) nodes.set(n, { id: n, deg: 0, tier: 0, r: 0, x: 0, y: 0 }); };
  const seenL = new Set<string>();
  const link = (a: string, b: string, kind: LinkKind, qty: number) => { const k = a + ">" + b + ">" + kind; if (seenL.has(k)) return; seenL.add(k); add(a); add(b); links.push({ source: a, target: b, kind, qty }); };
  for (const r of idx.D.recipes) if (ok(r.out)) for (const [m, q] of r.in) if (ok(m) && m !== r.out) link(m, r.out, "craft", q / r.qty);
  if (M.recycle) for (const r of idx.D.recycle) if (r.type === "recycling" && ok(r.in)) for (const [o, q] of r.out) if (ok(o) && o !== r.in) link(r.in, o, "recycling", q);
  // craft tier: 0 = raw material, n = 1 + deepest ingredient; -1 = only good for recycling
  const memo = new Map<string, number>();
  const tier = (n: string, seen = new Set<string>()): number => {
    if (memo.has(n)) return memo.get(n)!;
    const rs = (idx.byOut.get(n) || []);
    if (!rs.length || seen.has(n)) return 0;
    seen.add(n); let ti = 1;
    for (const r of rs) for (const [m] of r.in) if (ok(m) && m !== n) ti = Math.max(ti, tier(m, seen) + 1);
    seen.delete(n); memo.set(n, ti); return ti;
  };
  const ingr = new Set(links.filter(l => l.kind === "craft").map(l => l.source as string));
  for (const nd of nodes.values()) nd.tier = idx.byOut.has(nd.id) ? tier(nd.id) : ingr.has(nd.id) ? 0 : -1;
  for (const l of links) { nodes.get(l.source as string)!.deg++; nodes.get(l.target as string)!.deg++; }
  const arr = [...nodes.values()];
  let seed = 7; const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const n of arr) { n.r = 3.5 + Math.sqrt(n.deg) * 1.5; n.x = n.tier * COLX + (rng() - .5) * 120; n.y = (rng() - .5) * 900; }
  const sim = d3.forceSimulation(arr).randomSource(rng)
    .force("link", d3.forceLink<MapNode, SimLink>(links).id(d => d.id).distance(70).strength(l => l.kind === "craft" ? 0.05 : 0.01))
    .force("charge", d3.forceManyBody().strength(-55).distanceMax(450))
    .force("x", d3.forceX<MapNode>(d => d.tier * COLX).strength(0.35))
    .force("y", d3.forceY(0).strength(0.035))
    .force("collide", d3.forceCollide<MapNode>(d => d.r + 4))
    .stop();
  for (let i = 0; i < 320; i++) sim.tick();
  // forceLink zamienił nazwy w source/target na węzły.
  const resolved = links.map(l => ({ ...l, source: l.source as MapNode, target: l.target as MapNode }));
  const big = new Set([...arr].sort((a, b) => b.deg - a.deg).slice(0, 28).map(n => n.id));
  const preds = new Map(arr.map(n => [n.id, [] as string[]])), succs = new Map(arr.map(n => [n.id, [] as string[]]));
  for (const l of resolved) if (l.kind === "craft") { succs.get(l.source.id)!.push(l.target.id); preds.get(l.target.id)!.push(l.source.id); }
  mapCache = { key, nodes, arr, links: resolved, big, preds, succs };
  return mapCache;
}
/** Stałe wyjście z mapy: do przedmiotu, z którego się przyszło (albo na stronę główną). */
function backLink(): string {
  const back = V.cur && idx.ITEMS[V.cur] ? V.cur : "";
  return `<a href="#${back ? esc(slug(back)) : ""}"><span class="flip" aria-hidden="true">${icon("arrow", 12)}</span>${back ? t("map.back", { item: esc(back) }) : t("map.home")}</a>`;
}
export function renderMapShell(): string {
  return `<div class="sec">
    <nav class="crumb back" aria-label="${esc(t("map.back.aria"))}">${backLink()}</nav>
    <div class="vhead"><h1>${t("map.title")}</h1></div>
    ${help("map", t("map.line"), `<p>${t("map.how")}</p>`)}
    <div class="controls">
      <label class="ctl" for="mrec"><input type="checkbox" id="mrec" ${M.recycle ? "checked" : ""}> ${t("map.recycle")}</label>
      <label class="field-i">${icon("search", 14)}<input class="field" id="mfind" type="search" list="mnames" autocomplete="off" placeholder="${esc(t("map.find"))}" aria-label="${esc(t("map.find"))}"></label><datalist id="mnames"></datalist>
      <button class="btn sm" id="mcur">${icon("target", 14)}<span>${t("map.showCur", { item: esc(V.cur) })}</span></button>
    </div>
    <div class="gwrap map" id="gwrap">
      ${zoomTools()}
      <div class="minfo" id="minfo" hidden></div>
      <svg id="msvg" role="img" tabindex="0" aria-label="${esc(t("map.aria"))}" aria-describedby="gkeys"></svg>
      <p class="gstate" id="mstate">${t("map.loading")}</p>
      <p class="gkeys" id="gkeys">${t("zoom.keys")}</p>
    </div>
    <div class="legend" id="mlegend"></div>
  </div>`;
}
export function bindMap(): void {
  $<HTMLInputElement>("#mrec").onchange = e => { M.recycle = (e.target as HTMLInputElement).checked; saveMap(); renderPanel(); $opt<HTMLElement>("#mrec")?.focus(); };
  mapPin = V.cur;
  loadD3().then(d3 => requestAnimationFrame(() => drawMap(d3))).catch((err: Error) => {
    const s = $opt("#mstate"); if (s) { s.textContent = err.message; s.classList.add("err"); }
  });
}
function drawMap(d3: D3Force): void {
  const svg = $opt<SVGSVGElement>("#msvg"); if (!svg) return;
  const cur = V.cur;
  const m = mapData(d3);
  $opt("#mstate")?.remove();
  const tiers = [...new Set(m.arr.map(n => n.tier))].sort((a, b) => a - b);
  const y0 = Math.min(...m.arr.map(n => n.y - n.r)), y1 = Math.max(...m.arr.map(n => n.y + n.r));
  const tierName = (ti: number) => ti === -1 ? t("map.tier.recycleOnly") : ti === 0 ? t("map.tier.raw") : t("map.tier.n", { n: ti });
  let s = `<g id="mvp">`;
  for (const ti of tiers) s += `<text class="ghd mhd" x="${ti * COLX}" y="${y0 - 40}" text-anchor="middle">${tierName(ti)}</text>`;
  s += `<g class="mlinks">`;
  m.links.forEach(l => {
    const a = l.source, b = l.target, dx = (b.x - a.x) * 0.45;
    s += `<path class="me ${l.kind}" data-a="${esc(a.id)}" data-b="${esc(b.id)}" d="M${a.x.toFixed(1)} ${a.y.toFixed(1)}C${(a.x + dx).toFixed(1)} ${a.y.toFixed(1)} ${(b.x - dx).toFixed(1)} ${b.y.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}"></path>`;
  });
  s += `</g><g class="mnodes">`;
  for (const n of m.arr) {
    s += `<g class="mn${m.big.has(n.id) ? " big" : ""}" data-id="${esc(n.id)}" transform="translate(${n.x.toFixed(1)} ${n.y.toFixed(1)})"><title>${esc(n.id)}</title>
      ${rarityShape(rarity(n.id), n.r)}<text x="${(n.r + 4).toFixed(1)}" y="4">${esc(n.id)}</text></g>`;
  }
  svg.innerHTML = s + "</g></g>";
  const vp = svg.querySelector<SVGGElement>("#mvp")!;
  const byId = new Map([...svg.querySelectorAll<SVGGElement>(".mn")].map(el => [el.dataset.id!, el]));
  const edgeEls = [...svg.querySelectorAll<SVGPathElement>(".me")];
  const bb = { x0: Math.min(...m.arr.map(n => n.x - n.r)) - 20, x1: Math.max(...m.arr.map(n => n.x + n.r)) + 140, y0: y0 - 60, y1 };
  // Start: bieżący przedmiot i jego bezpośredni sąsiedzi w skali, w której widać nazwy (mapa ma kilkaset kropek).
  const around = (id: string) => {
    const ring = m.nodes.has(id) ? [id, ...(m.preds.get(id) || []), ...(m.succs.get(id) || [])].map(x => m.nodes.get(x)!) : [];
    return ring.length ? { x0: Math.min(...ring.map(n => n.x)) - 40, x1: Math.max(...ring.map(n => n.x)) + 160, y0: Math.min(...ring.map(n => n.y)) - 30, y1: Math.max(...ring.map(n => n.y)) + 30 } : undefined;
  };
  const start = around(cur);
  let labFrame = 0; // relabel() runs from onZoom already while panZoom sets the start view
  const pz = panZoom(svg, vp, bb, {
    sel: ".mn", maxK: 6, start, legibleK: 1.2,
    onZoom: k => { svg.style.setProperty("--k", k.toFixed(3)); relabel(); },
    onTap: el => { mapPin = el ? el.dataset.id! : null; raise(mapPin); paint(); },
  });
  const reach = (start: string, nb: Map<string, string[]>) => { const seen = new Set([start]), st = [start]; while (st.length) for (const x of nb.get(st.pop()!) || []) if (!seen.has(x)) { seen.add(x); st.push(x); } return seen; };
  const chainInfo = (id: string) => `${t("map.info.from", { n: reach(id, m.preds).size - 1 })} · ${t("map.info.to", { n: reach(id, m.succs).size - 1 })}`;
  const info = (id: string | null, sec?: string | null) => {
    const box = $("#minfo");
    if (!id) { box.hidden = true; return; }
    const it = idx.ITEMS[id] || {};
    box.innerHTML = `<div class="mi-n">${rarityDot(id)}<b>${esc(id)}</b></div>
      <div class="mi-f">${esc(it.type || t("filters.other"))}${it.rarity ? ` · ${esc(it.rarity)}` : ""}</div>
      <div class="mi-f">${chainInfo(id)}</div>
      ${id === cur ? `<div class="mi-f">${t("map.info.current")}</div>` : ""}<button class="btn sm" id="mopen">${t("map.info.open", { item: esc(id) })}${icon("arrow", 12)}</button>
      ${sec ? `<div class="mi-h"><b>${esc(sec)}</b>: ${chainInfo(sec)}</div>` : ""}
      ${mapPin ? `<button class="btn sm ghost ico mi-x" id="mclose" aria-label="${esc(t("graph.clear"))}">${icon("close", 14)}</button>` : ""}`;
    box.hidden = false;
    const o = $opt("#mopen"); if (o) o.onclick = () => go(slug(id));
    const x = $opt("#mclose"); if (x) x.onclick = () => { mapPin = null; paint(); svg!.focus(); };
  };
  // Pin = clicked or tapped item (amber chain, stays, with a card and "Open"). Hover = item under the mouse:
  // amber when nothing is pinned, otherwise a second chain in ink on top of the pinned one.
  let hover: string | null = null;
  const mark = (id: string, cls: string) => {
    const up = reach(id, m.preds), down = reach(id, m.succs);
    for (const x of [...up, ...down]) byId.get(x)!.classList.add(cls);
    for (const el of edgeEls) {
      const a = el.dataset.a!, b = el.dataset.b!;
      if ((up.has(a) && up.has(b)) || (down.has(a) && down.has(b)) || (el.classList.contains("recycling") && (a === id || b === id))) el.classList.add(cls);
    }
  };
  const raise = (id: string | null) => { const el = id && byId.get(id); if (el) el.parentNode!.appendChild(el); };
  function paint() {
    svg!.querySelectorAll(".hl,.hv,.pin,.hvo").forEach(el => el.classList.remove("hl", "hv", "pin", "hvo"));
    const pin = mapPin && m.nodes.has(mapPin) ? mapPin : null;
    const main = pin || hover;
    svg!.classList.toggle("dim", !!main);
    if (!main) { info(null); return; }
    mark(main, "hl");
    if (pin) byId.get(pin)!.classList.add("pin");
    const sec = pin && hover && hover !== pin ? hover : null;
    if (sec) { mark(sec, "hv"); byId.get(sec)!.classList.add("hvo"); }
    info(main, sec);
    relabel();
  }
  // Napisy bez nakładania się: po każdym przybliżeniu, przesunięciu albo zmianie zaznaczenia (raz na klatkę)
  // napisy stawiane są po kolei według ważności: przypięty i wskazany, potem ich łańcuch, potem węzły z największą
  // liczbą połączeń. Napis, który nachodziłby na już postawiony, na przyciski powiększenia albo kartę, albo
  // wychodziłby poza mapę, jest ukryty (pokazuje się po wskazaniu albo zaznaczeniu węzła).
  const wrap = svg.parentElement!;
  const ctx = document.createElement("canvas").getContext("2d");
  const textW = new Map<string, number>();
  const measure = (id: string, bold: boolean): number => {
    const key = (bold ? "b" : "") + id;
    let w = textW.get(key);
    if (w == null) {
      if (ctx) ctx.font = `${bold ? "800 14px" : "600 12px"} Archivo, system-ui, sans-serif`;
      textW.set(key, w = ctx ? ctx.measureText(id).width : id.length * 7);
    }
    return w;
  };
  const byDeg = [...m.arr].sort((a, b) => b.deg - a.deg || a.id.localeCompare(b.id));
  let shownLab = new Set<string>();
  function relabel() { if (!labFrame) labFrame = requestAnimationFrame(() => { labFrame = 0; layoutLabels(); }); }
  function layoutLabels() {
    if (!svg!.isConnected) return;
    const { x: tx, y: ty, k } = pz.T, W = svg!.clientWidth, H = svg!.clientHeight;
    const sr = svg!.getBoundingClientRect();
    type Box = [number, number, number, number];
    const placed: Box[] = [];
    for (const el of wrap.querySelectorAll<HTMLElement>(".gtools, .minfo:not([hidden])")) {
      const r = el.getBoundingClientRect();
      placed.push([r.left - sr.left - 6, r.top - sr.top - 6, r.right - sr.left + 6, r.bottom - sr.top + 6]);
    }
    const hit = (b: Box) => placed.some(p => b[0] < p[2] && b[2] > p[0] && b[1] < p[3] && b[3] > p[1]);
    const pin = mapPin && m.nodes.has(mapPin) ? mapPin : null;
    const dim = svg!.classList.contains("dim");
    const next = new Set<string>();
    const tryPlace = (n: MapNode, force: boolean) => {
      if (next.has(n.id)) return;
      const bold = n.id === pin;
      const sx = tx + n.x * k, sy = ty + n.y * k, base = sy + 4 * k;
      const b: Box = [sx - n.r * k - 2, base - (bold ? 13 : 11), sx + (n.r + 4) * k + measure(n.id, bold) + 3, base + 4];
      if (!force && (b[0] < 0 || b[1] < 0 || b[2] > W || b[3] > H || hit(b))) return;
      placed.push(b); next.add(n.id);
    };
    for (const id of [pin, hover]) if (id && m.nodes.has(id)) tryPlace(m.nodes.get(id)!, true);
    // przy oddaleniu tylko węzły z największą liczbą połączeń; zaznaczony łańcuch zawsze
    const pool = dim ? byDeg.filter(n => byId.get(n.id)!.classList.contains("hl") || byId.get(n.id)!.classList.contains("hv"))
      : k < 0.6 ? byDeg.filter(n => m.big.has(n.id)) : byDeg;
    for (const n of pool) tryPlace(n, false);
    for (const id of shownLab) if (!next.has(id)) byId.get(id)?.classList.remove("lab");
    for (const id of next) if (!shownLab.has(id)) { const el = byId.get(id)!; el.classList.add("lab"); el.parentNode!.appendChild(el); }
    shownLab = next;
    // napisy nad kropkami innych węzłów; przypięty i wskazany na samej górze
    raise(hover); raise(pin);
  }
  // One listener on the whole map (not enter/leave per node): reliable even after drags and pointer capture.
  svg.addEventListener("pointermove", e => {
    if (e.pointerType !== "mouse" || e.buttons) return;
    const target = e.target as Element;
    const el = target.closest && target.closest<SVGGElement>(".mn"), id = el ? el.dataset.id! : null;
    if (id !== hover) { hover = id; paint(); }
  });
  svg.addEventListener("pointerleave", () => { if (hover) { hover = null; paint(); } });
  $("#mcur").onclick = () => {
    mapPin = cur; raise(cur); paint();
    if (start) pz.show(start, 1.2);
  };
  svg.addEventListener("keydown", e => { if (e.key === "Escape" && mapPin) { mapPin = null; paint(); } });
  // Szukanie na grafie: jedyna droga do przedmiotu dla klawiatury (kropek jest kilkaset, nie wchodzą w kolejność Tab).
  $("#mnames").innerHTML = [...m.nodes.keys()].sort((a, b) => a.localeCompare(b)).map(n => `<option value="${esc(n)}"></option>`).join("");
  const find = $<HTMLInputElement>("#mfind"), lower = new Map([...m.nodes.keys()].map(n => [n.toLowerCase(), n]));
  const locate = (all: boolean) => {
    const s = find.value.trim().toLowerCase(), id = lower.get(s) ?? (all && s ? [...lower].filter(([l]) => l.includes(s)).sort((a, b) => a[0].length - b[0].length)[0]?.[1] : undefined);
    find.setCustomValidity(all && s && !id ? t("map.findNone") : ""); if (all) find.reportValidity();
    if (!id) return;
    mapPin = id; raise(id); paint(); pz.show(around(id)!, 1.2);
    if (all) $opt("#mopen")?.focus();
  };
  find.oninput = () => locate(false);
  find.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); locate(true); } };
  $("#mcur").hidden = !m.nodes.has(cur);
  raise(mapPin); paint();
  const counts = tiers.map(ti => `${tierName(ti)}: ${m.arr.filter(n => n.tier === ti).length}`).join(" · ");
  $("#mlegend").innerHTML = `${rarityLegend()}<span>${tn("graph.legend.items", m.arr.length)}, ${tn("graph.legend.links", m.links.length)}${hidden.size ? `, ${t("map.hiddenCats", { list: [...hidden].map(esc).join(", ") })}` : ""}</span><span>${counts}</span>${M.recycle ? `<span><svg width="28" height="8" aria-hidden="true"><path class="e recycling" d="M0 4H28"></path></svg> ${t("map.legend.recycling")}</span>` : ""}`;
}
