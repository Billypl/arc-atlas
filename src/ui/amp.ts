/* ---------- amplifications (weapons at level V) ---------- */
import type { Amp, Qty, Research } from "../data/types";
import { push, slug } from "../data/util";
import { t, tn } from "../i18n";
import { $, $opt, CAP, capBar, capped, esc, fmt, link, stamp, stampRow } from "./common";
import { addToList } from "./dock";
import { icon } from "./icons";
import { srcText } from "./sources";
import { conflictText, fxList } from "./gear";
import { V, idx } from "./view";

// Badanie odblokowujące amplifikację: po nazwie projektu, a gdy wiki ma w niej literówkę, po tym, co odblokowuje.
export const ampLink = (a: string): string => idx.AMPS.has(a) ? `<a class="wl" href="#amp-${slug(a)}">${esc(a)}</a>` : esc(a);
const resFor = (a: Amp): Research[] => (a.research && idx.resBy.get(a.research)) || idx.resBy.get("→" + a.amp) || [];
const costLine = (list: { item: string; qty: number }[]): string => list.map(x => `<span class="nw"><b>${fmt(x.qty)}×</b> ${x.item === "Research Points" ? esc(x.item) : link(x.item)}</span>`).join(" ");
function resCell(a: Amp): string {
  const r = resFor(a);
  if (!r.length) return a.research ? esc(a.research) : `<span class="note">${t("amp.noResearch")}</span>`;
  return `${esc(r[0].project)}<div class="by">${costLine(r)}</div>`;
}
export function ampSection(): string {
  const cur = V.cur;
  const out: string[] = [];
  const uses = idx.ampUse.get(cur) || [];
  if (uses.length) out.push(`<section class="blk"><h4>${t("amp.weapons")} <span class="note">${t("amp.weapons.note")}</span></h4><div class="tblwrap"><table>
    <thead><tr><th class="num">${t("th.qty")}</th><th>${t("th.weapon")}</th><th>${t("th.amp")}</th><th>${t("th.researchFirst")}</th><th>${t("th.requires")}</th></tr></thead><tbody>
    ${(capped("ampw", uses.length) ? uses.slice(0, CAP) : uses).map(a => `<tr><td class="num"><b>${a.qty}×</b></td><td>${link(a.weapon)}</td><td>${ampLink(a.amp)}</td><td>${resCell(a)}</td><td>${a.requires ? ampLink(a.requires) : "—"}</td></tr>`).join("")}
    </tbody></table></div>${capBar("ampw", uses.length)}</section>`);
  const res = cur === "Research Points" ? [] : idx.resUse.get(cur) || [];
  if (res.length) out.push(`<section class="blk"><h4>${t("amp.research")} <span class="note">${t("amp.research.note")}</span></h4><div class="tblwrap"><table>
    <thead><tr><th class="num">${t("th.qty")}</th><th>${t("th.project")}</th><th>${t("th.unlocks")}</th><th>${t("th.fullCost")}</th></tr></thead><tbody>
    ${(capped("ampr", res.length) ? res.slice(0, CAP) : res).map(r => `<tr><td class="num"><b>${fmt(r.qty)}×</b></td><td>${esc(r.project)}</td><td>${r.unlocks ? ampLink(r.unlocks) : "—"}</td><td>${costLine(idx.resBy.get(r.project) || [])}</td></tr>`).join("")}
    </tbody></table></div>${capBar("ampr", res.length)}</section>`);
  const own = idx.ampOf.get(cur) || [];
  if (own.length) {
    const by = new Map<string, Amp[]>(); for (const a of own) push(by, a.amp, a);
    out.push(`<section class="blk"><h4>${t("amp.own")} <span class="note">${t("amp.own.note")}</span></h4><div class="tblwrap"><table>
      <thead><tr><th>${t("th.amp")}</th><th>${t("th.materials")}</th><th>${t("th.researchFirst")}</th><th>${t("th.requires")}</th></tr></thead><tbody>
      ${[...by].map(([amp, list]) => `<tr><td>${ampLink(amp)}</td><td>${costLine(list)}</td><td>${resCell(list[0])}</td><td>${list[0].requires ? ampLink(list[0].requires) : "—"}</td></tr>`).join("")}
      </tbody></table></div></section>`);
  }
  return out.length ? `<div class="sec"><h3>${t("amp.title")}</h3><p class="sub">${t("amp.sub")}</p><div class="recipes">${out.join("")}</div></div>` : "";
}

