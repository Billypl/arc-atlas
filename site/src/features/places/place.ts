// Strona miejsca z łupem (#place-<id>): jak się dostać, co rozbić, kto broni i co można znaleźć.
import type { Place, PlaceModel } from "../../game/place-types";
import { help } from "../../shared/disclosure";
import { esc } from "../../shared/dom";
import { lootList } from "../../shared/encounters/loot-list";
import { placeNav } from "../../shared/encounters/side-lists";
import { getLang } from "../../shared/i18n";
import { icon } from "../../shared/icons";
import { wikiUrl } from "../../shared/links";
import { loadFailed, loading } from "../../shared/load-state";
import { scrollSide } from "../../shared/side-nav";
import { V, idx } from "../../shared/view";
import { hasModel } from "../../shared/viewer/files";
import { bindModel } from "./bind-model";
import { currentPlace, loadPlaces, mapNames, modelFile, modelOf, places } from "./data";
import { defenders } from "./defenders";
import { points } from "./how-to";
import { modelView } from "./model-view";
import { rich } from "./rich-text";
import { stepList } from "./steps";
import { bindTargets, targets } from "./targets";
import { t, type Key } from "./texts";
import { newView, type PlaceView } from "./view-state";
import "./places.css";

/** Widok narysowanego miejsca; null: miejsce bez modelu. */
let view: PlaceView | null = null;

function footer(wiki: string | undefined): string {
  const about = help("places", t("place.line", { v: esc(places!.version) }), t("place.how.note"));
  if (!wiki) return `<div>${about}</div>`;
  const label = `${t("head.wiki")}${icon("external", 14)}`;
  return `<div>${about}<p><a class="btn sm" href="${wikiUrl(wiki)}" target="_blank" rel="noopener">${label}</a></p></div>`;
}

/** Miejsca z krokami przy przyciskach nie mają osobnego opisu „jak”. */
const howTo = (place: Place, model: PlaceModel | undefined, isShown: boolean): string =>
  model?.steps ? stepList(model.steps, isShown) : points(place, "how");

export function renderPlace(): string {
  if (!places) return loading();
  const place = currentPlace();
  const model = modelOf(place);
  const isShown = hasModel(modelFile(place));
  const info = idx.D.places?.find(({ id }) => id === place.id);
  view = model && isShown ? newView(place, model) : null;
  return `<div class="arcs">${placeNav(place.id)}
    <div class="arc-main">
      <header class="arc-h"><h1>${esc(place.name[getLang()])}</h1><p class="arc-hp">${mapNames(place).map(esc).join(", ")}</p></header>
      <p class="pl-lead">${rich(t(`place.${place.id}.lead` as Key))}</p>
      ${view ? modelView(view) : ""}
      <div class="arc-cols pl-cols">
        <div class="arc-data">${howTo(place, model, isShown)}${points(place, "danger")}</div>
        <div class="arc-data">${lootList(info?.loot || [])}${targets(place)}${defenders(place)}</div>
      </div>
      ${footer(info?.wiki)}
    </div></div>`;
}

export function bindPlace(redraw: () => void): void {
  if (!places) {
    loadPlaces().then(() => {
      if (V.view === "arcs" && V.place) redraw();
    }).catch(loadFailed);
    return;
  }
  const place = currentPlace();
  document.title = `${place.name[getLang()]} · ${t("place.title")} · ARC Raiders Crafting Atlas`;
  scrollSide();
  if (view) bindModel(view, redraw);
  bindTargets(place);
}
