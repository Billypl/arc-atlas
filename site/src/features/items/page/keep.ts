// „Nie sprzedawaj”: do czego przedmiot jest potrzebny poza craftingiem.
import { groupBy } from "../../../game/collections";
import { pendingUps } from "../../../shared/badges";
import { esc } from "../../../shared/dom";
import { fmt } from "../../../shared/format";
import { V, idx } from "../../../shared/view";
import { t } from "../texts";

/** Tyle powodów widać od razu, reszta po kliknięciu. */
const SHOWN = 6;

export interface Need {
  name: string;
  kind: string;
  qty: number;
}

/** Projekt z kilkoma etapami to jeden wiersz na etap, bo etapy robi się po kolei. */
function projectNeeds(item: string): Need[] {
  const projects = groupBy(idx.projs.get(item) || [], ({ project }) => project);
  return [...projects].flatMap(([project, parts]) => {
    const stages = [...groupBy(parts, ({ stage }) => stage)].sort(([a], [b]) => a - b);
    return stages.map(([stage, own]) => ({
      name: project,
      kind: stage ? `${t("head.chip.project")} · ${t("keep.stage", { n: stage })}` : t("head.chip.project"),
      qty: own.reduce((sum, { qty }) => sum + qty, 0),
    }));
  });
}

/** Stoły, projekty, questy, amplifikacje i badania. Ulepszenia stołów, które już masz (Moja baza), się nie liczą. */
export function needsOf(item: string): Need[] {
  const research = item === "Research Points" ? [] : idx.resUse.get(item) || [];
  return [
    ...pendingUps(item).map(({ station, level, qty }) => ({ name: `${station} ${level}`, kind: t("head.chip.station"), qty })),
    ...projectNeeds(item),
    ...(idx.quests.get(item) || []).map(({ quest, qty }) => ({ name: quest, kind: t("head.chip.quest"), qty })),
    ...(idx.ampUse.get(item) || []).map(({ weapon, amp, qty }) => ({ name: `${weapon} · ${amp}`, kind: t("head.chip.amp"), qty })),
    ...research.map(({ project, qty }) => ({ name: project, kind: t("head.chip.research"), qty })),
  ];
}

const row = ({ name, kind, qty }: Need): string =>
  `<li><span>${esc(name)} <em>· ${kind}</em></span><b>×${fmt(qty)}</b></li>`;

function moreButton(total: number): string {
  if (total <= SHOWN) return "";
  const label = V.keepAll ? t("keep.less") : t("keep.more", { n: total });
  return `<div class="more"><button class="btn sm ghost" id="keepmore" aria-expanded="${V.keepAll}">${label}</button></div>`;
}

export function keepBlock(needs: Need[]): string {
  if (!needs.length) return "";
  const shown = V.keepAll ? needs : needs.slice(0, SHOWN);
  return `<section class="keep" aria-labelledby="keep-h"><ul>${shown.map(row).join("")}</ul>${moreButton(needs.length)}</section>`;
}