/* ---------- amplification page ---------- */
// Wszystko o jednej amplifikacji w kolejności, w jakiej się ją zdobywa: zadanie (krok 1 badania),
// koszt badania (krok 2), potem materiały na każdą broń V, na którą pasuje. Amplifikacja nie jest przedmiotem,
// więc nie ma znaczka; znaczki mają przedmioty (koszt, broń, materiały).
const qtyItem = ([n, q]: Qty): string => `<span class="nw"><b>${fmt(q)}×</b> ${idx.ITEMS[n] ? link(n) : esc(n)}</span>`;
export function renderAmpPage(): void {
  const name = V.ampCur!, list = idx.AMPS.get(name) || [];
  const res = (list.length ? resFor(list[0]) : []).length ? resFor(list[0]) : (idx.resBy.get("→" + name) || []);
  const project = res.length ? res[0].project : (list.find(a => a.research) || { research: undefined }).research;
  const task = (res.find(r => r.task) || { task: undefined }).task || [];
  const needs = new Set(list.map(a => a.requires).filter((x): x is string => !!x));
  const ledTo = [...idx.AMPS].filter(([, l]) => l.some(a => a.requires === name)).map(([n]) => n);
  const by = new Map<string, Amp[]>(); for (const a of list) push(by, a.weapon, a);
  const sep = `<span class="sl" aria-hidden="true">·</span>`;
  $("#head").innerHTML = `<nav class="crumb cap" aria-label="${esc(t("crumb.aria"))}"><a href="#amps">${t("crumb.amps")}</a><span aria-hidden="true">/</span><span>${t("ampPage.kicker")}</span></nav>
    <div class="ahead">
    <h1>${esc(name)}</h1>
    <p class="meta"><span>${t("ampPage.where")}</span>${sep}<span>${tn("ampPage.weaponsN", by.size)}</span>${sep}<span class="wls">${t("ampPage.wiki")}
      <a class="wl" href="https://arcraiders.wiki/wiki/Amplified_Weapons" target="_blank" rel="noopener">Amplified Weapons${icon("external", 12)}</a>,
      <a class="wl" href="https://arcraiders.wiki/wiki/Amplified_Research" target="_blank" rel="noopener">Amplified Research${icon("external", 12)}</a></span></p>
    ${needs.size || ledTo.length ? `<p class="meta">${needs.size ? `<span>${list.every(a => a.requires) ? t("ampPage.needsFirst") : t("ampPage.needsSome")}: ${[...needs].map(ampLink).join(", ")}</span>` : ""}${needs.size && ledTo.length ? sep : ""}${ledTo.length ? `<span>${t("ampPage.opens")}: ${ledTo.map(ampLink).join(", ")}</span>` : ""}</p>` : ""}
    </div>`;
  document.title = `${name} · ARC Raiders Crafting Atlas`;
  const step = (n: number, title: string, body: string, act = "") => `<section class="sec astep" aria-labelledby="astep-${n}"><div class="astep-h"><h2 id="astep-${n}"><span class="stp">${n}</span>${title}</h2>${act}</div>${body}</section>`;
  const s1 = project
    ? step(1, t("ampPage.unlockProject", { project: esc(project) }), task.length
      ? `<ul class="task">${task.map(x => /^\(.*\)$/.test(x) ? `<li class="tnote">${srcText(x)}</li>` : `<li>${srcText(x)}</li>`).join("")}</ul>`
      : `<p class="empty">${t("ampPage.noTask")}</p>`)
    : step(1, t("ampPage.unlock"), `<p class="empty">${t("ampPage.noResearch")}</p>`);
  const cost = res.filter(r => r.item !== "Research Points");
  const s2 = res.length
    ? step(2, t("ampPage.learnAt"), `<ul class="srows tight">${res.map(r => idx.ITEMS[r.item] ? stampRow(r.item, "", `×${fmt(r.qty)}`) : `<li><span class="srow"><span class="nostamp" aria-hidden="true"></span><span class="sn">${esc(r.item)}</span><span class="st-q">×${fmt(r.qty)}</span></span></li>`).join("")}</ul>
      ${cost.length ? `<div class="acts-l"><button class="btn sm" id="amp-res">${icon("plus", 12)}${t("head.addCalc")}</button></div>` : ""}`)
    : step(2, t("ampPage.learn"), `<p class="empty">${project ? t("ampPage.noCost") : t("ampPage.nothing")}</p>`);
  const weapon = (w: string, l: Amp[]) => `<li class="wpn">
      <div class="wpn-n">${idx.ITEMS[w] ? `<a class="srow" href="#${slug(w)}">${stamp(w, "row")}<span class="sn">${esc(w)}</span></a>` : `<span class="sn">${esc(w)}</span>`}</div>
      <div class="wpn-m">${l.map(a => qtyItem([a.item, a.qty])).join("")}${l[0].requires ? `<span class="req">${t("th.requires")}: ${ampLink(l[0].requires)}</span>` : ""}</div>
      <div class="wpn-a"><button class="btn sm" data-ampcalc="${esc(w)}" aria-label="${esc(t("ampPage.addWeapon.title", { weapon: w }))}" title="${esc(t("ampPage.addWeapon.title", { weapon: w }))}">${icon("plus", 12)}${t("head.addCalc")}</button></div>${wfx(w)}</li>`;
  // co ta amplifikacja robi na tej broni (efekty bywają różne na różnych broniach) i co wyklucza
  const wfx = (w: string): string => {
    const all = idx.ampFx.get(w) || [], f = all.find(x => x.amp === name);
    if (!f) return "";
    const con = new Set(f.conflicts); for (const b of all) if (b.conflicts.includes(name)) con.add(b.amp);
    const fx = fxList(f.fx);
    return fx || con.size ? `<div class="wpn-fx">${fx}${con.size ? `<p class="req">${t("gear.conflicts")}: ${[...con].map(c => /\sMod$/i.test(c) ? `<b>${esc(conflictText(c))}</b>` : ampLink(c)).join(", ")}</p>` : ""}</div>` : "";
  };
  const s3 = step(3, t("ampPage.fit"), by.size
    ? `<p class="sub">${t("ampPage.fit.note")}</p><ul class="wpns">${[...by].map(([w, l]) => weapon(w, l)).join("")}</ul>`
    : `<p class="empty">${t("ampPage.noWeapons")}</p>`);
  const panel = $("#panel");
  panel.innerHTML = `<div class="asteps">${s1}${s2}${s3}</div>`;
  // jak „Dodaj do Listy” na stronie przedmiotu: bez przechodzenia na Listę, z komunikatem
  const toCalc = (items: Qty[]) => addToList(items);
  const rb = $opt("#amp-res"); if (rb) rb.onclick = () => toCalc(cost.map((r): Qty => [r.item, r.qty]));
  panel.querySelectorAll<HTMLElement>("[data-ampcalc]").forEach(b => b.onclick = () => toCalc([[b.dataset.ampcalc!, 1], ...by.get(b.dataset.ampcalc!)!.map((a): Qty => [a.item, a.qty])]));
}
