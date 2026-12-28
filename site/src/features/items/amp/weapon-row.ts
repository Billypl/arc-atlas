// Broń na stronie amplifikacji: materiały, wymagana wcześniejsza amplifikacja i co ta robi na tej broni.
import { slug } from "../../../game/names";
import type { Amp } from "../../../game/types";
import { esc } from "../../../shared/dom";
import { conflictText, fxList } from "../../../shared/effects";
import { fmt } from "../../../shared/format";
import { icon } from "../../../shared/icons";
import { ampLink, link } from "../../../shared/links";
import { stamp } from "../../../shared/stamp";
import { idx } from "../../../shared/view";
import { t } from "../texts";

function weaponName(weapon: string): string {
  const name = `<span class="sn">${esc(weapon)}</span>`;
  return idx.ITEMS[weapon] ? `<a class="srow" href="#${slug(weapon)}">${stamp(weapon, "row")}${name}</a>` : name;
}

const material = ({ item, qty }: Amp): string =>
  `<span class="nw"><b>${fmt(qty)}×</b> ${idx.ITEMS[item] ? link(item) : esc(item)}</span>`;

/** Wykluczanie działa w obie strony, a wiki wpisuje je czasem tylko przy jednej. */
function conflictsOf(amp: string, weapon: string): string[] {
  const effects = idx.ampFx.get(weapon) || [];
  const own = effects.find(entry => entry.amp === amp)?.conflicts ?? [];
  const others = effects.filter(({ conflicts }) => conflicts.includes(amp)).map(entry => entry.amp);
  return [...new Set([...own, ...others])];
}

/** Wykluczać może też mod, a on nie ma strony amplifikacji. */
const conflictLink = (name: string): string =>
  /\sMod$/i.test(name) ? `<b>${esc(conflictText(name))}</b>` : ampLink(name);

/** Efekty bywają różne na różnych broniach. */
function effects(amp: string, weapon: string): string {
  const entry = idx.ampFx.get(weapon)?.find(effect => effect.amp === amp);
  if (!entry) return "";
  const conflicts = conflictsOf(amp, weapon);
  const excluded = conflicts.length
    ? `<p class="req">${t("gear.conflicts")}: ${conflicts.map(conflictLink).join(", ")}</p>`
    : "";
  const body = fxList(entry.fx) + excluded;
  return body ? `<div class="wpn-fx">${body}</div>` : "";
}

export function weaponRow(amp: string, weapon: string, materials: Amp[]): string {
  const [{ requires }] = materials;
  const required = requires ? `<span class="req">${t("th.requires")}: ${ampLink(requires)}</span>` : "";
  const title = esc(t("ampPage.addWeapon.title", { weapon }));
  const button = `<button class="btn sm" data-ampcalc="${esc(weapon)}" aria-label="${title}" title="${title}">`
    + `${icon("plus", 12)}${t("head.addCalc")}</button>`;
  return `<li class="wpn"><div class="wpn-n">${weaponName(weapon)}</div>`
    + `<div class="wpn-m">${materials.map(material).join("")}${required}</div>`
    + `<div class="wpn-a">${button}</div>${effects(amp, weapon)}</li>`;
}
