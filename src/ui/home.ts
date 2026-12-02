/* ---------- home: search first, then your List, recently viewed, what your base needs next ---------- */
// Trasa bez hasha (albo z nieznanym hashem). Pierwsza wizyta (nic nie zapisane) też ma sens: zamiast
// „ostatnio oglądanych” są materiały, których używa najwięcej przepisów (policzone z danych wiki).
import { nextUpgrades } from "../calc/base";
import { calcAdd, calcRun } from "../calc/calc";
import { missingKinds } from "../calc/list";
import { t, tn } from "../i18n";
import { BASE } from "../state/base";
import { CALC, saveCalc } from "../state/calc";
import { opt } from "../state/options";
import { RECENT } from "../state/recent";
import { bindBaseToggle } from "./base";
import { $, $opt, esc, fmt, shown, stampRow, typeOf } from "./common";
import { nextBand, refreshList, toast } from "./dock";
import { icon } from "./icons";
import { bindHomeSearch } from "./search";
import { idx } from "./view";

const typeLabel = (n: string): string => { const ty = typeOf(n); return esc(ty === "Other" ? t("filters.other") : ty); };

/** Materiały, których używa najwięcej różnych przepisów (pierwsza wizyta: od czego zacząć). */
function mostUsed(k: number): string[] {
  return [...idx.byIn].filter(([n]) => shown(n) && idx.ITEMS[n]).map(([n, rs]): [string, number] => [n, new Set(rs.map(r => r.out)).size])
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, k).map(x => x[0]);
}

function listSec(): string {
  const L = CALC.list;
  const head = `<div class="hsec-h"><h2 id="hl-h">${t("home.list")}</h2>${L.length ? `<span class="note">${tn("list.targets", L.length)}</span><a class="btn sm" href="#list">${t("list.open")}${icon("arrow", 12)}</a>` : ""}</div>`;
  if (!L.length) return `<section class="hsec" aria-labelledby="hl-h">${head}<p class="empty">${t("home.list.empty")}</p></section>`;
  const { raw } = calcRun(idx, CALC, opt.raid);
  const { missing, total } = missingKinds(raw);
  return `<section class="hsec" aria-labelledby="hl-h">${head}${nextBand(raw)}
    <ul class="srows">${L.map(([n, q]) => stampRow(n, typeLabel(n), `×${fmt(q)}`)).join("")}</ul>
    <p class="note">${missing ? tn("calc.raw.left", total, { left: missing }) : t("calc.raw.all")}</p></section>`;
}

function recentSec(): string {
  const rec = RECENT.filter(n => idx.ITEMS[n] || idx.byOut.has(n) || idx.byIn.has(n));
  if (rec.length) return `<section class="hsec" aria-labelledby="hr-h"><div class="hsec-h"><h2 id="hr-h">${t("home.recent")}</h2></div>
    <ul class="srows">${rec.map(n => stampRow(n, typeLabel(n))).join("")}</ul></section>`;
  return `<section class="hsec" aria-labelledby="hr-h"><div class="hsec-h"><h2 id="hr-h">${t("home.start")}</h2></div>
    <p class="sub">${t("home.start.sub")}</p>
    <ul class="srows">${mostUsed(10).map(n => stampRow(n, tn("home.usedIn", new Set((idx.byIn.get(n) || []).map(r => r.out)).size))).join("")}</ul></section>`;
}

function baseSec(): string {
  const head = `<div class="hsec-h"><h2 id="hb-h">${t("home.base")}</h2>${BASE.on ? `<button class="btn sm" data-openbase>${t("home.base.edit")}</button>` : ""}</div>`;
  if (!BASE.on) return `<section class="hsec" aria-labelledby="hb-h">${head}<p class="empty">${t("home.base.off")} <button class="btn sm" data-openbase>${t("home.base.setup")}</button></p></section>`;
  const ups = nextUpgrades(idx, BASE);
  if (!ups.length) return `<section class="hsec" aria-labelledby="hb-h">${head}<p class="empty">${t("home.base.max")}</p></section>`;
  const rows = ups.map(u => `<li class="upg">
      <div class="upg-h"><span class="upg-n">${esc(u.station)}</span><span class="upg-l">${u.from ? t("home.base.level", { from: u.from, to: u.to }) : t("home.base.build", { to: u.to })}</span>
        ${u.cost.length ? `<button class="btn sm" data-upgadd="${esc(u.station)}" aria-label="${esc(t("home.base.add.aria", { st: `${u.station} ${u.to}` }))}">${icon("plus", 12)}${t("home.base.add")}</button>` : ""}</div>
      ${u.cost.length ? `<ul class="srows tight">${u.cost.map(([n, q]) => stampRow(n, "", `×${fmt(q)}`)).join("")}</ul>` : `<p class="note">${t("calc.unlock.noData")}</p>`}</li>`).join("");
  return `<section class="hsec" aria-labelledby="hb-h">${head}<ul class="upgs">${rows}</ul></section>`;
}

export function renderHome(): string {
  return `<div class="home">
    <h1 class="sr">ARC Crafting Atlas</h1>
    <div class="hsearch-w">
      <p class="lede">${t("home.lede")}</p>
      <div class="search big" id="hsearch">
        ${icon("search", 20)}
        <input id="hq" type="search" role="combobox" aria-expanded="false" aria-controls="hsugg" aria-autocomplete="list" autocomplete="off" spellcheck="false" placeholder="${esc(t("home.search.ph"))}" aria-label="${esc(t("search.aria"))}">
        <ul id="hsugg" class="sugg" role="listbox" aria-label="${esc(t("search.results"))}" hidden></ul>
      </div>
    </div>
    <div class="hgrid"><div class="hcol">${listSec()}${baseSec()}</div><div class="hcol">${recentSec()}</div></div>
  </div>`;
}

export function bindHome(): void {
  bindHomeSearch();
  bindBaseToggle();
  const P = $("#panel");
  P.querySelectorAll<HTMLElement>("[data-upgadd]").forEach(b => b.onclick = () => {
    const u = nextUpgrades(idx, BASE).find(x => x.station === b.dataset.upgadd);
    if (!u) return;
    for (const [n, q] of u.cost) calcAdd(CALC, n, q);
    saveCalc(); refreshList();
    toast(tn("toast.addedN", u.cost.length));
    $opt<HTMLElement>(`[data-upgadd="${CSS.escape(u.station)}"]`)?.focus();
  });
}
