/* ---------- sloty na mody ---------- */
import { ampLink } from "../../shared/links";
import { esc } from "../../shared/dom";
import type { AmpFx } from "../../game/types";
import { t } from "./texts";

/** W kolejności, w jakiej pokazujemy je na broni. */
const SLOTS = ["Muzzle", "Shotgun-Muzzle", "Underbarrel", "Light-Mag", "Medium-Mag", "Shotgun-Mag", "Stock"] as const;

export function slotRank(slot: string): number {
  const rank = SLOTS.findIndex(known => known === slot);
  return rank < 0 ? SLOTS.length : rank;
}

/** Nazwa slotu; nowy slot na wiki, bez tłumaczenia, pokazuje się w brzmieniu wiki. */
export function slotName(slot: string | null): string {
  const known = SLOTS.find(name => name === slot);
  return known ? t(`slot.${known}`) : esc(slot || "—");
}

export const ampLinks = (amps: AmpFx[]): string => amps.map(({ amp }) => ampLink(amp)).join(", ");
