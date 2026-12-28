// The card of the selected spot. It answers the player's question first: what is here and how likely.
import type { Selection } from "../../../game/loot-map/types";
import { $ } from "../../../shared/dom";
import { el, nodes, type Children } from "../../../shared/el";
import { select } from "../page";
import { lootMap, state } from "../state";
import { pointCard } from "./point";
import { spawnerCard } from "./spawner";

const LABEL_TIME = 2000;

function shareButton(): HTMLElement {
  const label = "Copy link";
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(location.href);
      button.textContent = "Link copied";
    } catch {
      button.textContent = "Copy the address bar";
    }
    setTimeout(() => {
      button.textContent = label;
    }, LABEL_TIME);
  };
  const button = el("button", { class: "share", onclick: () => void copy() }, label);
  return button;
}

function content(selected: Selection): Children[] {
  if (selected.type === "point") {
    const group = lootMap.groupById.get(selected.group);
    return group ? pointCard(group, selected.i) : [];
  }
  const spot = lootMap.spotById.get(selected.id);
  return spot ? spawnerCard(spot, selected.pool) : [];
}

export function drawCard(): void {
  const { selected } = state;
  const box = $("#info");
  box.hidden = !selected;
  document.body.classList.toggle("card-open", !!selected);
  if (!selected) return;
  const grip = el("div", { class: "grab", "aria-hidden": "true" });
  const close = el("button", { class: "x", "aria-label": "Close", onclick: () => select(null) }, "×");
  box.replaceChildren(...nodes(grip, close, shareButton(), content(selected)));
}
