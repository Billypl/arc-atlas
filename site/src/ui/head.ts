/* ---------- item head: name, verdict band, facts, "don't sell" ---------- */
// Kolejność odpowiada temu, jak gracz czyta stronę: nazwa i znaczek, werdykt (sprzedać czy rozłożyć), do czego
// trzeba go zachować, a pod spodem fakty: craft, rozbiórka, recykling, łup.
import { verdict, worth } from "../game/verdict";
import { spotLinks } from "../shared/loot-map";
import type { Qty, SrcNode } from "../game/types";
import { slug } from "../game/names";
import { getLang, t, tn } from "../shared/i18n";
import { $, $opt, bp, esc, fmt, link, pendingUps, rarityText, stamp, wikiUrl } from "../shared/common";
import { typeHash } from "../shared/route";
import { icon } from "../shared/icons";
import { addToList } from "../shared/add-to-list";
import { weaponFacts } from "../shared/weapon-facts";
import { srcText } from "./sources";
import { V, idx, loot } from "../shared/view";

const KEEP_SHOWN = 6;

interface KeepRow { name: string; sub: string; qty: string }

/** Wszystko, do czego przedmiot jest potrzebny poza craftingiem (stoły, projekty, questy, amplifikacje, badania). */
function keepRows(cur: string): KeepRow[] {
  const rows: KeepRow[] = [];
  // ulepszenia stołów, które już masz (Moja baza), nie wymagają tego przedmiotu
  for (const u of pendingUps(cur)) rows.push({ name: `${esc(u.station)} ${u.level}`, sub: t("head.chip.station"), qty: fmt(u.qty) });
  // projekt z kilkoma etapami: jeden wiersz na etap (etapy robi się po kolei)
  const pj = new Map<string, { stage: number; qty: number }[]>();
  for (const p of idx.projs.get(cur) || []) {
    const list = pj.get(p.project) || [];
    const same = list.find(x => x.stage === p.stage);
    if (same) same.qty += p.qty; else list.push({ stage: p.stage, qty: p.qty });
    pj.set(p.project, list);
  }
  for (const [p, list] of pj) for (const s of list.sort((a, b) => a.stage - b.stage))
    rows.push({ name: esc(p), sub: s.stage ? `${t("head.chip.project")} · ${t("keep.stage", { n: s.stage })}` : t("head.chip.project"), qty: fmt(s.qty) });
  for (const q of idx.quests.get(cur) || []) rows.push({ name: esc(q.quest), sub: t("head.chip.quest"), qty: fmt(q.qty) });
  for (const a of idx.ampUse.get(cur) || []) rows.push({ name: `${esc(a.weapon)} · ${esc(a.amp)}`, sub: t("head.chip.amp"), qty: fmt(a.qty) });
  if (cur !== "Research Points") for (const rs of idx.resUse.get(cur) || []) rows.push({ name: esc(rs.project), sub: t("head.chip.research"), qty: fmt(rs.qty) });
  return rows;
}

const qtyList = (list: Qty[], per = 1): string =>
  list.map(([n, q]) => `<span class="nw"><span class="qn">${fmt(q / per)}×</span> ${link(n, "", true)}</span>`).join(" + ");

// Łup w jednej, dwóch linijkach: gałęzie z wiki spłaszczone do „Scavenging · ARC: Bastion, Leaper…”.
function lootLines(src: SrcNode[]): string[] {
  const flat = (node: SrcNode): string => {
    const [x, kids] = node;
    if (!kids.length) return srcText(x);
    const inner = kids.map(k => k[1].length ? `${srcText(k[0])}: ${k[1].map(g => srcText(g[0])).join(", ")}` : srcText(k[0]));
    return `<span class="m">${srcText(x)} ·</span> ${inner.join("; ")}`;
  };
  return src.map(flat);
}

