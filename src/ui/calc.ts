/* ---------- List: full page (#list) ---------- */
// Pełny kalkulator: cele z ilościami, „mam” na każdym poziomie, „zdobędę gotowe”, alternatywy, przepisy
// w rajdzie, moja baza (czego brakuje do odblokowania), link do udostępnienia z przywróceniem poprzedniej listy.
import { calcLacks, upgradeCost } from "../calc/base";
import { bestRecycle, calcAdd, calcRun, type Craft, type Raw } from "../calc/calc";
import { calcDecode, calcEncode, sameCalc } from "../calc/link";
import { removeTarget } from "../calc/undo";
import { albumSlots } from "../calc/list";
import { t, tn } from "../i18n";
import { BASE, BASE_BP, saveBase } from "../state/base";
import { CALC, loadPrevCalc, saveCalc, savePrevCalc } from "../state/calc";
import { opt } from "../state/options";
import { baseToggle, bindBaseToggle, renderBase } from "./base";
import { $, $opt, bp, esc, fmt, help, link, markText, needBadges, rarity, recipe, score, shown, stamp, stations, typeOf } from "./common";
import { albumLegend, clearList, haveField, missingLine, nextBand, refreshList, resetHaveAll, slotMark, undoable } from "./dock";
import { icon } from "./icons";
import { bindRaid, raidToggle } from "./raid";
import { V, idx } from "./view";

export function addToCalc(n: string, q: number): void {
  calcAdd(CALC, n, q);
  saveCalc();
}

// Linia „albo …” pod przedmiotem: półprodukty wyżej (klik = zdobędę gotowe) i recykling.
function altLine(x: Craft | Raw, withRecycle: boolean): string {
  const parts = x.alts.map(({ c, f }) => {
    const title = t("calc.alt.title", { item: c.n }) + (f < .999 ? t("calc.alt.part.title", { q: fmt(Math.round(f * x.rest)), total: fmt(x.rest), item: x.n }) : "");
    return `<button class="alt" data-keep="${esc(c.n)}" title="${esc(title)}"><b>${fmt(c.rest)}×</b> ${esc(c.n)}${f < .999 ? ` <span class="part">${t("calc.alt.part")}</span>` : ""}</button>`;
  });
  const rc = withRecycle && x.rest > 0 ? bestRecycle(idx, x.n, shown) : null;
  if (!parts.length && !rc) return "";
  return `<div class="alts">${parts.length ? `<span class="lbl">${t("calc.alt.or")}</span>${parts.join("")}` : ""}${rc ? `<span class="lbl">${parts.length ? t("calc.alt.orRecycle") : t("calc.alt.orRecycleFirst")}</span><span class="rc"><b>${fmt(Math.ceil(x.rest / rc.qty))}×</b> ${link(rc.src)} <span class="part">${t("calc.alt.perOne", { n: rc.qty })}</span></span>` : ""}</div>`;
}
function unlockBlock(crafts: Craft[]): string {
  if (!BASE.on) return "";
  const { st, bps } = calcLacks(crafts, BASE, BASE_BP);
  if (!st.size && !bps.size) return `<div class="cnote ok">${icon("check", 16)}${t("calc.unlock.ok")}</div>`;
  const items = (list: string[]) => list.map(n => link(n)).join(", ");
  const rows = [...st].map(([n, e]) => {
    const cost = upgradeCost(idx, BASE, n, e.lv);
    return `<tr><td><span class="st miss">${esc(n)} ${e.lv}</span><div class="surplus">${BASE.st[n] ? t("calc.unlock.haveLevel", { n: BASE.st[n] }) : t("calc.unlock.noStation")}</div></td><td>${items(e.items)}</td>
      <td>${cost.length ? `<div>${cost.map(([m, q]) => `<span class="nw"><b>${fmt(q)}×</b> ${link(m)}</span>`).join(" ")}</div>` : `<span class="note">${t("calc.unlock.noData")}</span>`}
      <div class="acts">${cost.length ? `<button class="btn sm" data-upg="${esc(n)}" data-lv="${e.lv}" title="${esc(t("calc.unlock.addMats.title"))}">${t("calc.unlock.addMats")}</button>` : ""}<button class="btn sm" data-setst="${esc(n)}" data-lv="${e.lv}">${t("calc.unlock.haveSt", { st: `${esc(n)} ${e.lv}` })}</button></div></td></tr>`;
  });
  for (const [b, list] of bps) rows.push(`<tr><td><span class="bp miss">${esc(b)}</span></td><td>${items(list)}</td><td><div class="acts"><button class="btn sm" data-hasbp="${esc(b)}">${t("calc.unlock.haveBp")}</button></div></td></tr>`);
  return `<section class="blk unl"><h2>${t("calc.unlock.title")} <span class="note">${t("calc.unlock.note")}</span></h2><div class="tblwrap"><table>
    <thead><tr><th>${t("th.missing")}</th><th>${t("th.neededFor")}</th><th>${t("th.upgrade")}</th></tr></thead><tbody>${rows.join("")}</tbody></table></div></section>`;
}

