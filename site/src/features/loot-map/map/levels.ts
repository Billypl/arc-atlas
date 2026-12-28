/*
 * Levels of a map (Stella Montis, Spaceport …). The level of a spot is the one the in-game map shows there, from the
 * game's map-layer volumes (scripts/map_layers.py). Spots of the other levels stay on the map as dashed outlines, so a
 * spot on a stairway or under a balcony is still found from either level.
 */
import L from "leaflet";
import type { Group, Selection, Spawner } from "../../../game/loot-map/types";
import { $ } from "../../../shared/dom";
import { el } from "../../../shared/el";
import { writeAddress } from "../address";
import { redraw } from "../page";
import { lootMap, state } from "../state";
import { levelLabel } from "../wording";
import { imageLayer, layerBounds } from "./stage";

export const spotLevel = ({ lv }: Spawner): number => lv ?? 0;
export const pointLevel = ({ lv }: Group, i: number): number => lv?.[i] ?? 0;

export function levelOf(selected: Selection): number {
  if (selected.type === "point") {
    const group = lootMap.groupById.get(selected.group);
    return group ? pointLevel(group, selected.i) : state.level;
  }
  const spot = lootMap.spotById.get(selected.id);
  return spot ? spotLevel(spot) : state.level;
}

/** Names the level while not on the top one, so that a lower level is never mistaken for the surface. */
export const levelBanner = el("div", { class: "level-banner", hidden: true });

function drawSwitch(): void {
  const { layers } = lootMap;
  const buttons = layers.map((layer, i) => el("button", {
    role: "radio",
    "aria-checked": String(i === state.level),
    class: i === state.level ? "on" : "",
    onclick: () => {
      if (!setLevel(i)) return;
      redraw();
      writeAddress();
    },
  }, levelLabel(layer, layers)));
  const box = $("#levels");
  box.hidden = layers.length < 2;
  box.replaceChildren(...buttons);
  levelBanner.hidden = !state.level;
  levelBanner.textContent = state.level ? `${levelLabel(layers[state.level], layers)} · other levels: dashed outlines` : "";
}

/**
 * The other levels are drawn dimmed under the current one. Levels do not cover the same area, so a spot of another level
 * sits on its own level's dimmed image instead of in black.
 */
function drawImages(): void {
  const current = lootMap.layers[state.level];
  const others = lootMap.layers.filter(layer => layer !== current);
  imageLayer.clearLayers();
  for (const layer of others) {
    L.imageOverlay(`maps/${layer.texture}.webp`, layerBounds(layer), { opacity: 0.3 }).addTo(imageLayer);
  }
  L.imageOverlay(`maps/${current.texture}.webp`, layerBounds(current)).addTo(imageLayer);
}

export function drawLevels(): void {
  drawSwitch();
  drawImages();
}

/** false: it was already there. The markers are the caller's job. */
export function setLevel(level: number): boolean {
  if (level === state.level) return false;
  state.level = level;
  drawLevels();
  return true;
}