function factsList(cur: string): string {
  const it = idx.ITEMS[cur] || {};
  const recs = idx.byOut.get(cur) || [];
  const rows = idx.recFrom.get(cur) || [];
  const out: string[] = [];
  const dd = (label: string, body: string) => out.push(`<dt class="cap">${label}</dt><dd>${body}</dd>`);
  const ws = weaponFacts(cur);
  if (ws) dd(t("facts.stats"), ws);
  dd(t("facts.craft"), recs.length
    ? recs.map(r => {
      const v = worth(idx, r.in);
      return `<div>${r.stations.length ? `<b>${r.stations.map(esc).join(" / ")}</b> <span class="m">·</span> ` : ""}${qtyList(r.in)}${r.qty > 1 ? ` <span class="m">· ${t("facts.makes", { n: r.qty })}</span>` : ""}${r.blueprint ? ` ${bp(r)}` : ""}${r.skill ? ` <span class="m">· ${esc(r.skill)}</span>` : ""}${v != null && recs.length === 1 ? ` <span class="m">· ${t("facts.worth", { v: fmt(v) })}</span>` : ""}</div>`;
    }).join("")
    : `<span class="m">${t("sum.cantCraft")}</span>`);
  const salv = rows.find(x => x.type === "salvaging");
  if (salv) {
    const v = worth(idx, salv.out);
    dd(t("facts.salvage"), `<span class="m">${t("facts.inRaid")} ·</span> ${qtyList(salv.out)}${v != null ? ` <span class="m">· ${t("facts.worth", { v: fmt(v) })}</span>` : ""}`);
  }
  const rec = rows.find(x => x.type === "recycling");
  if (rec) {
    const v = worth(idx, rec.out);
    dd(t("facts.recycle"), `<span class="m">${t("facts.inBase")} ·</span> ${qtyList(rec.out)}${v != null ? ` <span class="m">· ${t("facts.worth", { v: fmt(v) })}</span>` : ""}`);
  } else dd(t("facts.recycle"), `<span class="m">${t("sum.cantRecycle")}</span>`);
  const src = it.src || [], loc = it.loc || [], rw = idx.rewards.get(cur) || [];
  if (src.length || loc.length || rw.length) {
    const lines = lootLines(src);
    const shown = lines.slice(0, 2).map(l => `<div>${l}</div>`);
    if (loc.length) shown.push(`<div><span class="m">${t("loot.zones")} ·</span> ${loc.map(esc).join(", ")}</div>`);
    if (rw.length) {
      const names = [...new Set(rw.map(r => r.quest || r.project || ""))].filter(Boolean);
      shown.push(`<div><span class="m">${t("facts.rewards", { list: names.slice(0, 3).map(esc).join(", ") + (names.length > 3 ? "…" : "") })}</span></div>`);
    }
    if (lines.length > 2) shown.push(`<div class="m">${t("facts.more")}</div>`);
    dd(t("facts.loot"), shown.join(""));
  }
  const spots = spotLinks(loot, slug(cur), getLang());
  if (spots.length) dd(t("facts.map"), `<div class="spots">${spots.map(s => `<a href="${esc(s.href)}">${esc(s.name)} <b>${fmt(s.n)}</b></a>`).join("")}</div><div class="m">${t("facts.map.note")}</div>`);
  return `<dl class="facts" aria-label="${esc(t("facts.aria"))}">${out.join("")}</dl>`;
}

