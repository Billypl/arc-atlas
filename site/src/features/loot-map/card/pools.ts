// The rolls that can switch a spawner on, as the game does them.
import { conditionName } from "../../../game/loot-map/object-names";
import { highlightOf } from "../../../game/loot-map/pools";
import { isPlayerRound } from "../../../game/loot-map/rounds";
import type { Activity, Choice, Spot } from "../../../game/loot-map/types";
import { el } from "../../../shared/el";
import { select } from "../page";
import { lootMap, state } from "../state";
import { percent } from "../wording";

const range = ({ min, max }: { min: number; max: number }): string => min === max ? String(max) : `${min}–${max}`;

function choiceLine(choice: Choice): HTMLElement {
  const { title, branch, of, weighted, p } = choice;
  return el("p", { class: "choice" },
    `First, node "${title || "?"}" picks ${range(choice)} of ${of} branches`,
    branch && ` — this one is "${branch}"`,
    weighted && " (weighted)",
    ` · ${percent(p)}`);
}

function rollLine(activity: Activity): HTMLElement {
  const { of, p, choices } = activity;
  const reached = choices.reduce((chance, choice) => chance * choice.p, 1);
  const each = of > 1 && ` (each ~${percent(p / Math.max(1e-9, reached))})`;
  return el("p", {}, "The game rolls ", el("b", {}, range(activity)), ` of the ${of} spawners in this pool`, each, ".");
}

/** What the outlines on the map mean. */
function highlightLine(): HTMLElement | null {
  const highlight = highlightOf(lootMap, state.selected);
  if (!highlight) return null;
  const { members, rivals } = highlight;
  return el("p", { class: "muted" }, `Highlighted: ${members.size} loot spawners in this pool`,
    rivals.size > 0 && `; thin yellow outline = ${rivals.size} from competing branches`);
}

function poolBox(spot: Spot, activity: Activity, isCurrent: boolean): HTMLElement {
  const { pool, rounds, choices } = activity;
  const roundTags = rounds.filter(isPlayerRound).map(round => el("span", {}, conditionName(round)));
  return el("div", { class: `pool ${isCurrent ? "cur" : ""}`, onclick: () => select({ type: "spawner", id: spot.id, pool }) },
    el("div", { class: "path" }, activity.activity || "(unnamed)"),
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
