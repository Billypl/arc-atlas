/* ---------- panel obok modów: założone dodatki i statystyki ---------- */
import { computeStats } from "../../game/weapon-stats/compute";
import type { Result } from "../../game/weapon-stats/stats";
import { addonNames, effectSources, isEmpty, isEquipped, type Addon, type AddonKind, type Loadout } from "../../game/addons";
import type { Weapon } from "../../game/weapon";
import { esc } from "../../shared/common";
import { icon } from "../../shared/icons";
import { modifiersHtml } from "./panel-modifiers";
import { statsHtml } from "./panel-stats";
import { slotName, slotRank } from "./slots";
import { loadoutFor, percentsMultiply } from "./state";
import { t } from "./texts";

/** Podgląd po najechaniu: zestaw po kliknięciu i dodatek, którego dotyczy. */
export interface Preview {
  loadout: Loadout;
  addon: Addon;
}

function top(loadout: Loadout): string {
  const clear = `<button type="button" class="btn sm ghost" id="lo-clear">${t("lo.clear")}</button>`;
  return `<div class="lo-top"><h2 id="lo-h">${t("lo.title")}</h2>${isEmpty(loadout) ? "" : clear}</div>`;
}

function chip(kind: AddonKind, name: string, sub: string, off = false): string {
  const remove = esc(t("lo.remove", { x: name }));
  const attributes = `data-uneq="${kind}" data-name="${esc(name)}" aria-label="${remove}" title="${remove}"`;
  const button = `<button type="button" class="lo-x" ${attributes}>${icon("close", 12)}</button>`;
  const text = `<span class="lo-cs">${sub}</span><span class="lo-cn">${esc(name)}</span>`;
  return `<li class="lo-chip${off ? " off" : ""}">${text}${button}</li>`;
}

function equippedList(weapon: Weapon, loadout: Loadout): string {
  if (isEmpty(loadout)) return `<p class="lo-empty">${t("lo.empty")}</p>`;
  const mods = [...loadout.mods].sort(([a], [b]) => slotRank(a) - slotRank(b));
  const modChips = mods.map(([slot, name]) => chip("mod", name, slotName(slot)));
  const ampSub = weapon.isV ? t("lo.amp") : t("lo.ampOnlyV");
  const ampChips = loadout.amps.map(name => chip("amp", name, ampSub, !weapon.isV));
  return `<ul class="lo-eq">${modChips.join("")}${ampChips.join("")}</ul>`;
}

function previewLine(weapon: Weapon, current: Loadout, { loadout, addon }: Preview): string {
  const sign = isEquipped(weapon, current, addon) ? "−" : "+";
  const kept = addonNames(loadout);
  const lost = addonNames(current).filter(name => !kept.includes(name) && name !== addon.name);
  const removes = t("lo.removes", { x: lost.map(esc).join(", ") });
  const lostHtml = lost.length ? ` <span class="lo-lost">${removes}</span>` : "";
  const label = `<span class="cap">${t("lo.preview")}</span>`;
  return `<p class="lo-pv" role="status">${label} <b>${sign} ${esc(addon.name)}</b>${lostHtml}</p>`;
}

function actions(): string {
  const add = `${icon("plus", 14)}<span>${t("lo.add")}</span>`;
  const link = `${icon("link", 14)}<span>${t("lo.link")}</span>`;
  return `<div class="lo-acts"><button type="button" class="btn sm" id="lo-add" title="${esc(t("lo.add.title"))}">${add}</button>`
    + `<button type="button" class="btn sm ghost" id="lo-link" title="${esc(t("lo.link.title"))}">${link}</button></div>`;
}

function statsWith(weapon: Weapon, loadout: Loadout): Result | null {
  const { info, level, levels } = weapon;
  if (!info) return null;
  return computeStats(info, level, levels, effectSources(weapon, loadout), { mul: percentsMultiply() });
}

function weaponMeta({ info }: Weapon): string {
  const armor = info?.arc ? `${t("lo.arc")}: ${info.arc}` : "";
  const about = [info?.type, info?.ammo, info?.mode, armor, info?.trait].filter(Boolean).map(esc);
  return `<p class="lo-meta">${about.join(`<span class="m"> · </span>`)}</p>`;
}

function percentMode(): string {
  const option = (multiply: boolean, label: string): string => {
    const on = percentsMultiply() === multiply;
    const attributes = `data-mul="${multiply ? 1 : 0}" aria-pressed="${on}"`;
    return `<button type="button" class="lo-seg${on ? " on" : ""}" ${attributes}>${label}</button>`;
  };
  const options = option(false, t("lo.mode.add")) + option(true, t("lo.mode.mul"));
  const label = `<span class="m" id="lo-mode-l">${t("lo.mode")}</span>`;
  return `<div class="lo-mode">${label}<span role="group" aria-labelledby="lo-mode-l">${options}</span></div>`;
}

/** Statystyki z założonymi dodatkami; z `preview` pokazuje stan po kliknięciu i co się zmieni. */
export function panelBody(weapon: Weapon, preview?: Preview): string {
  const loadout = loadoutFor(weapon.base);
  const before = statsWith(weapon, loadout);
  const shown = preview ? statsWith(weapon, preview.loadout) : before;
  const head = top(loadout) + (preview ? previewLine(weapon, loadout, preview) : equippedList(weapon, loadout)) + actions();
  if (!before || !shown) return `${head}<p class="note">${t("lo.noStats")}</p>`;
  const compared = preview ? before : null;
  return head
    + statsHtml(shown, compared)
    + modifiersHtml(shown, compared)
    + weaponMeta(weapon)
    + percentMode()
    + `<p class="lo-note">${t("lo.note")}</p>`;
}
