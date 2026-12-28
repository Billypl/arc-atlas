// Strona #map: wszystkie przepisy naraz.
import { slug } from "../../../game/names";
import { help } from "../../../shared/disclosure";
import { $, $opt, esc } from "../../../shared/dom";
import { icon } from "../../../shared/icons";
import { renderPanel } from "../../../shared/page";
import { M, saveMap } from "../../../shared/settings/map";
import { V, idx } from "../../../shared/view";
import { EMPTY_CARD } from "../item-card";
import { t } from "../texts";
import { zoomKeys, zoomTools } from "../zoom-tools";
import { drawMap } from "./draw";
import { loadForces, mapLayout } from "./layout";
import "../graph.css";

/** Stałe wyjście z mapy: do przedmiotu, z którego się przyszło, albo na stronę główną. */
function backLink(): string {
  const isKnown = V.cur !== "" && V.cur in idx.ITEMS;
  const target = isKnown ? esc(slug(V.cur)) : "";
  const label = isKnown ? t("map.back", { item: esc(V.cur) }) : t("map.home");
  return `<a href="#${target}"><span class="flip" aria-hidden="true">${icon("arrow", 12)}</span>${label}</a>`;
}

function findField(): string {
  const label = esc(t("map.find"));
  return `<label class="field-i">${icon("search", 14)}<input class="field" id="mfind" type="search" list="mnames"`
    + ` autocomplete="off" placeholder="${label}" aria-label="${label}"></label><datalist id="mnames"></datalist>`;
}

export function renderMap(): string {
  return `<div class="sec">
    <nav class="crumb back" aria-label="${esc(t("map.back.aria"))}">${backLink()}</nav>
    <div class="vhead"><h1>${t("map.title")}</h1></div>
    ${help("map", t("map.line"), `<p>${t("map.how")}</p>`)}
    <div class="controls">
      <label class="ctl" for="mrec"><input type="checkbox" id="mrec" ${M.recycle ? "checked" : ""}> ${t("map.recycle")}</label>
      ${findField()}
      <button class="btn sm" id="mcur">${icon("target", 14)}<span>${t("map.showCur", { item: esc(V.cur) })}</span></button>
    </div>
    <div class="gwrap map" id="gwrap">
      ${zoomTools()}
      ${EMPTY_CARD}
      <svg id="msvg" role="img" tabindex="0" aria-label="${esc(t("map.aria"))}" aria-describedby="gkeys"></svg>
      <p class="gstate" id="mstate">${t("map.loading")}</p>
      ${zoomKeys()}
    </div>
    <div class="legend" id="mlegend"></div>
  </div>`;
}

/** Układanie mapy blokuje stronę na chwilę, więc najpierw rysuje się „wczytywanie”. */
async function showMap(): Promise<void> {
  const forces = await loadForces();
  requestAnimationFrame(() => {
    const svg = $opt<SVGSVGElement>("#msvg");
    // gracz mógł już wyjść z mapy
    if (!svg) return;
    const layout = mapLayout(forces);
    $opt("#mstate")?.remove();
    drawMap(svg, layout);
  });
}

function showError(error: Error): void {
  const state = $opt("#mstate");
  if (!state) return;
  state.textContent = error.message;
  state.classList.add("err");
}

export function bindMap(): void {
  const recycling = $<HTMLInputElement>("#mrec");
  recycling.onchange = () => {
    M.recycle = recycling.checked;
    saveMap();
    renderPanel();
    $opt("#mrec")?.focus();
  };
  showMap().catch(showError);
}
