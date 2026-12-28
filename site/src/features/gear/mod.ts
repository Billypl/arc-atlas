/* ---------- zakładka Uzbrojenie na stronie moda ---------- */
// Co robi, porównanie poziomów tej samej rodziny (Angled Grip I / II / III) i bronie, do których pasuje.
import { weaponBase } from "../../game/items";
import type { Mod } from "../../game/types";
import { slug } from "../../game/names";
import { ampBlocksSlot } from "../../game/addons";
import { parseFx, type Fx } from "../../game/effects";
import { LEVELS, lowestLevel } from "../../game/weapon";
import { esc } from "../../shared/dom";
import { stamp } from "../../shared/stamp";
import { fxList } from "../../shared/effects";
import { idx } from "../../shared/view";
import { tone } from "./change";
import { section, tableRow } from "./section";
import { ampLinks, slotName } from "./slots";
import { t, tn } from "./texts";

function effectsSection({ slot, fx }: Mod): string {
  const effects = fxList(fx) || `<p class="note">${t("gear.noFx")}</p>`;
  return section("g-fx", t("gear.modFx"), `<p class="sub">${t("gear.slot")}: <b>${slotName(slot)}</b></p>
    ${effects}`);
}

/* ---------- porównanie poziomów ---------- */

const statKey = (stat: string): string => stat.toLowerCase();

function family(name: string): Mod[] {
  const base = weaponBase(name);
  const rank = (mod: Mod): number => LEVELS.indexOf(mod.name.slice(base.length + 1));
  return [...idx.MODS.values()].filter(mod => weaponBase(mod.name) === base).sort((a, b) => rank(a) - rank(b));
}

/** Statystyki, które zmienia którykolwiek poziom, w kolejności pojawiania się. */
function comparedStats(tiers: Mod[]): string[] {
  const stats = new Map<string, string>();
  for (const { stat } of tiers.flatMap(tier => tier.fx.map(parseFx))) {
    if (!stats.has(statKey(stat))) stats.set(statKey(stat), stat);
  }
  return [...stats.values()];
}

function tierCell(fx: Fx | undefined): string {
  if (!fx) return `<td class="num gnone">—</td>`;
  return `<td class="num"><span class="gv ${tone(fx.good)}">${esc(fx.val || "✓")}</span></td>`;
}

function tierRow(tier: Mod, stats: string[], open: string): string {
  const effects = new Map(tier.fx.map(parseFx).map(fx => [statKey(fx.stat), fx]));
  const name = esc(tier.name);
  const isOpen = tier.name === open;
  const label = isOpen ? `<b>${name}</b>` : `<a class="wl" href="#${slug(tier.name)}">${name}</a>`;
  const row = tableRow(label, stats.map(stat => tierCell(effects.get(statKey(stat)))).join(""));
  return isOpen ? row.replace("<tr>", `<tr class="cur" aria-current="true">`) : row;
}

function tiersSection(name: string): string {
  const tiers = family(name);
  if (tiers.length < 2) return "";
  const stats = comparedStats(tiers);
  const head = stats.map(stat => `<th class="num">${esc(stat)}</th>`).join("");
  const rows = tiers.map(tier => tierRow(tier, stats, name)).join("");
  const table = `<table class="gtiers"><thead><tr><th>${t("gear.tier")}</th>${head}</tr></thead><tbody>${rows}</tbody></table>`;
  return section("g-tiers", t("gear.tiers"), `<div class="tblwrap">${table}</div>`);
}

/* ---------- bronie ---------- */

function weaponRow(base: string, slot: string | null): string {
  const item = lowestLevel(idx, base);
  const name = `<span class="sn">${esc(base)}</span>`;
  const noStamp = `<span class="nostamp" aria-hidden="true"></span>`;
  const entry = item
    ? `<a class="srow" href="#${slug(item)}">${stamp(item, "row")}${name}</a>`
    : `<span class="srow">${noStamp}${name}</span>`;
  const blockers = (idx.ampFx.get(`${base} V`) || []).filter(amp => ampBlocksSlot(amp, slot));
  const warning = `<span class="gwarn sm">${t("gear.blockedOnV", { amps: ampLinks(blockers) })}</span>`;
  return `<li class="gw">${entry}
      ${blockers.length ? warning : ""}</li>`;
}

function weaponsSection({ weapons, slot }: Mod): string {
  const bases = weapons.slice().sort((a, b) => a.localeCompare(b));
  const intro = bases.length ? tn("gear.fits.sub", bases.length) : t("gear.fits.none");
  const rows = bases.map(base => weaponRow(base, slot)).join("");
  return section("g-fits", t("gear.fits"), `<p class="sub">${intro}</p>
    ${bases.length ? `<ul class="gws">${rows}</ul>` : ""}`);
}

export function renderMod(name: string): string {
  const mod = idx.MODS.get(name)!;
  return `<div class="gear">${effectsSection(mod)}${tiersSection(name)}${weaponsSection(mod)}</div>`;
}
