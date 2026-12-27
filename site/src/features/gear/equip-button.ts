/* ---------- przycisk „Załóż” przy modzie i amplifikacji ---------- */
import { slug } from "../../data/util";
import { blockerOf, isEquipped, type Addon, type Blocker } from "../../game/addons";
import type { Weapon } from "../../game/weapon";
import { t } from "../../i18n";
import { esc } from "../../shared/common";
import { icon } from "../../shared/icons";
import { loadoutFor } from "./state";

const blockerText = ({ reason, by }: Blocker): string => t(`lo.${reason}`, { x: by.join(", ") });

/** Amplifikacja na niższym poziomie: przycisk prowadzi na broń V i tam ją zakłada. */
function equipOnV(weapon: Weapon, name: string): string {
  const title = esc(t("lo.equipOnV.title", { weapon: weapon.nameV }));
  const attributes = `href="#${slug(weapon.nameV)}" data-eqv="${esc(name)}" title="${title}"`;
  return `<a class="btn sm lo-btn" ${attributes}>${icon("plus", 12)}${t("lo.equipOnV")}</a>`;
}

export function equipButton(weapon: Weapon, addon: Addon): string {
  if (addon.kind === "amp" && !weapon.isV) return equipOnV(weapon, addon.name);
  const loadout = loadoutFor(weapon.base);
  const on = isEquipped(weapon, loadout, addon);
  const blocker = on ? null : blockerOf(weapon, loadout, addon);
  const why = blocker ? esc(blockerText(blocker)) : "";
  const attributes = `data-eq="${addon.kind}" data-name="${esc(addon.name)}" aria-pressed="${on}"`;
  const label = icon(on ? "check" : "plus", 12) + (on ? t("lo.equipped") : t("lo.equip"));
  const disabled = why ? ` disabled title="${why}"` : "";
  const button = `<button type="button" class="btn sm lo-btn${on ? " on" : ""}" ${attributes}${disabled}>${label}</button>`;
  return why ? `${button}<span class="lo-why">${why}</span>` : button;
}
