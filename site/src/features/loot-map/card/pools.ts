// The rolls that can switch a spawner on, as the game does them.
import { highlightOf } from "../../../game/loot-map/pools";
import { isPlayerRound } from "../../../game/loot-map/rounds";
import type { Activity, Choice, Spot } from "../../../game/loot-map/types";
import { el } from "../../../shared/el";
import { select } from "../page";
import { lootMap, state } from "../state";
import { t, tn } from "../texts";
import { conditionText, percent } from "../wording";

const range = ({ min, max }: { min: number; max: number }): string => min === max ? String(max) : `${min}–${max}`;

function choiceLine(choice: Choice): HTMLElement {
  const { title, branch, of, weighted, p } = choice;
  const parts = [
    t("roll.choice", { title: title || "?", range: range(choice), of }),
    branch && t("roll.branch", { branch }),
    weighted && t("roll.weighted"),
    percent(p),
  ];
  return el("p", { class: "choice" }, parts.filter(Boolean).join(" · "));
}

function rollLine(activity: Activity): HTMLElement {
  const { of, p, choices } = activity;
  const reached = choices.reduce((chance, choice) => chance * choice.p, 1);
  const each = of > 1 && ` ${t("roll.each", { p: percent(p / Math.max(1e-9, reached)) })}`;
  return el("p", {}, t("roll.pool", { range: range(activity), of }), each);
}

/** What the outlines on the map mean. */
function highlightLine(): HTMLElement | null {
  const highlight = highlightOf(lootMap, state.selected);
  if (!highlight) return null;
  const { members, rivals } = highlight;
  return el("p", { class: "muted" }, tn("roll.highlighted", members.size),
    rivals.size > 0 && `; ${t("roll.rivals", { n: rivals.size })}`);
}

function poolBox(spot: Spot, activity: Activity, isCurrent: boolean): HTMLElement {
  const { pool, rounds, choices } = activity;
  const roundTags = rounds.filter(isPlayerRound).map(round => el("span", {}, conditionText(round)));
  return el("div", { class: `pool ${isCurrent ? "cur" : ""}`, onclick: () => select({ type: "spawner", id: spot.id, pool }) },
    el("div", { class: "path" }, activity.activity || t("roll.unnamed")),
    rollLine(activity),
    choices.map(choiceLine),
    el("p", { class: "rounds" }, roundTags),
    isCurrent && highlightLine());
}

/** The current pool goes first; a click on another one highlights it on the map. */
export function poolList(spot: Spot, currentPool: string | null): HTMLElement[] {
  const isCurrent = ({ pool }: Activity): boolean => pool === currentPool;
  const sorted = spot.activities.toSorted((a, b) => Number(isCurrent(b)) - Number(isCurrent(a)));
  return sorted.map(activity => poolBox(spot, activity, isCurrent(activity)));
}
