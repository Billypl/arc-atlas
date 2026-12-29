/* ---------- spis stron: adres, dział w menu i to, co rysuje panel ---------- */
import { bindGear, renderGear } from "../features/gear/gear";
import { bindGraph, renderGraph } from "../features/graph/item/graph";
import { bindMap, renderMap } from "../features/graph/map/map";
import { bindHome, renderHome } from "../features/home/home";
import { renderMissing } from "../features/home/missing";
import { bindSearchBox } from "../features/home/search/field";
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
import { V, type View } from "../shared/view";
import { currentTab } from "./tabs";

type Draw = (panel: HTMLElement, mode?: PanelMode) => void;

/** Dział w menu nagłówka (data-sec w parts/header.html). */
export type Section = "items" | "places" | "machines" | "map" | "list";

export interface Page {
  draw: Draw;
  /** stały adres (bez #); strony konkretnych rzeczy mają własne adresy, patrz route.ts */
  address?: string;
  /** dział zaznaczony w menu; bez tego żaden */
  section?: () => Section;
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

const isPlace = (): boolean => !!V.place;

export const PAGES: Record<View, Page> = {
  home: { address: "", draw: view(renderHome, bindHome), title: () => "" },
  items: { address: "items", section: () => "items", draw: view(renderCatalog, bindCatalog), title: catalogTitle },
  item: { section: () => "items", draw: drawItem, hasHead: true, hasDock: true },
  amp: { section: () => "items", draw: renderAmpPage, hasHead: true, hasDock: true },
  places: {
    address: "places",
    section: () => "places",
    draw: view(renderPlaces, () => bindPlaces(redraw)),
    title: () => t("place.title"),
  },
  machines: {
    address: "arcs",
    section: () => "machines",
    draw: view(renderMachines, () => bindMachines(redraw)),
    title: () => t("arc.title"),
  },
  arcs: {
    section: () => isPlace() ? "places" : "machines",
    draw: panel => (isPlace() ? drawPlace : drawMachine)(panel),
    title: () => t(isPlace() ? "place.title" : "arc.title"),
  },
  map: { address: "map", section: () => "map", draw: view(renderMap, bindMap), title: () => t("map.title"), hasDock: true },
  list: { address: "list", section: () => "list", draw: view(renderListPage, bindListPage), title: () => t("list.title") },
  missing: { draw: view(renderMissing, bindSearchBox), title: () => t("miss.title") },
};
