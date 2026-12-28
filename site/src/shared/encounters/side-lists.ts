// Lista po lewej: maszyny na stronie maszyny, miejsca na stronie miejsca.
import { getLang, t } from "../i18n";
import { sideNav } from "../side-nav";
import { idx } from "../view";
import { enemyName, hpText, sortedEnemies } from "./enemies";
import "./encounters.css";

export function machineNav(currentId: string): string {
  return sideNav(t("arc.list"), t("arc.title"), sortedEnemies().map(enemy => ({
    hash: `arc-${enemy.id}`,
    label: enemyName(enemy),
    current: enemy.id === currentId,
    tail: hpText(enemy),
  })));
}

export function placeNav(currentId: string): string {
  return sideNav(t("place.title"), t("place.title"), (idx.D.places || []).map(({ id, name }) => ({
    hash: `place-${id}`,
    label: name[getLang()],
    current: id === currentId,
  })));
}
