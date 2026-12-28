/* ---------- sources ---------- */
import { SORT_KEYS, pathCmp, sourcePaths, type SortKey, type SourcePath } from "../game/sources";
import type { Qty, SrcNode } from "../game/types";
import { slug } from "../game/names";
import { getLang, t, tn } from "../shared/i18n";
import { opt, saveOpt, type Options } from "../shared/settings/options";
import { renderPanel } from "../shared/page";
import { $opt, CAP, bp, capBar, capped, esc, fmt, help, link, moreOpts, needBadges, rarityText, recipe, stations, vis, wikiUrl } from "../shared/common";
import { icon } from "../shared/icons";
import { V, idx } from "../shared/view";

/** Etykieta miary sortowania (przyciski i legenda grafu). */
export const sortLabel = (k: SortKey): string => t(k === "per" ? "sort.per" : k === "val" ? "sort.val" : "sort.kg");
export const curSourcePaths = (): SourcePath[] => sourcePaths(idx, V.cur, opt, vis);

/** Lewa kolumna Przeglądu („Skąd się bierze”): crafting, łup i nagrody, recykling i rozbiórka. */
export function renderSources(): { html: string; count: number } {
  const cur = V.cur;
  let paths = curSourcePaths();
  const key = opt.sort;
  const cmp = pathCmp(key);
  if (opt.best) {
    const best = new Map<string, SourcePath>();
    for (const p of paths) { const o = best.get(p.src); if (!o || cmp(p, o) < 0) best.set(p.src, p); }
    paths = [...best.values()];
  }
  paths.sort(cmp);
  const srcCount = new Set(paths.map(p => p.src)).size;
  const max = Math.max(...paths.map(p => p[key] ?? 0), 0) || 1;
  const shownPaths = capped("src", paths.length) ? paths.slice(0, CAP) : paths;
  const seg = <K extends keyof Options>(name: K, vals: [Options[K], string][]) => `<span class="seg">${vals.map(([v, l]) => `<button data-opt="${name}" data-val="${v}" aria-pressed="${String(opt[name]) === String(v)}">${l}</button>`).join("")}</span>`;
  const tag = (ty: string) => `<span class="tg ${ty}" title="${esc(ty === "recycling" ? t("tag.base.title") : t("tag.raid.title"))}">${ty === "recycling" ? t("tag.base") : t("tag.raid")}</span>`;
  const rows = shownPaths.map((p, i) => {
    const first = p.steps[0];
    const by = (idx.recFrom.get(p.src) || []).find(r => r.type === first.type);
    const extra = by ? by.out.filter(([o]) => o !== first.to && vis(o)).map(([o, q]) => `${q}×&nbsp;${esc(o)}`) : [];
    const chain = p.steps.map(s => `<span class="arrow">${tag(s.type)}×${s.qty}${icon("arrow", 12)}</span>${s.to === cur ? `<b>${esc(cur)}</b>` : link(s.to, "", true)}`).join("");
    const cell = (k: SortKey) => {
      const v = p[k];
      if (v == null) return "—";
      return k === key ? `<span class="metric"><i style="width:${Math.max(4, v / max * 100)}%"></i><span>${fmt(v)}</span></span>` : fmt(v);
    };
    // nazwa z produktami ubocznymi w tej samej linii; ścieżka (rodzaje kroków, ilości, pośrednie przedmioty)
    // dopiero na żądanie: przycisk przy wierszu otwiera dymek (najechanie, klik, dotyk, klawiatura)
    return `<tr class="${i === 0 ? "top1" : ""}">
      <td class="rank">${i + 1}</td>
      <td class="c-nm"><div class="nmrow"><span class="c-tag">${tag(first.type)}</span>${link(p.src)}${p.loop ? `<span class="c-loop" title="${esc(t("src.loop", { item: cur }))}">${icon("warn", 12)}<span class="sr">${t("src.loop", { item: esc(cur) })}</span></span>` : ""}${extra.length ? ` <span class="byx">${t("src.byproduct", { items: extra.join(", ") })}</span>` : ""}</div>${p.loop ? `<div class="warn">${t("src.loop", { item: esc(cur) })}</div>` : ""}</td>
      <td class="c-pb"><button type="button" class="pbtn" aria-expanded="false" aria-controls="pp-${i}" aria-label="${esc(t("src.path.show", { item: p.src }))}">${icon("route", 16)}</button><div class="ppop" id="pp-${i}" popover="manual" role="group" aria-label="${esc(t("th.path"))}"><span class="ppop-h">${t("th.path")}</span><div class="chain">${link(p.src, "", true)}${chain}</div></div></td>
      <td class="c-rar">${rarityText(p.src)}</td>
      ${SORT_KEYS.map(k => `<td class="num mc${k === key ? " on" : ""}">${cell(k)}</td>`).join("")}
    </tr>`;
  }).join("");
  const th = (k: SortKey, l: string) => `<th class="num mc${key === k ? " sorted on" : ""}">${l}</th>`;
  const recycleSec = `<div class="sec">
    <h3>${t("src.title")}</h3>
    ${help("sources", t("src.line", { item: `<b>${esc(cur)}</b>` }), `<p>${t("src.how", { item: `<b>${esc(cur)}</b>` })}</p>`)}
    <div class="blk">
    <div class="controls">
      <span class="ctl">${t("src.kind")}
        <span class="seg"><button data-flag="recycling" aria-pressed="${opt.recycling}">${t("src.kind.recycling")}</button><button data-flag="salvaging" aria-pressed="${opt.salvaging}">${t("src.kind.salvaging")}</button></span></span>
      <span class="ctl">${t("src.best")} ${seg("sort", SORT_KEYS.map((k): [SortKey, string] => [k, sortLabel(k)]))}</span>
      ${moreOpts("sources", (opt.depth !== 2 ? 1 : 0) + (opt.best ? 0 : 1), `<span class="ctl">${t("src.steps")} ${seg("depth", [[1, "1"], [2, "2"], [3, "3"]])}</span>
      <label class="ctl" for="best"><input type="checkbox" id="best" ${opt.best ? "checked" : ""}> ${t("src.bestOnly")}</label>`)}
    </div>
    ${paths.length ? `<div class="tblwrap"><table class="rtab">
      <thead><tr><th>#</th><th>${t("th.recycle")}</th><th class="c-pb"><span class="sr">${t("th.path")}</span></th><th class="c-rar">${t("th.rarity")}</th>${th("per", t("th.per"))}${th("val", t("th.val"))}${th("kg", t("th.kg"))}</tr></thead>
      <tbody>${rows}</tbody></table></div>
      ${capBar("src", paths.length)}`
      : `<p class="empty">${t("src.none", { item: `<b>${esc(cur)}</b>` })}${!opt.recycling || !opt.salvaging || opt.depth < 3 ? ` ${t("src.none.hint")}` : ""}</p>`}
    <div class="legend"><span><span class="tg recycling">${t("tag.base")}</span> ${t("src.legend.base")}</span><span><span class="tg salvaging">${t("tag.raid")}</span> ${t("src.legend.raid")}</span><span><b>${t("th.val")}</b> ${t("src.legend.val")}</span><span><b>${t("th.kg")}</b> ${t("src.legend.kg")}</span></div>
    </div>
  </div>`;
  const loot = lootSection();
  return { html: craftSection() + loot.html + recycleSec, count: srcCount + (idx.byOut.get(cur) || []).length + loot.count };
}
export function bindSources(panel: HTMLElement): void {
  panel.querySelectorAll<HTMLElement>("[data-flag]").forEach(b => b.onclick = () => { const f = b.dataset.flag as "recycling" | "salvaging"; opt[f] = !opt[f]; saveOpt(); renderPanel(); });
  panel.querySelectorAll<HTMLElement>("[data-opt]").forEach(b => b.onclick = () => {
    const v = b.dataset.val!;
    if (b.dataset.opt === "depth") opt.depth = +v; else if (b.dataset.opt === "sort") opt.sort = v as SortKey;
    saveOpt(); renderPanel();
  });
  const best = $opt<HTMLInputElement>("#best"); if (best) best.onchange = () => { opt.best = best.checked; saveOpt(); renderPanel(); };
  bindPathPops(panel);
}

