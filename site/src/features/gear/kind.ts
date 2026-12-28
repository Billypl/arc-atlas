import { gearKindOf, type GearKind } from "../../game/weapon";
import { idx } from "../../shared/view";

/** Czy przedmiot ma zakładkę „Uzbrojenie” i jaką. */
export const gearKind = (name: string): GearKind | null => gearKindOf(idx, name);
