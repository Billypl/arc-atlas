/* ---------- uses tree ---------- */
import type { Recipe } from "../data/types";
import { t, tn } from "../i18n";
import { BASE } from "../state/base";
import { opt, saveOpt } from "../state/options";
import { renderPanel } from "./app";
import { ampSection } from "./amp";
import { baseToggle, bindBaseToggle } from "./base";
import { $, $opt, bp, desc, esc, fmt, help, lack, link, markText, moreOpts, needBadges, pendingUps, stations, vis } from "./common";
import { icon } from "./icons";
import { V, idx } from "./view";

export type PanelMode = "all" | "none" | undefined;
interface UseChild { r: Recipe; per: number; parent?: string }
type AutoOpen = (n: string, depth: number) => boolean;

// „Tylko to, co zrobisz teraz”: przy włączonej bazie drzewo pomija przepisy, na które brakuje stołu albo blueprintu.
const nowOnly = () => BASE.on && !!opt.nowOnly;
function usesChildren(n: string, path: Set<string>): UseChild[] {
  const now = nowOnly();
  return (idx.byIn.get(n) || []).filter(r => !path.has(r.out) && vis(r.out) && !(now && lack(r))).map(r => {
    const q = r.in.find(x => x[0] === n)![1];
    return { r, per: q / r.qty };
  }).sort((a, b) => a.r.out.localeCompare(b.r.out));
}
let nodeBudget = 0;
function usesNode(c: UseChild, cum: number, depth: number, path: Set<string>, f: string, autoOpen: AutoOpen): string {
  const cur = V.cur, n = c.r.out, total = cum * c.per;
  const kids = usesChildren(n, path);
  const row = `<span class="nm-wrap">${link(n).replace(`<span class="nm">${esc(n)}</span>`, `<span class="nm">${markText(n, f)}</span>`)}</span>
    <span class="q">${t("uses.per", { q: `<b>${fmt(c.per)}×</b>`, item: esc(depth === 1 ? cur : c.parent) })}${c.r.qty > 1 ? ` ${t("uses.recipeYields", { n: c.r.qty })}` : ""}</span>
    ${depth > 1 ? `<span class="q">${t("uses.total", { q: `<b>${fmt(total)}</b>`, item: esc(cur) })}</span>` : ""}
    ${stations(c.r)} ${bp(c.r)} ${needBadges(n)}`;
  if (!kids.length) return `<li><div class="row"><span class="leafpad"></span>${row}</div></li>`;
  const open = autoOpen(n, depth);
  const data = `data-n="${esc(n)}" data-cum="${total}" data-depth="${depth}" data-path="${esc(JSON.stringify([...path, n]))}"`;
  let inner = "";
  if (open && nodeBudget > 0) inner = usesList(n, total, depth + 1, new Set([...path, n]), f, autoOpen);
  return `<li><details ${open ? "open" : ""} ${data} ${inner ? 'data-done="1"' : ""}><summary class="row"><span class="tw">${icon("chevron", 14)}</span>${row}<span class="q">${t("uses.further", { n: kids.length })}</span></summary>${inner}</details></li>`;
}
function usesList(n: string, cum: number, depth: number, path: Set<string>, f: string, autoOpen: AutoOpen): string {
  let kids = usesChildren(n, path);
  if (f) kids = kids.filter(c => c.r.out.toLowerCase().includes(f) || [...desc(c.r.out)].some(x => x.toLowerCase().includes(f)));
  if (!kids.length) return "";
  nodeBudget -= kids.length;
  return `<ul>${kids.map(c => usesNode({ ...c, parent: n }, cum, depth, path, f, autoOpen)).join("")}</ul>`;
}

export function renderUses(mode: PanelMode): string {
  return ampSection() + renderChain(mode);
}
export const ampCount = (n: string): number => (idx.ampUse.get(n) || []).length + (n === "Research Points" ? 0 : (idx.resUse.get(n) || []).length);

