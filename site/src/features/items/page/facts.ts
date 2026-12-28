// Fakty pod nagłówkiem przedmiotu: statystyki broni, craft, rozbiórka, recykling, łup i miejsca na mapie.
import { slug } from "../../../game/names";
import type { Qty, Recipe, RecycleType } from "../../../game/types";
import { worth } from "../../../game/verdict";
import { bp } from "../../../shared/badges";
import { esc } from "../../../shared/dom";
import { fmt } from "../../../shared/format";
import { getLang } from "../../../shared/i18n";
import { link } from "../../../shared/links";
import { spotLinks } from "../../../shared/loot-map";
import { idx, loot } from "../../../shared/view";
import { weaponFacts } from "../../../shared/weapon-facts";
import { t } from "../texts";
import { wikiLine } from "../wiki-text";

type Fact = [label: string, body: string];

/** Tyle źródeł łupu i nazw questów mieści się w faktach; reszta jest niżej na stronie. */
const LOOT_LINES = 2;
const REWARD_NAMES = 3;

const quiet = (text: string): string => `<span class="m">${text}</span>`;
const aside = (text: string): string => " " + quiet(`· ${text}`);

const quantities = (list: Qty[]): string =>
  list.map(([name, qty]) => `<span class="nw"><span class="qn">${fmt(qty)}×</span> ${link(name, "", true)}</span>`).join(" + ");

/** „ · warte 640”; pusto, gdy którejś wartości nie znamy. */
function worthOf(list: Qty[]): string {
  const value = worth(idx, list);
  return value == null ? "" : aside(t("facts.worth", { v: fmt(value) }));
}

/** Wartość składników tylko przy jedynym przepisie: przy kilku byłaby to loteria. */
function craftLine(recipe: Recipe, isOnly: boolean): string {
  const { stations, in: ingredients, qty, blueprint, skill } = recipe;
  const station = stations.length ? `<b>${stations.map(esc).join(" / ")}</b> ${quiet("·")} ` : "";
  return `<div>${station}${quantities(ingredients)}`
    + (qty > 1 ? aside(t("facts.makes", { n: qty })) : "")
    + (blueprint ? ` ${bp(recipe)}` : "")
    + (skill ? aside(esc(skill)) : "")
    + (isOnly ? worthOf(ingredients) : "")
    + "</div>";
}

function craftFact(item: string): Fact {
  const recipes = idx.byOut.get(item) || [];
  const lines = recipes.map(recipe => craftLine(recipe, recipes.length === 1));
  return [t("facts.craft"), lines.join("") || quiet(t("sum.cantCraft"))];
}

function breakdown(item: string, type: RecycleType, where: string): string {
  const entry = (idx.recFrom.get(item) || []).find(recycle => recycle.type === type);
  return entry ? `${quiet(`${where} ·`)} ${quantities(entry.out)}${worthOf(entry.out)}` : "";
}

/** Rozbiórkę w rajdzie pokazujemy, gdy jest; o recyklingu mówimy zawsze. */
function breakdownFacts(item: string): Fact[] {
  const salvage = breakdown(item, "salvaging", t("facts.inRaid"));
  const recycle = breakdown(item, "recycling", t("facts.inBase")) || quiet(t("sum.cantRecycle"));
  return salvage ? [[t("facts.salvage"), salvage], [t("facts.recycle"), recycle]] : [[t("facts.recycle"), recycle]];
}

function rewardLine(item: string): string {
  const rewards = idx.rewards.get(item) || [];
  if (!rewards.length) return "";
  const names = [...new Set(rewards.map(({ quest, project }) => quest || project || ""))].filter(Boolean);
  const list = names.slice(0, REWARD_NAMES).map(esc).join(", ") + (names.length > REWARD_NAMES ? "…" : "");
  return `<div>${quiet(t("facts.rewards", { list }))}</div>`;
}

function lootFact(item: string): Fact[] {
  const { src = [], loc = [] } = idx.ITEMS[item] || {};
  const lines = src.map(wikiLine);
  const body = lines.slice(0, LOOT_LINES).map(line => `<div>${line}</div>`).join("")
    + (loc.length ? `<div>${quiet(`${t("loot.zones")} ·`)} ${loc.map(esc).join(", ")}</div>` : "")
    + rewardLine(item)
    + (lines.length > LOOT_LINES ? `<div class="m">${t("facts.more")}</div>` : "");
  return body ? [[t("facts.loot"), body]] : [];
}

function mapFact(item: string): Fact[] {
  const spots = spotLinks(loot, slug(item), getLang());
  if (!spots.length) return [];
  const links = spots.map(({ href, name, n }) => `<a href="${esc(href)}">${esc(name)} <b>${fmt(n)}</b></a>`);
  return [[t("facts.map"), `<div class="spots">${links.join("")}</div><div class="m">${t("facts.map.note")}</div>`]];
}

export function facts(item: string): string {
  const stats = weaponFacts(item);
  const list: Fact[] = [
    ...(stats ? [[t("facts.stats"), stats] satisfies Fact] : []),
    craftFact(item),
    ...breakdownFacts(item),
    ...lootFact(item),
    ...mapFact(item),
  ];
  const rows = list.map(([label, body]) => `<dt class="cap">${label}</dt><dd>${body}</dd>`);
  return `<dl class="facts" aria-label="${esc(t("facts.aria"))}">${rows.join("")}</dl>`;
}