/* ---------- path popover ---------- */
// Dymek ze ścieżką przy wierszu recyklingu. Najechanie myszą pokazuje go na chwilę; klik, dotyk albo Enter/Spacja
// przypina (aria-expanded), drugi klik, Esc albo klik poza nim zamyka. Warstwa górna (popover="manual"), bo tabela
// przewija się w swoim kontenerze i ucięłaby zwykły dymek; położenie liczone od przycisku.
let pop: { btn: HTMLButtonElement; el: HTMLElement; pinned: boolean } | null = null;
let hideTimer = 0;
function placePop(): void {
  if (!pop) return;
  const { btn, el } = pop, r = btn.getBoundingClientRect(), m = 8;
  const w = el.offsetWidth, h = el.offsetHeight, vw = document.documentElement.clientWidth, vh = window.innerHeight;
  const left = Math.min(Math.max(m, r.right - w), vw - w - m);
  const below = r.bottom + 6 + h <= vh - m || r.top - 6 - h < m;
  el.style.left = `${Math.max(m, left)}px`;
  el.style.top = `${below ? r.bottom + 6 : r.top - 6 - h}px`;
}
function closePop(focusBtn = false): void {
  clearTimeout(hideTimer);
  if (!pop) return;
  const { btn, el } = pop;
  pop = null;
  btn.setAttribute("aria-expanded", "false");
  if (el.isConnected && el.matches(":popover-open")) el.hidePopover();
  if (focusBtn && btn.isConnected) btn.focus();
}
function openPop(btn: HTMLButtonElement, pinned: boolean): void {
  clearTimeout(hideTimer);
  if (pop && pop.btn === btn) { pop.pinned ||= pinned; btn.setAttribute("aria-expanded", String(pop.pinned)); return; }
  closePop();
  const el = document.getElementById(btn.getAttribute("aria-controls")!);
  if (!el) return;
  pop = { btn, el, pinned };
  el.showPopover();
  btn.setAttribute("aria-expanded", String(pinned));
  placePop();
}
const hideSoon = () => { clearTimeout(hideTimer); if (pop && !pop.pinned) hideTimer = window.setTimeout(() => closePop(), 160); };
let popDocBound = false;
function bindPathPops(panel: HTMLElement): void {
  if (pop && !pop.el.isConnected) { pop = null; clearTimeout(hideTimer); }
  panel.querySelectorAll<HTMLButtonElement>(".pbtn").forEach(btn => {
    const el = document.getElementById(btn.getAttribute("aria-controls")!);
    btn.onclick = () => { if (pop?.btn === btn && pop.pinned) closePop(); else openPop(btn, true); };
    btn.onpointerenter = e => { if (e.pointerType === "mouse") openPop(btn, false); };
    btn.onpointerleave = e => { if (e.pointerType === "mouse") hideSoon(); };
    if (el) {
      el.onpointerenter = () => clearTimeout(hideTimer);
      el.onpointerleave = e => { if (e.pointerType === "mouse") hideSoon(); };
    }
  });
  if (popDocBound) return;
  popDocBound = true;
  document.addEventListener("pointerdown", e => {
    const tg = e.target as Node;
    if (pop && !pop.el.contains(tg) && !pop.btn.contains(tg)) closePop();
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && pop) { e.stopPropagation(); closePop(pop.pinned || pop.el.contains(document.activeElement)); }
  }, true);
  document.addEventListener("focusin", e => {
    const tg = e.target as Node;
    if (pop && !pop.el.contains(tg) && !pop.btn.contains(tg)) closePop();
  });
  window.addEventListener("resize", placePop);
  document.addEventListener("scroll", placePop, { capture: true, passive: true });
}

