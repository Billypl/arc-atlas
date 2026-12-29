// How likely the spawner is to place something: the headline and the chance under each map condition.
import { groupBy } from "../../../game/collections";
import { NORMAL } from "../../../game/loot-map/rounds";
import type { Spot } from "../../../game/loot-map/types";
import { lootMap } from "../state";
import { t } from "../texts";
import { conditionList, conditionText, percent } from "../wording";
import { bars, block, muted, verdict } from "./parts";

/** Chances closer than this read as the same. */
const SAME = 0.02;

/** The round the headline chance is for: a normal one, or the condition with the best chance. */
function headlineRound({ byRoundAll, p }: Spot): string | undefined {
  if (byRoundAll?.has(NORMAL)) return NORMAL;
  return [...byRoundAll ?? []].find(([, chance]) => chance === p)?.[0];
}

export function chanceLine(spot: Spot): HTMLElement {
  if (spot.p === null) return verdict(t("card.script"), t("card.script.note"));
  const round = headlineRound(spot);
  const meaning = !round || round === NORMAL ? t("card.chance") : t("card.chance.during", { name: conditionText(round) });
  return verdict(percent(spot.p), meaning);
}

/** Every condition of the map, those with the same chance together: the normal round first, then from the best chance. */
export function chanceTable({ byRoundAll, p }: Spot): HTMLElement | null {
  if (p === null || !byRoundAll) return null;
  const chanceIn = (round: string): number => byRoundAll.get(round) ?? 0;
  const isNormal = (round: string): number => Number(round === NORMAL);
  const rounds = lootMap.rounds.toSorted((a, b) => isNormal(b) - isNormal(a) || chanceIn(b) - chanceIn(a));
  const isSame = rounds.every(round => Math.abs(chanceIn(round) - p) <= SAME);
  const content = isSame
    ? muted(t("card.chances.same"))
    : bars([...groupBy(rounds, round => percent(chanceIn(round)))].map(([text, same]) =>
      [conditionList(same), chanceIn(same[0]), text]));
  return block(t("card.chances"), content);
}
