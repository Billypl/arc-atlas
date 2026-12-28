// The loot map (loot/index.html): where containers, caches and machines are, and what the containers can hold.
import type { Selection } from "../../game/loot-map/types";
import { $ } from "../../shared/dom";
import { el } from "../../shared/el";
import { bindAddress, leaveCard, pushCard, writeAddress } from "./address";
import { drawCard } from "./card/card";
import { addControls } from "./map/controls";
import { bindMarkers, drawMarkers } from "./map/draw";
import { levelOf, setLevel } from "./map/levels";
import { onMap, stage } from "./map/stage";
import { bindView, revealSelected } from "./map/view";
import { bindNavigation, openFirst } from "./open-map";
import { connectPage } from "./page";
import { drawLegend } from "./sidebar/legend";
import { popover } from "./sidebar/popover";
import { bindSearch } from "./sidebar/search-box";
import { bindSheet } from "./sidebar/sheet";
import { drawSidebar } from "./sidebar/sidebar";
import { state } from "./state";
import { dropViewerEntry } from "./viewer";
import { ATLAS } from "./wording";
import "./style.css";

function refresh(): void {
  writeAddress();
  drawSidebar();
  drawCard();
  drawMarkers();
}

/** What had the focus before the card opened (a row of a list): it comes back there. */
let opener: Element | null = null;

function openCard(selected: Selection, isFirst: boolean): void {
  // a spot of another level (a dashed outline, a search result) brings its level
  setLevel(levelOf(selected));
  drawCard();
  drawMarkers();
  if (isFirst) $("#info").focus({ preventScroll: true });
  requestAnimationFrame(revealSelected);
  if (isFirst) pushCard();
  else writeAddress();
}

function closeCard(): void {
  drawCard();
  drawMarkers();
  if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
  opener = null;
  leaveCard();
}

function select(selected: Selection | null): void {
  const wasOpen = !!state.selected;
  if (!selected && !wasOpen) return;
  const { activeElement } = document;
  if (selected && !wasOpen) opener = activeElement === document.body ? null : activeElement;
  state.selected = selected;
  if (selected) openCard(selected, !wasOpen);
  else closeCard();
}

dropViewerEntry();
connectPage({ refresh, redraw: drawMarkers, select });
$(".kicker").replaceChildren(el("a", { href: ATLAS }, "Crafting Atlas"), " · loot map");
document.body.append(popover);
addControls();
bindMarkers();
bindView();
bindAddress();
bindNavigation();
bindSearch();
drawLegend();
bindSheet();

openFirst().catch((error: Error) => {
  $("#groups").replaceChildren(el("p", { class: "empty" }, `No data (${error.message}). Run: npm run data`));
});

// for checks in a headless browser (pipeline/maps/docs/PIPELINE.md)
if (import.meta.env.DEV) Object.assign(window, { __select: select, app: { state, select, map: stage, ll: onMap } });
