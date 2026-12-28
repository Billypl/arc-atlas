// Sekcja „Łup i nagrody”: gdzie przedmiot leży, z czego wypada i kto go daje.
import type { ArcLoot, PlaceLoot, Reward } from "../../../game/types";
import { CAP, capBar, capped } from "../../../shared/disclosure";
import { esc } from "../../../shared/dom";
import { fmt } from "../../../shared/format";
import { getLang } from "../../../shared/i18n";
import { V, idx } from "../../../shared/view";
import { t, tn } from "../texts";
import { wikiTree } from "../wiki-text";

/** Podpis i nazwy po przecinku; bez nazw nic. */
function namesLine(label: string, names: string[]): string {
  return names.length ? `<p class="zones"><span class="cap">${label}</span><span>${names.join(", ")}</span></p>` : "";
}

const linksTo = (prefix: "arc" | "place", list: (ArcLoot | PlaceLoot)[]): string[] =>
  list.map(({ id, name }) => `<a class="wl" href="#${prefix}-${id}">${esc(name[getLang()])}</a>`);

function whereCard(item: string): string {
  const { src = [], loc = [] } = idx.ITEMS[item] || {};
  const body = namesLine(t("loot.zones"), loc.map(zone => `<span class="z">${esc(zone)}</span>`))
    + namesLine(t("loot.arcs"), linksTo("arc", idx.arcsOf.get(item) || []))
    + namesLine(t("loot.places"), linksTo("place", idx.placesOf.get(item) || []))
    + (src.length ? `<div class="srclist">${wikiTree(src)}</div>` : "");
  if (!body) return "";
  const heading = `<h4>${t("loot.where")} <span class="note">${t("loot.where.note")}</span></h4>`;
  return `<section class="blk loot">${heading}${body}</section>`;
}

const rewardName = ({ quest, project }: Reward): string => quest || project || "";

function rewardRow(reward: Reward): string {
  const { quest, stage, grant, qty } = reward;
  const kind = quest ? t("head.chip.quest") : t("head.chip.project");
  const where = esc(rewardName(reward)) + (!quest && stage ? t("loot.stage", { n: stage }) : "");
  const note = grant ? `<div class="by">${t("loot.grant")}</div>` : "";
  return `<tr><td class="num"><b>${fmt(qty)}×</b></td><td>${where} <span class="muted">· ${kind}</span>${note}</td></tr>`;
}

function rewardsCard(rewards: Reward[]): string {
  if (!rewards.length) return "";
  const sorted = [...rewards].sort((a, b) => b.qty - a.qty || rewardName(a).localeCompare(rewardName(b)));
  const shown = capped("rw", sorted.length) ? sorted.slice(0, CAP) : sorted;
  const head = `<tr><th class="num">${t("th.qty")}</th><th>${t("th.for")}</th></tr>`;
  const table = `<table><thead>${head}</thead><tbody>${shown.map(rewardRow).join("")}</tbody></table>`;
  return `<section class="blk"><h4>${t("loot.rewards")} <span class="note">${tn("loot.rewards.count", rewards.length)}</span></h4>`
    + `<div class="tblwrap">${table}</div>${capBar("rw", sorted.length)}</section>`;
}

/** count: źródła z wiki i nagrody. */
export function lootSection(): { html: string; count: number } {
  const rewards = idx.rewards.get(V.cur) || [];
  const cards = whereCard(V.cur) + rewardsCard(rewards);
  if (!cards) return { html: "", count: 0 };
  const count = (idx.ITEMS[V.cur]?.src?.length ?? 0) + rewards.length;
  return { html: `<div class="sec"><h3>${t("loot.title")}</h3><div class="lootgrid">${cards}</div></div>`, count };
}