/* ---------- list link (#calc=...) ---------- */
export function importCalc(code: string): void {
  const { calc, bad } = calcDecode(idx, code);
  const prev = !!CALC.list.length && !sameCalc(CALC, calc);
  if (prev) savePrevCalc(CALC);
  Object.assign(CALC, calc); saveCalc();
  V.calcNotice = { n: calc.list.length, bad, prev };
  // Hash przechodzi na #list, żeby odświeżenie strony nie wczytywało listy drugi raz.
  try { history.replaceState(null, "", "#list"); } catch { location.hash = "list"; }
}
const calcUrl = () => location.href.split("#")[0] + "#calc=" + calcEncode(CALC);

/** Kopiuje link do Listy; bez schowka pokazuje pole z linkiem do skopiowania obok przycisku. */
export function shareLink(btn: HTMLElement): void {
  const url = calcUrl();
  const label = btn.querySelector("span") || btn, orig = label.textContent;
  const fallback = () => {
    const ex = $opt<HTMLInputElement>("#clink");
    if (ex) { ex.value = url; ex.focus(); ex.select(); return; }
    btn.insertAdjacentHTML("afterend", `<input class="clink" id="clink" readonly value="${esc(url)}" aria-label="${esc(t("calc.link.aria"))}">`);
    label.textContent = t("calc.link.below"); const i = $<HTMLInputElement>("#clink"); i.focus(); i.select();
  };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(() => { label.textContent = t("calc.link.copied"); setTimeout(() => { label.textContent = orig; }, 2000); }, fallback);
  else fallback();
}

function noticeLine(): string {
  if (!V.calcNotice) return "";
  const { n, bad, prev } = V.calcNotice;
  return `<div class="cnote"><span>${t("calc.notice", { items: `<b>${n}</b> ${tn("calc.notice.items", n)}` })}${bad ? ` ${t("calc.notice.bad", { n: bad })}` : ""}</span>
    ${prev ? `<button class="btn sm" id="cprev">${t("calc.notice.restore")}</button>` : ""}<button class="btn sm" id="cnclose" aria-label="${esc(t("calc.notice.close.aria"))}">${t("calc.notice.close")}</button></div>`;
}