// Pas werdyktu: decyzja z game/verdict. „Zachowaj”, gdy przedmiot jest do czegoś potrzebny; wtedy sprzedaż albo
// recykling to druga, cichsza rada na nadmiar. Prawy koniec pasa schodzi w nagłówek listy „Nie sprzedawaj”.
function verdictBand(cur: string, keepN: number): string {
  const v = verdict(idx, cur, keepN);
  const b = (n: number | null) => `<b>${fmt(n)}</b>`;
  const recycleNote = v.recycle != null ? t("verdict.recycleGives", { v: b(v.recycle) }) : v.canRecycle ? t("verdict.recycleUnknown") : t("verdict.cantRecycle");
  let verb: string, why: string;
  if (v.kind === "keep") {
    verb = t("verdict.keep");
    const surplus = v.surplus === "recycle" ? `${t("verdict.surplus.recycle", { v: b(v.recycle) })}, ${t("verdict.sellGives", { v: b(v.sell) })}`
      : v.surplus === "sell" ? `${t("verdict.surplus.sell", { v: b(v.sell) })}${v.recycle != null ? `, ${t("verdict.recycleGives", { v: b(v.recycle) })}` : ""}`
      : t("verdict.surplus.none");
    why = `${tn("verdict.keepFor", keepN)} <span class="m">· ${surplus}</span>`;
  } else if (v.kind === "recycle") { verb = t("verdict.recycle", { v: fmt(v.recycle) }); why = t("verdict.sellGives", { v: b(v.sell) }); }
  else if (v.kind === "sell") { verb = t("verdict.sell", { v: fmt(v.sell) }); why = recycleNote; }
  else {
    verb = t("verdict.none");
    why = v.recycle != null ? t("verdict.recycleGives", { v: b(v.recycle) }) : t("verdict.noValue");
  }
  const go = keepN ? `<h2 class="go" id="keep-h">${icon("bend", 20)}<span>${tn("head.keep", keepN)}</span></h2>` : "";
  return `<section class="sign iv${v.kind === "none" ? " quiet" : ""}${keepN ? " has-keep" : ""}" aria-label="${esc(t("verdict.aria"))}">
    <p class="say"><span class="verb">${verb}</span><span class="sep" aria-hidden="true"></span><span class="why">${why}</span></p>${go}</section>`;
}

function keepBlock(rows: KeepRow[]): string {
  if (!rows.length) return "";
  const shown = V.keepAll ? rows : rows.slice(0, KEEP_SHOWN);
  const more = rows.length > KEEP_SHOWN
    ? `<div class="more"><button class="btn sm ghost" id="keepmore" aria-expanded="${V.keepAll}">${V.keepAll ? t("keep.less") : t("keep.more", { n: rows.length })}</button></div>` : "";
  return `<section class="keep" aria-labelledby="keep-h">
    <ul>${shown.map(r => `<li><span>${r.name} <em>· ${r.sub}</em></span><b>×${r.qty}</b></li>`).join("")}</ul>${more}</section>`;
}

export function renderHead(): void {
  const cur = V.cur;
  const it = idx.ITEMS[cur] || {};
  const meta: string[] = [rarityText(cur)];
  if (it.type) meta.push(`<span>${esc(it.type)}</span>`);
  if (it.weight != null) meta.push(`<span><b>${fmt(it.weight)}</b> kg</span>`);
  if (it.stack != null) meta.push(`<span>${t("head.stack", { v: `<b>${it.stack}</b>` })}</span>`);
  if (it.rp) meta.push(`<span>${t("head.rp", { v: `<b>${fmt(it.rp)}</b>` })}</span>`);
  const sep = `<span class="sl" aria-hidden="true">·</span>`;
  const keep = keepRows(cur);
  const add = idx.byOut.has(cur) ? `<button class="btn pri" id="addlist">${icon("plus", 14)}${t("head.addCalc")}</button>` : "";
  const head = $("#head");
  head.innerHTML = `<nav class="crumb cap" aria-label="${esc(t("crumb.aria"))}"><a href="#items">${t("crumb.items")}</a><span aria-hidden="true">/</span><a href="#${typeHash(it.type || "Other")}">${esc(it.type || t("filters.other"))}</a></nav>
    <div class="ihead">
      ${stamp(cur, "hd")}
      <div><h1${cur.length > 22 ? ` class="long"` : ""}>${esc(cur)}</h1><p class="meta">${meta.join(sep)}</p></div>
      <div class="acts">${add}<a class="btn" href="${wikiUrl(cur)}" target="_blank" rel="noopener">${t("head.wiki")}${icon("external", 14)}</a></div>
    </div>
    ${verdictBand(cur, keep.length)}
    <div class="irow${keep.length ? " has-keep" : ""}">${factsList(cur)}${keepBlock(keep)}</div>`;
  document.title = `${cur} · ARC Raiders Crafting Atlas`;
  const ac = $opt("#addlist");
  if (ac) ac.onclick = () => addToList([[cur, 1]], cur);
  const km = $opt("#keepmore");
  if (km) km.onclick = () => { V.keepAll = !V.keepAll; renderHead(); $("#keepmore").focus(); };
}
