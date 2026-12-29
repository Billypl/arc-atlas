// The loot map (loot/index.html): where containers, caches and machines are, and what the containers can hold.
import type { Selection } from "../../game/loot-map/types";
import { $ } from "../../shared/dom";
import { el } from "../../shared/el";
import { paintTexts } from "../../shared/i18n/paint";
import { bindAddress, leaveCard, pushCard, writeAddress } from "./address";
import { drawCard } from "./card/card";
import { addControls } from "./map/controls";
import { bindMarkers, drawMarkers } from "./map/draw";
import { drawLevels, levelOf, setLevel } from "./map/levels";
import { onMap, stage } from "./map/stage";
import { bindTips } from "./map/tooltip";
import { bindView, revealSelected } from "./map/view";
import { bindNavigation, openFirst } from "./open-map";
import { connectPage } from "./page";
import { bindLegend, drawLegend } from "./sidebar/legend";
import { popover } from "./sidebar/popover";
import { bindSearch } from "./sidebar/search-box";
import { bindSheet, labelSheet } from "./sidebar/sheet";
import { drawMapSwitch, drawSidebar } from "./sidebar/sidebar";
import { lootMap, state } from "./state";
import { t } from "./texts";
import { dropViewerEntry } from "./viewer";
import "./styles/layout.css";
import "./styles/sidebar.css";
import "./styles/families.css";
import "./styles/results.css";
import "./styles/map.css";
import "./styles/card.css";
import "./styles/viewer.css";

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
  revealSelected();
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

/** The page's own words: its HTML, the buttons on the map and the "?" window. */
function paintOwn(): void {
  paintTexts(key => t(key as "map.pageTitle"));
  labelSheet();
  drawLegend();
}

/** For a new language. */
export function repaint(): void {
  paintOwn();
  if (!lootMap) return;
  drawMapSwitch();
  drawLevels();
  refresh();
}

function showError({ message }: Error): void {
  $("#groups").replaceChildren(el("p", { class: "empty" }, t("map.noData", { error: message })));
}

export function start(): void {
  dropViewerEntry();
  connectPage({ refresh, redraw: drawMarkers, select });
  document.body.append(popover);
  addControls();
  bindMarkers();
  bindTips();
  bindView();
  bindAddress();
  bindNavigation();
  bindSearch();
  bindLegend();
  bindSheet();
  paintOwn();
  openFirst().catch(showError);
}

// for checks in a headless browser (pipeline/maps/docs/PIPELINE.md)
if (import.meta.env.DEV) Object.assign(window, { __select: select, app: { state, select, map: stage, ll: onMap } });
