// The card of an object that is there every round, or of a possible loot spot in the environment.
import type { Group } from "../../../game/loot-map/types";
import { pointLevel } from "../map/levels";
import { t } from "../texts";
import { familyName, fullName, nameOf, onlyIn } from "../wording";
import type { Card } from "./card-type";
import { contentList } from "./contents";
import { floorBox } from "./floors";
import { block, details, facts, heading, metres, muted, verdict } from "./parts";
import { shots } from "./shots";

function answer({ kind }: Group, when: string | null): HTMLElement {
  if (kind === "placed") return verdict(t("card.always"), when ?? t("card.always.every"));
  return verdict(t("card.maybe"), [t("card.maybe.note"), when].filter(Boolean).join(", "));
}

export function pointCard(group: Group, i: number): Card {
  const [x, y, z, round] = group.points[i];
  const isPlaced = group.kind === "placed";
  const spot = `${group.id}#${i}`;
  const family = isPlaced ? familyName(group.family) : t("card.environment", { category: nameOf(group.category) });
  const floor = floorBox(spot);
  return {
    heading: heading(group, family, pointLevel(group, i)),
    content: [
      answer(group, onlyIn(round)),
      isPlaced && shots(spot, fullName(group)),
      !isPlaced && muted(t("card.maybe.cap")),
      floor && block(t("card.where"), floor),
      !!group.can?.length && contentList(group.can),
      details(facts([
        [t("roll.cap"), isPlaced ? null : t("roll.cap.value")],
        [t("roll.tag"), group.tag],
        [t("roll.position"), metres([x, y, z])],
        [t("roll.class"), group.id],
      ])),
    ],
  };
}
