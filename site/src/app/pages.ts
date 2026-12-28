/* ---------- spis stron: co rysuje panel dla każdego widoku ---------- */
import { bindGear, renderGear } from "../features/gear/gear";
import { bindGraph, renderGraph } from "../features/graph/item/graph";
import { bindMap, renderMap } from "../features/graph/map/map";
import { renderAmpPage } from "../features/items/amp/page";
import { bindCatalog, catalogTitle, renderCatalog } from "../features/items/catalog";
import { bindOverview, renderOverview } from "../features/items/page/overview";
import { bindListPage, renderListPage } from "../features/loot-list/page/page";
import { bindMachines, renderMachines } from "../features/machines/list";
import { bindMachine, renderMachine } from "../features/machines/machine";
import { bindPlaces, renderPlaces } from "../features/places/list";
import { bindPlace, renderPlace } from "../features/places/place";
import { t } from "../shared/i18n";
import { renderPanel, type PanelMode } from "../shared/page";
import { bindMissing, renderMissing } from "../ui/catalog";
import { bindHome, renderHome } from "../ui/home";
import { V, type View } from "../shared/view";
import { currentTab } from "./tabs";

type Draw = (panel: HTMLElement, mode?: PanelMode) => void;

interface Page {
  draw: Draw;
  /** tytuł karty przed nazwą strony (pusty: sama nazwa); bez tego pola widok ustawia tytuł sam */
  title?: () => string;
  /** nagłówek przedmiotu albo amplifikacji nad panelem */
  hasHead?: boolean;
  /** Lista w doku obok; gdzie indziej wystarcza przycisk w nagłówku */
  hasDock?: boolean;
}

/** Strona z dwóch funkcji widoku: treść, a potem podpięcie zdarzeń. */
function view(html: () => string, bind: (panel: HTMLElement) => void): Draw {
  return panel => {
    panel.innerHTML = html();
    bind(panel);
  };
}

// Widoki z danymi doczytywanymi osobno proszą o narysowanie jeszcze raz, gdy dane dojdą.
const redraw = (): void => renderPanel();

const drawMachine = view(renderMachine, () => bindMachine(redraw));
const drawPlace = view(renderPlace, () => bindPlace(redraw));
const drawGraph = view(renderGraph, bindGraph);
const drawGear = view(() => renderGear(V.cur), panel => bindGear(panel, V.cur));

const drawItem: Draw = (panel, mode) => {
  const tab = currentTab();
  if (tab === "graph") drawGraph(panel);
  else if (tab === "gear") drawGear(panel);
  else view(() => renderOverview(mode), bindOverview)(panel);
};

export const PAGES: Record<View, Page> = {
  home: { draw: view(renderHome, bindHome), title: () => "" },
  items: { draw: view(renderCatalog, bindCatalog), title: catalogTitle },
  item: { draw: drawItem, hasHead: true, hasDock: true },
  amp: { draw: renderAmpPage, hasHead: true, hasDock: true },
  map: { draw: view(renderMap, bindMap), title: () => t("map.title"), hasDock: true },
  list: { draw: view(renderListPage, bindListPage), title: () => t("list.title") },
  places: { draw: view(renderPlaces, () => bindPlaces(redraw)), title: () => t("place.title") },
  machines: { draw: view(renderMachines, () => bindMachines(redraw)), title: () => t("arc.title") },
  arcs: {
    draw: panel => (V.place ? drawPlace : drawMachine)(panel),
    title: () => t(V.place ? "place.title" : "arc.title"),
  },
  missing: { draw: view(renderMissing, bindMissing), title: () => t("miss.title") },
};
