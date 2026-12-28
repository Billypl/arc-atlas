/* ---------- uses tree ---------- */
import type { Recipe } from "../game/types";
import { t, tn } from "../shared/i18n";
import { BASE } from "../shared/settings/base";
import { opt, saveOpt } from "../shared/settings/options";
import { renderPanel, type PanelMode } from "../shared/page";
import { ampSection } from "./amp";
import { baseToggle, bindBaseToggle } from "./base";
import { $, $opt, CAP, bp, capBar, capped, desc, esc, fmt, help, lack, link, markText, moreOpts, needBadges, pendingUps, stations, vis } from "../shared/common";
import { icon } from "../shared/icons";
import { V, idx } from "../shared/view";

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
/** Czynnik ścieżki: ile sztuk `of` bierze jeden craft wiersza (od bieżącego przedmiotu na zewnątrz). */
type Fac = [per: number, of: string];
const prod = (fx: Fac[]) => fx.reduce((a, [q]) => a * q, 1);
/*
 * Kolumna „Ile”: czynniki od wiersza do bieżącego przedmiotu (własny pierwszy), np. Combat Mk. 3 pod Advanced
 * Electrical Components na stronie Electrical Components: „2 × 2”. Ogon to rachunek wiersza wyżej, więc przy
 * wyrównaniu do prawej stoi dokładnie pod nim, a nowy czynnik dochodzi z lewej.
 */
function mathCell(fx: Fac[], yields: number): string {
  const out = [...fx].reverse(), cur = V.cur, tot = prod(fx);
  const nums = out.map(([q], i) => `<span class="${i ? "f" : "f own"}">${fmt(q)}</span>`).join(`<span class="op">×</span>`);
  const said = out.length === 1 ? t("uses.math.one", { q: fmt(out[0][0]), item: cur })
    : out.map(([q, of], i) => t(i ? "uses.math.step" : "uses.math.first", { q: fmt(q), item: of })).join(" ") + " " + t("uses.math.total", { q: fmt(tot), item: cur });
  const title = said + (yields > 1 ? ` ${t("uses.recipeYields", { n: yields })}` : "");
  return `<span class="uc-m" title="${esc(title)}"><span class="sr">${esc(title)}</span><span aria-hidden="true">${nums}</span></span>`
    + `<span class="uc-t" aria-hidden="true">${out.length > 1 ? `<span class="op">=</span>` : ""}<b>${fmt(tot)}</b></span>`;
}
function usesNode(c: UseChild, fx: Fac[], depth: number, path: Set<string>, f: string, autoOpen: AutoOpen): string {
  const n = c.r.out, own: Fac[] = [...fx, [c.per, c.parent!]];
  const kids = usesChildren(n, path);
  // jeden wiersz w siatce: przedmiot (wcięcie drzewa w kolumnie) · ile · razem · stół · uwagi
  const name = link(n, `title="${esc(n)}"`).replace(`<span class="nm">${esc(n)}</span>`, `<span class="nm">${markText(n, f)}</span>`);
  // uwagi w jednej linii: blueprint pierwszy (nigdy nie znika, najwyżej się skraca), plakietki, „N dalej”;
  // co się nie mieści, zostaje w podpowiedzi komórki
  const tags = (more: string) => {
    const g = `${bp(c.r)}${needBadges(n)}${more}`;
    const said = g.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    return `<span class="uc-g"${said ? ` title="${esc(said)}"` : ""}>${g}</span>`;
  };
  const cells = (lead: string, more = "") => `<span class="uc-i">${lead}${name}</span>${mathCell(own, c.r.qty)}<span class="uc-x"><span class="uc-s"${c.r.stations.length ? ` title="${esc(c.r.stations.join(" / "))}"` : ""}>${stations(c.r)}</span>${tags(more)}</span>`;
  const style = `style="--d:${depth - 1}"`;
  if (!kids.length) return `<li><div class="row ur" ${style}>${cells(`<span class="leafpad"></span>`)}</div></li>`;
  const open = autoOpen(n, depth);
  const data = `data-n="${esc(n)}" data-fx="${esc(JSON.stringify(own))}" data-depth="${depth}" data-path="${esc(JSON.stringify([...path, n]))}"`;
  let inner = "";
  if (open && nodeBudget > 0) inner = usesList(n, own, depth + 1, new Set([...path, n]), f, autoOpen);
  return `<li><details ${open ? "open" : ""} ${data} ${inner ? 'data-done="1"' : ""}><summary class="row ur" ${style}>${cells(`<span class="tw">${icon("chevron", 14)}</span>`, `<span class="q">${t("uses.further", { n: kids.length })}</span>`)}</summary>${inner}</details></li>`;
}
const matches = (n: string, f: string) => n.toLowerCase().includes(f) || [...desc(n)].some(x => x.toLowerCase().includes(f));
function usesList(n: string, fx: Fac[], depth: number, path: Set<string>, f: string, autoOpen: AutoOpen, limit = Infinity): string {
  let kids = usesChildren(n, path);
  if (f) kids = kids.filter(c => matches(c.r.out, f));
  kids = kids.slice(0, limit);
  if (!kids.length) return "";
  nodeBudget -= kids.length;
  return `<ul>${kids.map(c => usesNode({ ...c, parent: n }, fx, depth, path, f, autoOpen)).join("")}</ul>`;
}

