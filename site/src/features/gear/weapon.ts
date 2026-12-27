/* ---------- zakładka Uzbrojenie na stronie broni ---------- */
import { slug } from "../../data/util";
import { weaponLevels, weaponOf, type Weapon } from "../../game/weapon";
import { t } from "../../i18n";
import { esc } from "../../shared/common";
import { idx } from "../../shared/view";
import { gameFilesSection } from "./game-files";
import { panelBody } from "./panel";
import { upgradesSection } from "./upgrades";
import { ampsSection } from "./weapon-amps";
import { modsSection } from "./weapon-mods";

/** Poziomy broni (I–V): mody pasują do każdego, amplifikacje tylko na V. */
function levelNav(weapon: Weapon, names: string[]): string {
  if (names.length < 2) return "";
  const levelLink = (name: string): string => {
    const on = name === weapon.name;
    const label = name === weapon.base ? name : name.slice(weapon.base.length + 1);
    const current = on ? ` aria-current="page"` : "";
    return `<a class="glvl${on ? " on" : ""}" href="#${slug(name)}"${current}>${esc(label)}</a>`;
  };
  const caption = `<span class="cap">${t("gear.levels")}</span>`;
  return `<nav class="glv" aria-label="${esc(t("gear.levels"))}">${caption}${names.map(levelLink).join("")}</nav>`;
}

export function renderWeapon(name: string): string {
  const weapon = weaponOf(idx, name);
  const names = weaponLevels(idx, weapon.base);
  const main = [
    levelNav(weapon, names),
    modsSection(weapon),
    ampsSection(weapon),
    upgradesSection(weapon, names),
    gameFilesSection(weapon, names),
  ];
  return `<div class="lo-wrap"><div class="lo">
    <aside class="lo-side" aria-labelledby="lo-h"><div class="lo-card" id="lo-panel">${panelBody(weapon)}</div></aside>
    <div class="lo-main gear">${main.join("")}</div></div></div>`;
}