export function renderCalc(): string {
  const cur = V.cur;
  const L = CALC.list, keep = new Set(CALC.keep), hasHave = Object.keys(CALC.have).length > 0;
  const canAdd = !!cur && idx.byOut.has(cur) && !L.some(x => x[0] === cur);
  const acts = `<div class="acts">
      ${L.length ? `<button class="btn" id="clinkb" title="${esc(t("calc.link.title"))}">${icon("link", 14)}<span>${t("list.share")}</span></button>` : ""}
      ${hasHave ? `<button class="btn" id="chave">${t("calc.resetHave")}</button>` : ""}
      ${L.length || keep.size || hasHave ? `<button class="btn" id="cclear">${t("list.clear")}</button>` : ""}</div>`;
  const head = `<div class="lhead"><h1>${t("list.title")}${L.length ? `<span>· ${tn("list.targets", L.length)}</span>` : ""}</h1>${acts}</div>`;
  const controls = `<div class="controls">
      <div class="search csearch"><svg class="ic" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true"><circle cx="7" cy="7" r="4.75"/><path d="M10.5 10.5 14 14"/></svg>
        <input id="cq" type="text" role="combobox" aria-expanded="false" aria-controls="csugg" aria-autocomplete="list" autocomplete="off" spellcheck="false" placeholder="${esc(t("calc.search.ph"))}" aria-label="${esc(t("calc.search.aria"))}">
        <ul id="csugg" class="sugg" role="listbox" aria-label="${esc(t("search.results"))}" hidden></ul></div>
      ${canAdd ? `<button class="btn" id="ccur">${icon("plus", 14)}${esc(cur)}</button>` : ""}
      ${raidToggle([...L.map(x => x[0])])}
      ${baseToggle()}
    </div>`;
  const how = help("list", t("calc.sub.short"), `<p>${t("calc.sub")}</p>`);
  if (!L.length) return `<div class="lpage">${head}${how}${noticeLine()}${controls}<p class="empty">${t("calc.empty")}</p></div>`;
  const { crafts, raw } = calcRun(idx, CALC, opt.raid);
  const targets = `<section class="blk"><h2>${t("calc.targets")}</h2><div class="tblwrap"><table class="ctbl ttbl">
    <thead><tr><th>${t("th.item")}</th><th>${t("th.howMany")}</th><th>${t("th.station")}</th><th></th></tr></thead><tbody>
    ${L.map(([n, q], i) => { const r = recipe(n); return `<tr><td>${link(n)} ${r ? bp(r) : ""}</td>
      <td><span class="cqty"><button data-step="${i}" data-d="-1" aria-label="${esc(t("calc.less"))}">${icon("minus", 14)}</button><input type="number" inputmode="numeric" min="1" step="1" value="${q}" data-qty="${i}" aria-label="${esc(t("calc.qty.aria", { item: n }))}"><button data-step="${i}" data-d="1" aria-label="${esc(t("calc.more"))}">${icon("plus", 14)}</button></span></td>
      <td>${r ? stations(r) : ""}</td><td class="act"><button class="btn sm ghost" data-del="${i}" aria-label="${esc(t("calc.remove.aria", { item: n }))}">${t("calc.remove")}</button></td></tr>`; }).join("")}
    </tbody></table></div></section>`;
  let wt = 0, val = 0, wOk = true, vOk = true;
  for (const x of raw) { const it = idx.ITEMS[x.n] || {}; if (it.weight == null) wOk = false; else wt += it.weight * x.rest; if (it.value == null) vOk = false; else val += it.value * x.rest; }
  const byN = new Map(raw.map(x => [x.n, x]));
  const album = `<section class="album" aria-labelledby="album-h">
    <div class="ah"><h2 id="album-h">${t("calc.raw")}</h2>${missingLine(raw)}</div>
    <div class="cols cap" aria-hidden="true"><span></span><span>${t("th.item")}</span><span>${t("th.have")}</span><span>${t("th.need")}</span><span>${t("th.weight")}</span><span></span></div>
    <ul class="slots">${albumSlots(raw).map(s => { const x = byN.get(s.n)!, it = idx.ITEMS[s.n] || {}; return `<li class="slot${s.full ? " full" : ""}">${slotMark(s.n, s.full)}
      <div class="main-c"><div>${link(s.n, "", true)}${keep.has(s.n) ? `<span class="kept">${t("calc.kept")}</span>` : ""} ${needBadges(s.n)}</div>${x.own && !s.full ? `<span class="surplus">${t("list.nextMore", { n: fmt(x.rest) })}</span>` : ""}${s.full ? "" : altLine(x, true)}</div>
      <span class="h">${haveField(s.n, s.need)}</span><span class="nd">${fmt(s.need)}</span>
      <span class="kg">${it.weight != null ? fmt(it.weight * x.rest) + " kg" : "—"}</span>
      <span class="act">${keep.has(s.n) ? `<button class="btn sm" data-unkeep="${esc(s.n)}" title="${esc(t("calc.unkeep.title"))}">${t("calc.unkeep")}</button>` : ""}</span></li>`; }).join("")}</ul>
    <div class="afoot">${t("calc.raw.total", { w: `<b>${wOk ? "" : "≥ "}${fmt(wt)} kg</b>`, v: `<b>${vOk ? "" : "≥ "}${fmt(val)}</b>` })}</div>
    ${albumLegend()}</section>`;
  const craftT = `<section class="blk"><h2>${t("calc.order")} <span class="note">${t("calc.order.note")}</span></h2><div class="tblwrap"><table class="ctbl crafts">
    <thead><tr><th class="num">${t("th.crafts")}</th><th>${t("th.item")}</th><th class="num">${t("th.have")}</th><th>${t("th.station")}</th><th></th></tr></thead><tbody>
    ${crafts.map(c => { const note: string[] = [];
      if (c.own) note.push(c.rest ? t("calc.order.needHave", { need: fmt(c.need), own: fmt(c.own) }) : t("calc.order.haveAll", { need: fmt(c.need) }));
      if (c.made > c.rest) note.push(t("calc.order.surplus", { made: c.made, rest: fmt(c.rest), extra: fmt(c.made - c.rest) }));
      else if (c.r.qty > 1 && c.k) note.push(t("calc.order.yields", { made: c.made }));
      return `<tr class="${c.k ? "" : "done"}"><td class="num"><b>${c.k}×</b></td><td><div style="padding-left:${Math.min(c.lvl, 6) * 14}px">${link(c.n)} ${bp(c.r)}${note.length ? `<div class="surplus">${note.join(" · ")}</div>` : ""}${c.k ? altLine(c, false) : ""}</div></td>
      <td class="num">${c.lvl ? haveField(c.n, c.need) : ""}</td>
      <td>${stations(c.r)}</td>
      <td class="act">${c.lvl ? `<button class="btn sm" data-keep="${esc(c.n)}" title="${esc(t("calc.keep.title"))}">${t("calc.keep")}</button>` : ""}</td></tr>`; }).join("")}
    </tbody></table></div></section>`;
  return `<div class="lpage">${head}${how}${noticeLine()}${controls}${nextBand(raw)}
    <div class="lgrid"><div class="lcol">${targets}${unlockBlock(crafts)}${craftT}</div><div class="lcol">${album}</div></div></div>`;
}
export function bindCalc(): void {
  const P = $("#panel"), again = () => { saveCalc(); refreshList(); };
  const cur = V.cur;
  bindRaid();
  const cc = $opt("#ccur"); if (cc) cc.onclick = () => { addToCalc(cur, 1); again(); };
  const cl = $opt("#cclear"); if (cl) cl.onclick = () => { clearList(); ($opt("#cclear") || $opt("#cq"))?.focus(); };
  const ch = $opt("#chave"); if (ch) ch.onclick = () => { resetHaveAll(); ($opt("#chave") || $opt("#cclear") || $opt("#cq"))?.focus(); };
  bindBaseToggle();
  const cn = $opt("#cnclose"); if (cn) cn.onclick = () => { V.calcNotice = null; refreshList(); };
  const cp = $opt("#cprev"); if (cp) cp.onclick = () => { Object.assign(CALC, { list: [], keep: [], have: {} }, loadPrevCalc()); V.calcNotice = null; again(); };
  const lb = $opt("#clinkb"); if (lb) lb.onclick = () => shareLink(lb);
  P.querySelectorAll<HTMLElement>("[data-upg]").forEach(b => b.onclick = () => { for (const [n, q] of upgradeCost(idx, BASE, b.dataset.upg!, +b.dataset.lv!)) addToCalc(n, q); again(); });
  P.querySelectorAll<HTMLElement>("[data-setst]").forEach(b => b.onclick = () => { BASE.st[b.dataset.setst!] = +b.dataset.lv!; saveBase(); renderBase(); again(); });
  P.querySelectorAll<HTMLElement>("[data-hasbp]").forEach(b => b.onclick = () => { BASE_BP.add(b.dataset.hasbp!); saveBase(); renderBase(); again(); });
  P.querySelectorAll<HTMLElement>("[data-step]").forEach(b => b.onclick = () => { const row = CALC.list[+b.dataset.step!]; row[1] = Math.max(1, row[1] + +b.dataset.d!); again(); });
  P.querySelectorAll<HTMLInputElement>("[data-qty]").forEach(inp => inp.onchange = () => { const v = Math.round(+inp.value); if (v >= 1) CALC.list[+inp.dataset.qty!][1] = v; again(); });
  P.querySelectorAll<HTMLElement>("[data-del]").forEach(b => b.onclick = () => {
    const i = +b.dataset.del!, n = CALC.list[i]?.[0]; if (!n) return;
    undoable(t("toast.removed", { item: `<b>${esc(n)}</b>` }), c => { removeTarget(c, i); });
    // fokus na „usuń” w wierszu, który wskoczył na to miejsce (albo na poprzedni / wyszukiwarkę)
    ($opt(`[data-del="${Math.min(i, CALC.list.length - 1)}"]`) || $opt("#cq"))?.focus();
  });
  P.querySelectorAll<HTMLElement>("[data-keep]").forEach(b => b.onclick = () => { CALC.keep.push(b.dataset.keep!); again(); });
  P.querySelectorAll<HTMLElement>("[data-unkeep]").forEach(b => b.onclick = () => { CALC.keep = CALC.keep.filter(n => n !== b.dataset.unkeep); again(); });
  // Po zmianie „mam” przerysowujemy stronę i wracamy kursorem do tego samego pola (Tab przechodzi dalej).
  P.querySelectorAll<HTMLInputElement>("[data-have]").forEach(inp => inp.onchange = () => {
    const n = inp.dataset.have!, v = Math.max(0, Math.round(+inp.value || 0));
    if (v) CALC.have[n] = v; else delete CALC.have[n];
    saveCalc();
    // change przychodzi przed przeniesieniem fokusu, więc czekamy, aż Tab/klik wskaże następny element,
    // i po przerysowaniu ustawiamy fokus na jego odpowiedniku (pole „mam” albo przycisk w tym samym wierszu).
    setTimeout(() => {
      const a = document.activeElement as HTMLElement | null, ds: DOMStringMap = a && P.contains(a) ? a.dataset : {};
      const attr = (["have", "keep", "unkeep"] as const).find(k => ds[k] != null);
      refreshList();
      const el = attr && P.querySelector<HTMLInputElement>(`[data-${attr}="${CSS.escape(ds[attr]!)}"]`);
      if (el) { el.focus(); if (el.select) el.select(); }
    }, 0);
  });
  // wyszukiwarka tylko wśród przedmiotów, które da się wytworzyć (combobox z aria-activedescendant)
  const inp = $<HTMLInputElement>("#cq"), ul = $("#csugg"); let hs: string[] = [], act = 0;
  const setOpen = (open: boolean) => { ul.hidden = !open; inp.setAttribute("aria-expanded", String(open)); if (!open) inp.removeAttribute("aria-activedescendant"); };
  const paint = () => {
    ul.querySelectorAll("li[role=option]").forEach((li, i) => li.setAttribute("aria-selected", String(i === act)));
    if (hs.length) { inp.setAttribute("aria-activedescendant", "co" + act); ul.children[act]?.scrollIntoView({ block: "nearest" }); }
  };
  const show = () => {
    const q = inp.value.trim().toLowerCase();
    if (!q) { setOpen(false); return; }
    hs = [...idx.byOut.keys()].map((n): [string, number] => [n, score(n, q)]).filter(x => x[1] >= 0).sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0])).slice(0, 12).map(x => x[0]);
    act = 0;
    ul.innerHTML = hs.length ? hs.map((n, i) => `<li role="option" id="co${i}" data-n="${esc(n)}" aria-selected="${i === 0}">${stamp(n, "row")}<span class="nm">${markText(n, q)}</span><span class="t">${esc(typeOf(n))}</span><span class="sr"> ${esc(rarity(n))}</span></li>`).join("")
      : `<li class="none" role="presentation">${t("calc.search.none", { q: esc(inp.value) })}</li>`;
    setOpen(true); paint();
  };
  const choose = (n: string) => { addToCalc(n, 1); refreshList(); const i = $opt<HTMLInputElement>("#cq"); if (i) i.focus(); };
  inp.addEventListener("input", show);
  inp.addEventListener("keydown", e => {
    if (e.key === "Escape") { setOpen(false); return; }
    if (ul.hidden || !hs.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); act = (act + (e.key === "ArrowDown" ? 1 : -1) + hs.length) % hs.length; paint(); }
    else if (e.key === "Enter") { e.preventDefault(); choose(hs[act]); }
  });
  inp.addEventListener("blur", () => setTimeout(() => setOpen(false), 120));
  ul.addEventListener("mousedown", e => { const li = (e.target as Element).closest<HTMLElement>("li[data-n]"); if (li) { e.preventDefault(); choose(li.dataset.n!); } });
}
