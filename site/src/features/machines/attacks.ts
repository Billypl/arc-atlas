// Obrażenia, które zadaje maszyna.
import type { Enemy, EnemyAttack } from "../../game/machine-types";
import { esc } from "../../shared/dom";
import { fmt } from "../../shared/format";
import { partList } from "./part-name";
import { t } from "./texts";

type Key = Parameters<typeof t>[0];

function attackRow(enemy: Enemy, { dmg, type, parts }: EnemyAttack): string {
  const from = partList(parts.map(index => enemy.parts[index]));
  const source = from ? ` <span class="m">· ${esc(from)}</span>` : "";
  return `<li><b>${fmt(dmg)}</b> ${t(`arc.d.${type}` as Key)}${source}</li>`;
}

export function attacks(enemy: Enemy): string {
  // kilka ataków z gry daje ten sam wiersz (np. lewa i prawa broń)
  const rows = [...new Set(enemy.attacks.map(attack => attackRow(enemy, attack)))];
  if (!rows.length) return "";
  return `<section class="arc-atk" aria-labelledby="arc-atk-h"><h2 id="arc-atk-h">${t("arc.attacks")}</h2>`
    + `<ul>${rows.join("")}</ul><p class="note">${t("arc.attacks.note")}</p></section>`;
}