function renderChain(mode: PanelMode): string {
  const cur = V.cur;
  const direct = (idx.byIn.get(cur) || []).filter(r => vis(r.out));
  const all = desc(cur);
  const nonCraft = pendingUps(cur).length + (idx.projs.get(cur) || []).length + (idx.quests.get(cur) || []).length + ampCount(cur);
  if (!direct.length) {
    return `<div class="sec"><h2>${t("uses.chain")}</h2><p class="empty">${t("uses.noRecipe", { item: `<b>${esc(cur)}</b>` })}${nonCraft ? ` ${t("uses.noRecipe.needed")}` : (idx.recFrom.has(cur) ? ` ${t("uses.noRecipe.sellRecycle")}` : ` ${t("uses.noRecipe.sell")}`)}</p></div>`;
  }
  const f = V.treeFilter.trim().toLowerCase();
  const autoOpen: AutoOpen = mode === "all" ? () => true
    : f ? (n) => !n.toLowerCase().includes(f) || [...desc(n)].some(x => x.toLowerCase().includes(f))
    : (_n, d) => d === 1 && all.size <= 40;
  nodeBudget = mode === "all" ? 4000 : 1500;
  const list = usesList(cur, 1, 1, new Set([cur]), f, autoOpen), now = nowOnly();
  const none = !f && now ? t("uses.none.now", { item: `<b>${esc(cur)}</b>` })
    : (now ? t("uses.none.filterNow", { q: esc(V.treeFilter) }) : t("uses.none.filter", { q: esc(V.treeFilter) }));
  const directN = new Set(direct.map(r => r.out)).size;
  const it = `<b>${esc(cur)}</b>`;
  const more = moreOpts("uses", BASE.on ? 1 + (opt.nowOnly ? 1 : 0) : 0, `${baseToggle()}
      ${BASE.on ? `<label class="ctl" for="nowonly" title="${esc(t("uses.nowOnly.title"))}"><input type="checkbox" id="nowonly" ${opt.nowOnly ? "checked" : ""}> ${t("uses.nowOnly")}</label>` : ""}`);
  return `<div class="sec">
    <h2>${t("uses.chain")}</h2>
    ${help("uses", t("uses.line", { item: it, direct: tn("uses.sub.direct", directN), all: tn("uses.sub.all", all.size) }), `<p>${t("uses.how", { item: it })}</p>`)}
    <div class="controls">
      <label class="ctl" for="tf">${t("uses.filter")} <input id="tf" type="search" placeholder="${esc(t("uses.filter.ph"))}" value="${esc(V.treeFilter)}"></label>
      <span class="grp"><button class="btn sm" id="expand">${t("uses.expand")}</button><button class="btn sm" id="collapse">${t("uses.collapse")}</button></span>
      ${more}
    </div>
    <div class="tree">${list || `<p class="empty">${none}</p>`}</div>
  </div>`;
}
export function bindUses(): void {
  const tf = $opt<HTMLInputElement>("#tf");
  if (!tf) return;
  tf.addEventListener("input", () => {
    V.treeFilter = tf.value; const pos = tf.selectionStart;
    renderPanel(); const el = $<HTMLInputElement>("#tf"); el.focus(); el.setSelectionRange(pos, pos);
  });
  $("#expand").onclick = () => renderPanel("all");
  $("#collapse").onclick = () => { V.treeFilter = ""; renderPanel("none"); };
  bindBaseToggle();
  const no = $opt<HTMLInputElement>("#nowonly"); if (no) no.onchange = () => { opt.nowOnly = no.checked; saveOpt(); renderPanel(); };
}
// Zwinięte gałęzie drzewa dorysowują się dopiero po rozwinięciu.
export function bindTreeToggle(): void {
  $("#panel").addEventListener("toggle", e => {
    const d = e.target as HTMLElement;
    if (!(d instanceof HTMLDetailsElement) || !d.open || d.dataset.done || !d.dataset.n) return;
    d.dataset.done = "1";
    nodeBudget = 1500;
    d.insertAdjacentHTML("beforeend", usesList(d.dataset.n, +d.dataset.cum!, +d.dataset.depth! + 1, new Set(JSON.parse(d.dataset.path!) as string[]), "", () => false));
  }, true);
}
