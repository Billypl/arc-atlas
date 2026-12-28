/* ---------- link do broni z dodatkami ---------- */
// #kettle-v;lo=angled-grip-iii,x-rounds; po wczytaniu hash wraca do samego przedmiotu.
import { slug } from "../../game/names";
import { decodeLoadout, encodeLoadout, type Loadout } from "../../game/addons";
import { weaponOf, type Weapon } from "../../game/weapon";
import { toast } from "../../shared/toast";
import { idx } from "../../shared/view";
import { setLoadout } from "./state";
import { t } from "./texts";

export function loadoutUrl(weapon: Weapon, loadout: Loadout): string {
  const code = encodeLoadout(loadout);
  const page = location.href.split("#")[0] + "#" + slug(weapon.name);
  return code ? `${page};lo=${code}` : page;
}

/** Zakłada dodatki z linku na broń i mówi, ilu nie dało się założyć (nie pasują albo się wykluczają). */
export function applyLoadout(name: string, code: string): void {
  const { loadout, skipped } = decodeLoadout(weaponOf(idx, name), code);
  setLoadout(loadout);
  // dopiero po narysowaniu strony broni: przycisk w komunikacie zależy od otwartego widoku
  if (skipped) setTimeout(() => toast(t("lo.linkBad", { n: skipped })), 0);
}