/* ---------- loot, traders, rewards ---------- */
// Sekcja „Sources” ze strony wiki jako drzewo. Linki prowadzą do Atlasu, gdy znamy przedmiot, a w pozostałych
// przypadkach (pojemniki, wrogowie, handlarze, mapy) do wiki.
export function srcText(s: string): string {
  const reps: [RegExp, string][] = [[/^Scavenging$/i, t("wiki.scavenging")], [/^Harvesting$/i, t("wiki.harvesting")], [/^Sold by /i, t("wiki.soldBy")]];
  for (const [re, tr] of reps) s = s.replace(re, tr);
  // Wiki nie zawsze linkuje miejsce: „Fallen Emperor” bywa zwykłym tekstem.
  const bare = idx.PLACESLUG.get(slug(s));
  if (bare && !s.includes("[[")) return `<a class="wl" href="#place-${bare}">${esc(s)}</a>`;
  let out = "", last = 0;
  for (const m of s.matchAll(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/g)) {
    out += esc(s.slice(last, m.index));
    const target = m[1].trim(), label = (m[2] || m[1]).trim();
    const arc = idx.ARCSLUG.get(slug(target)), place = idx.PLACESLUG.get(slug(target));
    out += idx.SLUG.get(slug(target)) === target ? link(target)
      : arc ? `<a class="wl" href="#arc-${arc}">${esc(label)}</a>`
      : place ? `<a class="wl" href="#place-${place}">${esc(label)}</a>`
      : `<a class="wl" href="${wikiUrl(target)}" target="_blank" rel="noopener">${esc(label)}</a>`;
    last = m.index + m[0].length;
  }
  return out + esc(s.slice(last));
}
const srcTree = (list: SrcNode[]): string => `<ul>${list.map(([x, kids]) => `<li>${srcText(x)}${kids.length ? srcTree(kids) : ""}</li>`).join("")}</ul>`;
function lootSection(): { html: string; count: number } {
  const cur = V.cur;
  const it = idx.ITEMS[cur] || {}, src = it.src || [], loc = it.loc || [], rw = idx.rewards.get(cur) || [], arcs = idx.arcsOf.get(cur) || [], places = idx.placesOf.get(cur) || [];
  if (!src.length && !arcs.length && !places.length && !loc.length && !rw.length) return { html: "", count: 0 };
  const cards: string[] = [];
  if (src.length || loc.length || arcs.length || places.length) cards.push(`<section class="blk loot">
    <h4>${t("loot.where")} <span class="note">${t("loot.where.note")}</span></h4>
    ${loc.length ? `<p class="zones"><span class="cap">${t("loot.zones")}</span><span>${loc.map(z => `<span class="z">${esc(z)}</span>`).join(", ")}</span></p>` : ""}
    ${arcs.length ? `<p class="zones"><span class="cap">${t("loot.arcs")}</span><span>${arcs.map(a => `<a class="wl" href="#arc-${a.id}">${esc(a.name[getLang()])}</a>`).join(", ")}</span></p>` : ""}
    ${places.length ? `<p class="zones"><span class="cap">${t("loot.places")}</span><span>${places.map(p => `<a class="wl" href="#place-${p.id}">${esc(p.name[getLang()])}</a>`).join(", ")}</span></p>` : ""}
    ${src.length ? `<div class="srclist">${srcTree(src)}</div>` : ""}</section>`);
  if (rw.length) {
    const nm = (r: typeof rw[number]) => r.quest || r.project || "";
    const sorted = [...rw].sort((a, b) => b.qty - a.qty || nm(a).localeCompare(nm(b)));
    const rows = (capped("rw", sorted.length) ? sorted.slice(0, CAP) : sorted).map(r => `<tr><td class="num"><b>${fmt(r.qty)}×</b></td>
      <td>${r.quest ? `${esc(r.quest)} <span class="muted">· ${t("head.chip.quest")}</span>` : `${esc(r.project)}${r.stage ? t("loot.stage", { n: r.stage }) : ""} <span class="muted">· ${t("head.chip.project")}</span>`}${r.grant ? `<div class="by">${t("loot.grant")}</div>` : ""}</td></tr>`).join("");
    cards.push(`<section class="blk"><h4>${t("loot.rewards")} <span class="note">${tn("loot.rewards.count", rw.length)}</span></h4>
      <div class="tblwrap"><table><thead><tr><th class="num">${t("th.qty")}</th><th>${t("th.for")}</th></tr></thead><tbody>${rows}</tbody></table></div>${capBar("rw", sorted.length)}</section>`);
  }
  return { html: `<div class="sec"><h3>${t("loot.title")}</h3><div class="lootgrid">${cards.join("")}</div></div>`, count: src.length + rw.length };
}

