/* ---------- założone dodatki i sposób liczenia procentów ---------- */
import { emptyLoadout, type Loadout } from "../../game/addons";
import { store } from "../../shared/settings/store";

// Założone dodatki żyją tylko w pamięci strony: znikają po odświeżeniu albo po przejściu na inną broń
// (poziomy tej samej broni je zachowują: mody pasują do każdego poziomu, amplifikacje liczą się tylko na V).
let equipped = emptyLoadout("");

export function loadoutFor(base: string): Loadout {
  if (equipped.base !== base) equipped = emptyLoadout(base);
  return equipped;
}

export function setLoadout(loadout: Loadout): void {
  equipped = loadout;
}

// Jak łączyć procenty z kilku źródeł: gra tego nie podaje, więc użytkownik wybiera (zapamiętane w przeglądarce).
const MODE_KEY = "arc-lo-mul";
let multiplies = store.get<number>(MODE_KEY, 0) === 1;

/** Procenty mnożą się osobno zamiast sumować. */
export const percentsMultiply = (): boolean => multiplies;

export function setPercentsMultiply(on: boolean): void {
  multiplies = on;
  store.set(MODE_KEY, on ? 1 : 0);
}
