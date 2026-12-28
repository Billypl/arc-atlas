// Co trzeba rozbić: HP, strzały i czas dla wybranej broni.
import type { Place } from "../../game/place-types";
import type { Target } from "../../game/time-to-kill";
import { bindGun, gun, gunPicker, killCells, paintKill } from "../../shared/encounters/weapon-picker";
import { fmt } from "../../shared/format";
import { t } from "./texts";

type PlaceTarget = NonNullable<Place["targets"]>[number];

/** Cele nie mają klas części jak maszyny, więc liczą się ×1. */
const asTarget = ({ hp }: PlaceTarget): Target => ({ cls: "Normal", hp });

function table(targets: PlaceTarget[]): string {
  const picked = gun();
  const head = `<th>${t("place.th.target")}</th>`
    + [t("arc.th.hp"), t("arc.th.shots"), t("arc.th.time")].map(label => `<th class="num">${label}</th>`).join("");
  const rows = targets.map((target, index) => {
    const [shots, time] = killCells(asTarget(target), picked);
    return `<tr data-t="${index}"><td>${t(`place.t.${target.k}`)} <span class="arc-x">${target.n}×</span></td>`
      + `<td class="num"><b>${fmt(target.hp)}</b></td><td class="num k-n">${shots}</td><td class="num k-s">${time}</td></tr>`;
  });
  return `<div class="tblwrap"><table class="arc-t pl-t"><thead><tr>${head}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
}

/** Bez HP w plikach gry sama lista. */
function plainList(targets: PlaceTarget[]): string {
  const rows = targets.map(({ k, n }) =>
    `<li><b>${n}×</b> ${t(`place.t.${k}`)} <span class="m">· ${t("place.noHp")}</span></li>`);
  return `<ul>${rows.join("")}</ul>`;
}

export function targets({ targets }: Place): string {
  if (!targets) return "";
  const content = targets.some(({ hp }) => hp) ? gunPicker() + table(targets) : plainList(targets);
  return `<section class="arc-atk" aria-labelledby="pl-t"><h2 id="pl-t">${t("place.targets")}</h2>${content}</section>`;
}

export function bindTargets({ targets = [] }: Place): void {
  bindGun(() => {
    for (const row of document.querySelectorAll<HTMLElement>("tr[data-t]")) {
      paintKill(row, asTarget(targets[Number(row.dataset.t)]));
    }
  });
}
