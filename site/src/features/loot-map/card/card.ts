// The card of the selected spot. It answers the player's question first: what is here and how likely.
import type { Selection } from "../../../game/loot-map/types";
import { $ } from "../../../shared/dom";
import { el, nodes } from "../../../shared/el";
import { select } from "../page";
import { lootMap, state } from "../state";
import { t } from "../texts";
import type { Card } from "./card-type";
import { pointCard } from "./point";
import { spawnerCard } from "./spawner";

const LABEL_TIME = 2000;

function shareButton(): HTMLElement {
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(location.href);
      button.textContent = t("card.share.done");
    } catch {
      button.textContent = t("card.share.failed");
    }
    setTimeout(() => {
      button.textContent = t("card.share");
    }, LABEL_TIME);
  };
  const button = el("button", { class: "btn sm", onclick: () => void copy() }, t("card.share"));
  return button;
}

function cardOf(selected: Selection): Card | null {
  if (selected.type === "point") {
    const group = lootMap.groupById.get(selected.group);
    return group ? pointCard(group, selected.i) : null;
  }
  const spot = lootMap.spotById.get(selected.id);
  return spot ? spawnerCard(spot, selected.pool) : null;
}

function top(heading: HTMLElement | undefined): HTMLElement {
  const close = t("card.close");
  return el("header", { class: "card-top" },
    el("div", { class: "grab", "aria-hidden": "true" }),
    heading,
    el("div", { class: "card-acts" },
      shareButton(),
      el("button", { class: "btn sm ico", "aria-label": close, title: close, onclick: () => select(null) }, "×")));
}

/** The spot in the card, to tell a new one (it starts from the top) from the same one drawn again. */
let drawn = "";

function placeKey(selected: Selection): string {
  return selected.type === "point" ? `${selected.group}#${selected.i}` : selected.id;
}

export function drawCard(): void {
  const { selected } = state;
  const box = $("#info");
  box.hidden = !selected;
  document.body.classList.toggle("card-open", !!selected);
  if (!selected) return;
  const card = cardOf(selected);
  const { scrollTop } = box;
  box.replaceChildren(top(card?.heading), el("div", { class: "card-body" }, ...nodes(card?.content ?? [])));
  const key = placeKey(selected);
  box.scrollTop = key === drawn ? scrollTop : 0;
  drawn = key;
}