/** Prawa kolumna Przeglądu („Do czego idzie”): amplifikacje i łańcuch craftingu; count: wszystkie zastosowania. */
export function renderUses(mode: PanelMode): { html: string; count: number } {
  return { html: ampSection() + renderChain(mode), count: desc(V.cur).size + ampCount(V.cur) };
}
export const ampCount = (n: string): number => (idx.ampUse.get(n) || []).length + (n === "Research Points" ? 0 : (idx.resUse.get(n) || []).length);

function renderChain(mode: PanelMode): string {
  const cur = V.cur;
  const direct = (idx.byIn.get(cur) || []).filter(r => vis(r.out));
  const all = desc(cur);
  const nonCraft = pendingUps(cur).length + (idx.projs.get(cur) || []).length + (idx.quests.get(cur) || []).length + ampCount(cur);
  if (!direct.length) {
    return `<div class="sec"><h3>${t("uses.chain")}</h3><p class="empty">${t("uses.noRecipe", { item: `<b>${esc(cur)}</b>` })}${nonCraft ? ` ${t("uses.noRecipe.needed")}` : (idx.recFrom.has(cur) ? ` ${t("uses.noRecipe.sellRecycle")}` : ` ${t("uses.noRecipe.sell")}`)}</p></div>`;
  }
  const f = V.treeFilter.trim().toLowerCase();
  const autoOpen: AutoOpen = mode === "all" ? () => true
    : f ? (n) => !n.toLowerCase().includes(f) || matches(n, f)
    : (_n, d) => d === 1 && all.size <= 40;
  nodeBudget = mode === "all" ? 4000 : 1500;
  // pierwszy poziom: najwyżej CAP wierszy, chyba że filtr albo „Rozwiń wszystko” (ono też zdejmuje limit)
  const top = usesChildren(cur, new Set([cur])).filter(c => !f || matches(c.r.out, f)).length;
  const cap = !f && capped("uses", top);
  const list = usesList(cur, [], 1, new Set([cur]), f, autoOpen, cap ? CAP : Infinity), now = nowOnly();
  const none = !f && now ? t("uses.none.now", { item: `<b>${esc(cur)}</b>` })
    : (now ? t("uses.none.filterNow", { q: esc(V.treeFilter) }) : t("uses.none.filter", { q: esc(V.treeFilter) }));
  const directN = new Set(direct.map(r => r.out)).size;
  const it = `<b>${esc(cur)}</b>`;
  const more = moreOpts("uses", BASE.on ? 1 + (opt.nowOnly ? 1 : 0) : 0, `${baseToggle()}
      ${BASE.on ? `<label class="ctl" for="nowonly" title="${esc(t("uses.nowOnly.title"))}"><input type="checkbox" id="nowonly" ${opt.nowOnly ? "checked" : ""}> ${t("uses.nowOnly")}</label>` : ""}`);
  // nagłówki kolumn raz nad drzewem (wiersze to nie tabela, więc dla czytników zostaje opis w komórkach)
  const head = `<div class="row ur uhead" aria-hidden="true"><span class="uc-i">${t("th.item")}</span><span class="uc-m" title="${esc(t("uses.col.qty.title"))}">${t("th.qty")}</span><span class="uc-t" title="${esc(t("uses.col.total.title", { item: cur }))}">${t("uses.col.total")}</span><span class="uc-x"><span class="uc-s">${t("th.station")}</span><span class="uc-g">${t("uses.col.notes")}</span></span></div>`;
  return `<div class="sec">
    <h3>${t("uses.chain")}</h3>
    ${help("uses", t("uses.line", { item: it, direct: tn("uses.sub.direct", directN), all: tn("uses.sub.all", all.size) }), `<p>${t("uses.how", { item: it })}</p>`)}
    <div class="blk uses-chain">
      <div class="controls">
        <label class="ctl" for="tf">${t("uses.filter")} <input id="tf" type="search" placeholder="${esc(t("uses.filter.ph"))}" value="${esc(V.treeFilter)}"></label>
        <span class="grp"><button class="btn sm" id="expand">${t("uses.expand")}</button><button class="btn sm" id="collapse">${t("uses.collapse")}</button></span>
        ${more}
      </div>
      <div class="tree utree">${list ? head + list : `<p class="empty">${none}</p>`}</div>
      ${f ? "" : capBar("uses", top)}
    </div>
  </div>`;
}
export function bindUses(): void {
  const tf = $opt<HTMLInputElement>("#tf");
  if (!tf) return;
  tf.addEventListener("input", () => {
    V.treeFilter = tf.value; const pos = tf.selectionStart;
    renderPanel(); const el = $<HTMLInputElement>("#tf"); el.focus(); el.setSelectionRange(pos, pos);
  });
  $("#expand").onclick = () => { V.uncap.add("uses"); renderPanel("all"); };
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
    d.insertAdjacentHTML("beforeend", usesList(d.dataset.n, JSON.parse(d.dataset.fx!) as Fac[], +d.dataset.depth! + 1, new Set(JSON.parse(d.dataset.path!) as string[]), "", () => false));
  }, true);
}
