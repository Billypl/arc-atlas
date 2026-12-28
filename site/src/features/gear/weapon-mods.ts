/* ---------- broń: pasujące mody, pogrupowane po slotach ---------- */
import type { Mod } from "../../game/types";
import { push } from "../../game/collections";
import { slug } from "../../game/names";
import { ampBlocksSlot, isEquipped, type Addon } from "../../game/addons";
import type { Weapon } from "../../game/weapon";
import { esc } from "../../shared/dom";
import { stamp } from "../../shared/stamp";
import { fxList } from "../../shared/effects";
import { equipButton } from "./equip-button";
import { section } from "./section";
import { ampLinks, slotName, slotRank } from "./slots";
import { loadoutFor } from "./state";
import { t, tn } from "./texts";

function groupBySlot(mods: Mod[]): [slot: string, mods: Mod[]][] {
  const groups = new Map<string, Mod[]>();
  for (const mod of mods) push(groups, mod.slot || "—", mod);
  return [...groups].sort(([a], [b]) => slotRank(a) - slotRank(b));
}

function modRow(weapon: Weapon, { name, fx }: Mod): string {
  const addon: Addon = { kind: "mod", name };
  const on = isEquipped(weapon, loadoutFor(weapon.base), addon) ? " on" : "";
  const text = esc(name);
  const link = `<a class="srow" href="#${slug(name)}" title="${text}">${stamp(name, "row")}<span class="sn">${text}</span></a>`;
  const head = `<div class="gmod-h">${link}<div class="lo-act">${equipButton(weapon, addon)}</div></div>`;
  const effects = fxList(fx) || `<span class="note">${t("gear.noFx")}</span>`;
  return `<li class="gmod${on}" data-pv="mod" data-name="${text}">${head}${effects}</li>`;
}

function slotBlock(weapon: Weapon, slot: string, mods: Mod[]): string {
  const id = `gs-${slug(slot)}`;
  const blockers = weapon.amps.filter(amp => ampBlocksSlot(amp, slot));
  const warning = t(weapon.isV ? "gear.slotBlocked" : "gear.slotBlockedV", { amps: ampLinks(blockers) });
  return `<section class="gslot" aria-labelledby="${id}">
      <h3 id="${id}">${slotName(slot)}<span class="c">${tn("gear.modsN", mods.length)}</span></h3>
      ${blockers.length ? `<p class="gwarn">${warning}</p>` : ""}
      <ul class="gmods">${mods.map(mod => modRow(weapon, mod)).join("")}</ul></section>`;
}

export function modsSection(weapon: Weapon): string {
  const slots = groupBySlot(weapon.mods);
  const intro = slots.length ? t("gear.mods.sub", { weapon: esc(weapon.base), n: slots.length }) : t("gear.mods.none");
  const blocks = slots.map(([slot, mods]) => slotBlock(weapon, slot, mods)).join("");
  return section("g-mods", t("gear.mods"), `<p class="sub">${intro}</p>
    ${slots.length ? `<div class="gslots">${blocks}</div>` : ""}`);
}
