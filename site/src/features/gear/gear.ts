/* ---------- zakładka Uzbrojenie: mody i amplifikacje broni albo co robi mod i gdzie pasuje ---------- */
import { weaponOf } from "../../game/weapon";
import { idx } from "../../shared/view";
import { bindWeapon } from "./bind";
import { gearKind } from "./kind";
import { renderMod } from "./mod";
import { renderWeapon } from "./weapon";
import "./gear.css";

export function renderGear(name: string): string {
  switch (gearKind(name)) {
    case "mod":
      return renderMod(name);
    case "weapon":
      return renderWeapon(name);
    default:
      return "";
  }
}

export function bindGear(panel: HTMLElement, name: string): void {
  if (gearKind(name) === "weapon") bindWeapon(panel, weaponOf(idx, name));
}
