/* ---------- broń: amplifikacje ---------- */
import type { AmpFx } from "../../game/types";
import { slug } from "../../game/names";
import { conflictsOf, isEquipped, isSlotConflict, requiredAmp, type Addon } from "../../game/addons";
import type { Weapon } from "../../game/weapon";
import { ampLink, link } from "../../shared/links";
import { esc } from "../../shared/dom";
import { fmt } from "../../shared/format";
import { conflictText, fxList } from "../../shared/effects";
import { equipButton } from "./equip-button";
import { section } from "./section";
import { loadoutFor } from "./state";
import { t } from "./texts";

const conflictLabel = (conflict: string): string =>
  isSlotConflict(conflict) ? `<span class="gslotc">${esc(conflictText(conflict))}</span>` : ampLink(conflict);

function conflictsLine(amp: AmpFx, all: AmpFx[]): string {
  const conflicts = conflictsOf(amp, all);
  if (!conflicts.length) return `<span class="note">${t("gear.noConflicts")}</span>`;
  return `<span class="gm-x"><b>${t("gear.conflicts")}:</b> ${conflicts.map(conflictLabel).join(", ")}</span>`;
}

function requiresLine(weapon: Weapon, name: string): string {
  const required = requiredAmp(weapon, name);
  return required ? `<span><b>${t("th.requires")}:</b> ${ampLink(required)}</span>` : "";
}

function materialsLine(weapon: Weapon, name: string): string {
  const rows = weapon.ampRows.filter(({ amp }) => amp === name);
  if (!rows.length) return "";
  const materials = rows.map(({ item, qty }) => `<span class="nw">${fmt(qty)}× ${link(item)}</span>`);
  return `<span><b>${t("th.materials")}:</b> ${materials.join(" ")}</span>`;
}

/** Efekty: wartości z kodu gry z dopiskiem, gdy opis w grze mówi co innego. */
function effects({ fx, game }: AmpFx): string {
  const shownInGame = new Map((game?.changed || []).map(([shown, actual]) => [actual, shown]));
  return fxList(fx, shownInGame) || `<p class="note">${t("gear.noFxAmp")}</p>`;
}

function hiddenEffects({ game }: AmpFx): string {
  if (!game?.hidden?.length) return "";
  return `<p class="gcode">${t("gear.amp.hidden")}</p>${fxList(game.hidden)}`;
}

function ampCard(weapon: Weapon, amp: AmpFx): string {
  const addon: Addon = { kind: "amp", name: amp.amp };
  const name = esc(amp.amp);
  const on = weapon.isV && isEquipped(weapon, loadoutFor(weapon.base), addon) ? " on" : "";
  const preview = weapon.isV ? ` data-pv="amp" data-name="${name}"` : "";
  const title = `<h3><a class="wl" href="#amp-${slug(amp.amp)}">${name}</a></h3>`;
  const meta = conflictsLine(amp, weapon.amps) + requiresLine(weapon, amp.amp) + materialsLine(weapon, amp.amp);
  return `<li class="gamp${on}"${preview}>
        <div class="gamp-h">${title}<div class="lo-act">${equipButton(weapon, addon)}</div></div>
        ${amp.desc ? `<p class="gdesc">${esc(amp.desc)}</p>` : ""}
        ${effects(amp)}
        ${hiddenEffects(amp)}
        <p class="gmeta">${meta}</p></li>`;
}

export function ampsSection(weapon: Weapon): string {
  if (!weapon.amps.length) return "";
  const intro = weapon.isV ? t("gear.amps.sub") : t("gear.amps.subLower", { weapon: link(weapon.nameV, "", true) });
  const cards = weapon.amps.map(amp => ampCard(weapon, amp)).join("");
  return section("g-amps", t("gear.amps"), `<p class="sub">${intro}</p>
      <ul class="gamps">${cards}</ul>`);
}
