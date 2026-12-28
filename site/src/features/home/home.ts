/*
 * Strona główna (adres bez hasha): najpierw wyszukiwarka, potem Lista, ostatnio oglądane i czego potrzebuje następny
 * poziom stołów. Pierwsza wizyta też ma sens: zamiast ostatnio oglądanych są materiały, których używa najwięcej
 * przepisów.
 */
import { nextUpgrades, type NextUpgrade } from "../../game/base";
import { calcRun } from "../../game/crafting";
import { calcAdd } from "../../game/list";
import { missingKinds } from "../../game/list-progress";
import type { Qty } from "../../game/types";
import { bindBaseToggle } from "../../shared/base-toggle";
import { $opt, esc } from "../../shared/dom";
import { fmt } from "../../shared/format";
import { icon } from "../../shared/icons";
import { shown, typeOf } from "../../shared/items";
import { nextBand } from "../../shared/next-band";
import { listChanged } from "../../shared/page";
import { BASE } from "../../shared/settings/base";
import { CALC, saveCalc } from "../../shared/settings/list";
import { opt } from "../../shared/settings/options";
import { RECENT } from "../../shared/settings/recent";
import { stampRow } from "../../shared/stamp";
import { toast } from "../../shared/toast";
import { idx } from "../../shared/view";
import { bindSearchBox, searchBox } from "./search/field";
import { sectionLinks } from "./sections";
import { t, tn } from "./texts";
import "./home.css";

/** Tyle materiałów na start widać przy pierwszej wizycie. */
const STARTERS = 10;

/** Sekcja z nagłówkiem; extra: to, co stoi obok niego. */
function section(id: string, title: string, body: string, extra = ""): string {
  return `<section class="hsec" aria-labelledby="${id}"><div class="hsec-h"><h2 id="${id}">${title}</h2>${extra}</div>${body}</section>`;
}

const empty = (text: string): string => `<p class="empty">${text}</p>`;
const rows = (items: string[], classes = "srows"): string => `<ul class="${classes}">${items.join("")}</ul>`;

function typeLabel(name: string): string {
  const type = typeOf(name);
  return esc(type === "Other" ? t("filters.other") : type);
}

/* ---------- Lista ---------- */

function listSection(): string {
  const { list } = CALC;
  if (!list.length) return section("hl-h", t("home.list"), empty(t("home.list.empty")));
  const { raw } = calcRun(idx, CALC, opt.raid);
  const { missing, total } = missingKinds(raw);
  const targets = list.map(([name, qty]) => stampRow(name, typeLabel(name), `×${fmt(qty)}`));
  const left = missing ? tn("calc.raw.left", total, { left: missing }) : t("calc.raw.all");
  const open = `<span class="note">${tn("list.targets", list.length)}</span>`
    + `<a class="btn sm" href="#list">${t("list.open")}${icon("arrow", 12)}</a>`;
  return section("hl-h", t("home.list"), `${nextBand(raw)}${rows(targets)}<p class="note">${left}</p>`, open);
}

/* ---------- ostatnio oglądane ---------- */

/** Do ilu różnych przedmiotów materiał trafia. */
const usedIn = (name: string): number => new Set((idx.byIn.get(name) || []).map(({ out }) => out)).size;

function starters(): string[] {
  const materials = [...idx.byIn.keys()].filter(name => shown(name) && idx.ITEMS[name]);
  const counted = materials.map((name): Qty => [name, usedIn(name)]).sort(([a, x], [b, y]) => y - x || a.localeCompare(b));
  return counted.slice(0, STARTERS).map(([name, count]) => stampRow(name, tn("home.usedIn", count)));
}

function recentSection(): string {
  // zapisana nazwa mogła zniknąć z danych
  const recent = RECENT.filter(name => idx.ITEMS[name] || idx.byOut.has(name) || idx.byIn.has(name));
  if (recent.length) return section("hr-h", t("home.recent"), rows(recent.map(name => stampRow(name, typeLabel(name)))));
  return section("hr-h", t("home.start"), `<p class="sub">${t("home.start.sub")}</p>${rows(starters())}`);
}

/* ---------- Moja baza ---------- */

function upgradeRow({ station, from, to, cost }: NextUpgrade): string {
  const level = from ? t("home.base.level", { from, to }) : t("home.base.build", { to });
  const title = `<span class="upg-n">${esc(station)}</span><span class="upg-l">${level}</span>`;
  if (!cost.length) return `<li class="upg"><div class="upg-h">${title}</div><p class="note">${t("calc.unlock.noData")}</p></li>`;
  const label = esc(t("home.base.add.aria", { st: `${station} ${to}` }));
  const add = `<button class="btn sm" data-upgadd="${esc(station)}" aria-label="${label}">`
    + `${icon("plus", 12)}${t("home.base.add")}</button>`;
  const materials = cost.map(([name, qty]) => stampRow(name, "", `×${fmt(qty)}`));
  return `<li class="upg"><div class="upg-h">${title}${add}</div>${rows(materials, "srows tight")}</li>`;
}

function baseSection(): string {
  const openBase = (label: string): string => `<button class="btn sm" data-openbase>${label}</button>`;
  if (!BASE.on) return section("hb-h", t("home.base"), empty(`${t("home.base.off")} ${openBase(t("home.base.setup"))}`));
  const upgrades = nextUpgrades(idx, BASE);
  const body = upgrades.length ? rows(upgrades.map(upgradeRow), "upgs") : empty(t("home.base.max"));
  return section("hb-h", t("home.base"), body, openBase(t("home.base.edit")));
}

function addMaterials(station: string): void {
  const upgrade = nextUpgrades(idx, BASE).find(next => next.station === station);
  if (!upgrade) return;
  for (const [name, qty] of upgrade.cost) calcAdd(CALC, name, qty);
  saveCalc();
  listChanged();
  toast(tn("toast.addedN", upgrade.cost.length));
  $opt(`[data-upgadd="${CSS.escape(station)}"]`)?.focus();
}

/* ---------- strona ---------- */

export function renderHome(): string {
  return `<div class="home">
    <h1 class="sr">ARC Crafting Atlas</h1>
    <div class="hsearch-w"><p class="lede">${t("home.lede")}</p>${searchBox()}</div>
    ${sectionLinks()}
    <div class="hgrid"><div class="hcol">${listSection()}${baseSection()}</div><div class="hcol">${recentSection()}</div></div>
  </div>`;
}

export function bindHome(panel: HTMLElement): void {
  bindSearchBox();
  bindBaseToggle();
  for (const button of panel.querySelectorAll<HTMLElement>("[data-upgadd]")) {
    button.onclick = () => addMaterials(button.dataset.upgadd!);
  }
}