/* ---------- crafting down ---------- */
function craftSection(): string {
  const cur = V.cur;
  const recs = idx.byOut.get(cur) || [];
  if (!recs.length) return `<div class="sec"><h3>${t("craft.title")}</h3><p class="empty">${t("craft.none", { item: `<b>${esc(cur)}</b>` })}</p></div>`;
  const cards = recs.map((r, i) => {
    const totals = new Map<string, number>();
    const node = (n: string, need: number, path: Set<string>): string => {
      const sub = recipe(n);
      if (!sub || path.has(n) || path.size > 7) { totals.set(n, (totals.get(n) || 0) + need); return `<li><div class="row"><span class="leafpad"></span><span class="q"><b>${fmt(need)}×</b></span>${link(n)} ${needBadges(n)}</div></li>`; }
      const np = new Set([...path, n]);
      return `<li><details open><summary class="row"><span class="tw">${icon("chevron", 14)}</span><span class="q"><b>${fmt(need)}×</b></span>${link(n)} <span class="st">${t("craft.at", { st: sub.stations.map(esc).join(" / ") })}${sub.qty > 1 ? t("craft.yields", { n: sub.qty }) : ""}</span> ${bp(sub)}</summary>
        <ul>${sub.in.filter(([m]) => vis(m)).map(([m, q]) => node(m, need * q / sub.qty, np)).join("")}</ul></details></li>`;
    };
    const tree = `<ul>${r.in.filter(([m]) => vis(m)).map(([m, q]: Qty) => node(m, q / r.qty, new Set([cur]))).join("")}</ul>`;
    const deep = r.in.some(([m]) => idx.byOut.has(m));
    return `<section class="blk">
      <h4>${recs.length > 1 ? t("craft.recipeN", { n: i + 1 }) : t("craft.recipe")}${stations(r)}${bp(r)}${r.qty > 1 ? `<span class="note">${t("craft.yieldsNote", { n: r.qty })}</span>` : ""}${r.skill ? `<span class="note">${t("craft.requires", { skill: esc(r.skill) })}</span>` : ""}</h4>
      <div class="tree">${tree}</div>
      ${deep ? `<div class="totals"><span class="note">${t("craft.totals")}</span>${[...totals].map(([n, q]) => `<span class="tq"><b>${fmt(q)}×</b>${link(n)}</span>`).join("")}</div>` : ""}
    </section>`;
  }).join("");
  return `<div class="sec"><h3>${t("craft.title")}</h3><p class="sub">${t("craft.sub", { item: `<b>${esc(cur)}</b>` })}</p><div class="recipes">${cards}</div></div>`;
}
