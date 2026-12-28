/* ---------- zakładka broni: zakładanie, podgląd i przyciski panelu ---------- */
import { blockerOf, emptyLoadout, isEquipped, loadoutItems, toggleAddon } from "../../game/addons";
import type { Addon, AddonKind, Loadout } from "../../game/addons";
import type { Weapon } from "../../game/weapon";
import { addToList } from "../../shared/add-to-list";
import { renderPanel } from "../../shared/page";
import { shareLink } from "../../shared/share";
import { loadoutUrl } from "./link";
import { panelBody } from "./panel";
import { loadoutFor, setLoadout, setPercentsMultiply } from "./state";

const all = (root: HTMLElement, selector: string): NodeListOf<HTMLElement> => root.querySelectorAll<HTMLElement>(selector);

/** Zmienia zestaw i rysuje zakładkę od nowa bez ruszania przewinięcia; fokus wraca na `focusOn`. */
function commit(loadout: Loadout, focusOn?: string): void {
  setLoadout(loadout);
  const top = window.scrollY;
  renderPanel();
  window.scrollTo({ top });
  if (focusOn) document.querySelector<HTMLElement>(focusOn)?.focus({ preventScroll: true });
}

function toggle(weapon: Weapon, addon: Addon, focusOn: string): void {
  commit(toggleAddon(weapon, loadoutFor(weapon.base), addon), focusOn);
}

/* ---------- panel ze statystykami ---------- */

function bindStatsPanel(side: HTMLElement, weapon: Weapon): void {
  const onClick = (selector: string, action: (button: HTMLElement) => void): void => {
    for (const button of all(side, selector)) button.onclick = () => action(button);
  };
  onClick("[data-uneq]", ({ dataset }) => {
    const addon: Addon = { kind: dataset.uneq as AddonKind, name: dataset.name! };
    toggle(weapon, addon, "#lo-panel .lo-x, #lo-clear");
  });
  onClick("#lo-clear", () => commit(emptyLoadout(weapon.base)));
  onClick("#lo-add", () => addToList(loadoutItems(weapon, loadoutFor(weapon.base)), weapon.name));
  onClick("#lo-link", button => shareLink(button, loadoutUrl(weapon, loadoutFor(weapon.base))));
  onClick("[data-mul]", ({ dataset }) => {
    setPercentsMultiply(dataset.mul === "1");
    commit(loadoutFor(weapon.base), `#lo-panel [data-mul="${dataset.mul}"]`);
  });
}

/** Rysuje sam panel: bieżący stan albo podgląd po kliknięciu dodatku, jeśli da się go założyć lub zdjąć. */
function paintStatsPanel(side: HTMLElement, weapon: Weapon, addon?: Addon): void {
  const loadout = loadoutFor(weapon.base);
  const isPossible = addon && (isEquipped(weapon, loadout, addon) || !blockerOf(weapon, loadout, addon));
  const preview = isPossible ? { loadout: toggleAddon(weapon, loadout, addon), addon } : undefined;
  side.innerHTML = panelBody(weapon, preview);
  bindStatsPanel(side, weapon);
}

/* ---------- mody i amplifikacje ---------- */

function bindEquipButton(button: HTMLElement, side: HTMLElement, weapon: Weapon): void {
  const addon: Addon = { kind: button.dataset.eq as AddonKind, name: button.dataset.name! };
  const self = `[data-eq="${addon.kind}"][data-name="${CSS.escape(addon.name)}"]`;
  button.onclick = () => toggle(weapon, addon, self);
  // tylko fokus z klawiatury: po kliknięciu fokus zostaje na przycisku, a panel ma pokazać nowy stan
  button.addEventListener("focus", () => {
    if (button.matches(":focus-visible")) paintStatsPanel(side, weapon, addon);
  });
  button.addEventListener("blur", () => paintStatsPanel(side, weapon));
}

/** Podgląd po najechaniu na cały wiersz moda albo kartę amplifikacji (tylko mysz: na dotyku najechanie to kliknięcie). */
function bindPreview(entry: HTMLElement, side: HTMLElement, weapon: Weapon): void {
  const addon: Addon = { kind: entry.dataset.pv as AddonKind, name: entry.dataset.name! };
  entry.addEventListener("pointerenter", e => {
    if (e.pointerType === "mouse") paintStatsPanel(side, weapon, addon);
  });
  entry.addEventListener("pointerleave", e => {
    if (e.pointerType === "mouse") paintStatsPanel(side, weapon);
  });
}

/** „Załóż na V” na niższym poziomie: zakłada amplifikację, a link przechodzi na broń V. */
function equipOnV(weapon: Weapon, name: string): void {
  const weaponV = { ...weapon, isV: true };
  const loadout = loadoutFor(weapon.base);
  const addon: Addon = { kind: "amp", name };
  const isOn = isEquipped(weaponV, loadout, addon);
  if (!isOn && !blockerOf(weaponV, loadout, addon)) setLoadout(toggleAddon(weaponV, loadout, addon));
}

export function bindWeapon(panel: HTMLElement, weapon: Weapon): void {
  const side = panel.querySelector<HTMLElement>("#lo-panel");
  if (!side) return;
  bindStatsPanel(side, weapon);
  for (const button of all(panel, "[data-eq]")) bindEquipButton(button, side, weapon);
  for (const entry of all(panel, "[data-pv]")) bindPreview(entry, side, weapon);
  for (const link of all(panel, "[data-eqv]")) link.addEventListener("click", () => equipOnV(weapon, link.dataset.eqv!));
  for (const button of all(panel, "[data-addlv]")) {
    const name = button.dataset.addlv!;
    button.onclick = () => addToList([[name, 1]], name);
  }
}
