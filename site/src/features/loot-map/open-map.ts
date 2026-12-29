// Loads a map and puts on the screen what the address says.
import { isItemCode, parseLink, rowsIn, selectionIn, type Link } from "../../game/loot-map/link";
import { prepareItems, prepareMap } from "../../game/loot-map/prepare";
import type { FloorSpot, LootItemData, MapData } from "../../game/loot-map/types";
import { $ } from "../../shared/dom";
import { isOwnAddress, rememberAddress, writeAddress } from "./address";
import { drawLevels } from "./map/levels";
import { toast } from "./map/message";
import { onMap, stage } from "./map/stage";
import { fitMap, revealSelected } from "./map/view";
import { refresh } from "./page";
import { drawMapSwitch } from "./sidebar/sidebar";
import { items, lootMap, setItems, setLootMap, state } from "./state";
import { t } from "./texts";
import { loadThumbs } from "./thumbs";
import { isGroupOn, loadVisibility, setGroupsOn } from "./visibility";
import { isViewerBack } from "./viewer";
import { nameOf } from "./wording";

/** A data file; `missing` when there is none (not every map has all of them). */
async function load<T>(file: string, missing: T): Promise<T> {
  try {
    const response = await fetch(`data/${file}.json`);
    return response.ok ? await response.json() as T : missing;
  } catch {
    return missing;
  }
}

async function loadMap(id: string): Promise<void> {
  const [data, floors, cutOpen] = await Promise.all([
    fetch(`data/${id}.json`).then(response => response.json() as Promise<MapData>),
    load<Record<string, FloorSpot[]>>(`${id}.floors`, {}),
    load<string[]>(`${id}.sections`, []),
  ]);
  setLootMap({ ...prepareMap(data), floors, cutOpen: new Set(cutOpen) });
  state.level = 0;
  state.selected = null;
  loadVisibility(lootMap.groups);
}

export async function openMap(id: string): Promise<void> {
  await loadMap(id);
  drawMapSwitch();
  drawLevels();
  fitMap();
  refresh();
}

/* ---------- the address ---------- */

function applyRows(code: string): void {
  const on = rowsIn(code);
  const shown = new Set(lootMap.rows.filter((_, i) => on.has(i)).flatMap(({ ids }) => ids));
  setGroupsOn(lootMap.rows.flatMap(({ groups }) => groups), ({ id }) => shown.has(id));
}

function applyFilters({ params, view }: Link): void {
  const rows = params.get("f");
  if (rows !== null) applyRows(rows);
  state.query = params.get("q") ?? "";
  $<HTMLInputElement>("#find").value = state.query;
  const code = params.get("i");
  const index = code ? items.findIndex(({ ids }) => isItemCode(code, ids)) : -1;
  state.item = index < 0 ? null : index;
  if (view) stage.setView(onMap([view.x * 100, view.y * 100]), view.zoom, { animate: false });
}

function applySelection({ params }: Link): void {
  const found = selectionIn(params, lootMap);
  state.selected = found?.selected ?? null;
  // a shared spot whose row this browser hides: show that row
  const row = found && lootMap.rows.find(({ ids }) => ids.includes(found.group));
  if (row && !row.ids.some(isGroupOn)) setGroupsOn(row.groups, () => true);
}

/** Back and Forward between our own entries bring only the card and the level: the filters and the view stay. */
async function applyAddress(isBack: boolean): Promise<void> {
  rememberAddress();
  const link = parseLink(location.hash);
  const isKnown = state.maps.some(({ map }) => map === link.map);
  const id = isKnown ? link.map : lootMap?.id ?? state.maps[0].map;
  const isOther = id !== lootMap?.id;
  if (isOther) await openMap(id);
  if (isKnown) {
    const level = Number(link.params.get("l")) || 0;
    state.level = level < lootMap.layers.length ? level : 0;
    if (!isBack || isOther) applyFilters(link);
    applySelection(link);
  }
  drawLevels();
  refresh();
  revealSelected();
  if (link.map && !isKnown) toast(t("map.unknown", { id: link.map, map: nameOf(lootMap.name) }));
}

/* ---------- start ---------- */

export async function openFirst(): Promise<void> {
  const [maps, itemData] = await Promise.all([
    fetch("data/index.json").then(response => response.json() as Promise<typeof state.maps>),
    load<LootItemData[]>("items", []),
    loadThumbs(),
  ]);
  state.maps = maps;
  setItems(prepareItems(itemData));
  await applyAddress(false);
}

export function bindNavigation(): void {
  $<HTMLSelectElement>("#mapsel").addEventListener("change", ({ currentTarget }) => {
    void openMap((currentTarget as HTMLSelectElement).value);
  });
  window.addEventListener("popstate", ({ state: entry }) => {
    if (isViewerBack()) {
      writeAddress();
      return;
    }
    // an address typed by hand has no entry of ours: hashchange handles it
    if (state.maps.length && entry?.app) void applyAddress(true);
  });
  window.addEventListener("hashchange", () => {
    if (state.maps.length && !isOwnAddress()) void applyAddress(false);
  });
}
