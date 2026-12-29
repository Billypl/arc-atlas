// Podpina kontrolki modelu miejsca i wczytuje sam model.
import { routeKey } from "../../game/place-layout";
import { $, $opt } from "../../shared/dom";
import { getLang } from "../../shared/i18n";
import { showModel, viewer } from "../../shared/viewer/stage";
import { Controller } from "./controller";
import { modelFile } from "./data";
import { bindCameraSettings, type Look } from "./looks";
import { bindMotion } from "./motion-panel";
import { isCalm } from "./motion-state";
import { isMachine, isWall, TONE } from "./parts";
import { picked, type PlaceView } from "./view-state";

/** Jeden nasłuch na pojemnik, bo jego przyciski rysują się od nowa. */
function onClick(box: HTMLElement | null, selector: string, action: (button: HTMLElement) => void): void {
  if (!box) return;
  box.onclick = event => {
    const button = (event.target as HTMLElement).closest<HTMLElement>(selector);
    if (button) action(button);
  };
}

function scrollToModel(): void {
  $opt(".pl-frame")?.scrollIntoView({ block: "center", behavior: isCalm() ? "auto" : "smooth" });
}

/* ---------- pokoje i graf tras ---------- */

function bindRooms(controller: Controller): void {
  const goTo = (room: string): void => controller.goTo(room ? Number(room) : null, controller.view.inside);
  const select = $opt<HTMLSelectElement>("#pl-room");
  if (select) select.onchange = () => goTo(select.value);
  onClick($opt("#pl-roomlist"), "[data-room]", ({ dataset }) => goTo(dataset.room!));
  onClick($opt("#pl-mapbox"), "[data-route]", ({ dataset }) => {
    const { route, go } = dataset;
    if (route && route !== routeKey(controller.view.model, picked)) controller.pickVariant("route", route);
    if (!go) return;
    goTo(go);
    scrollToModel();
  });
}

/** Wskazanie sali w grafie zaznacza ją we wszystkich trasach. */
function bindSameRoom(): void {
  const graph = $opt("#pl-mapbox");
  if (!graph) return;
  const mark = (event: Event, on: boolean): void => {
    const kind = (event.target as HTMLElement).closest<HTMLElement>("[data-k]")?.dataset.k;
    for (const node of graph.querySelectorAll<HTMLElement>(".pl-node")) {
      node.classList.toggle("same", on && node.dataset.k === kind);
    }
  };
  graph.onpointerover = event => mark(event, true);
  graph.onpointerleave = event => mark(event, false);
}

/* ---------- reszta kontrolek ---------- */

function bindSteps(controller: Controller): void {
  const goStep = ({ dataset }: HTMLElement): void => controller.goStep(dataset.step ? Number(dataset.step) : null);
  onClick($opt("#pl-step"), "[data-step]", goStep);
  onClick($opt("#pl-steplist"), "[data-step]", button => {
    goStep(button);
    scrollToModel();
  });
}

function bindMarks(root: HTMLElement, controller: Controller): void {
  for (const chip of root.querySelectorAll<HTMLElement>("[data-part]")) {
    const part = Number(chip.dataset.part);
    chip.onclick = () => controller.toggleMark(part);
    chip.onpointerenter = () => controller.point(part);
    chip.onpointerleave = () => controller.point(null);
  }
}

function bindView(controller: Controller): void {
  onClick($opt("#pl-seg"), "[data-look]", ({ dataset }) => controller.look(dataset.look as Look));
  const cut = $opt<HTMLInputElement>("#pl-cut");
  if (cut) cut.oninput = () => viewer?.cut(Number(cut.value) / 100);
  const picks = $opt("#pl-picks");
  if (picks) {
    picks.onchange = event => {
      const { dataset, value } = event.target as HTMLSelectElement;
      controller.pickVariant(dataset.var!, value);
    };
  }
  $("#arc-reset").onclick = () => viewer?.reset();
}

/* ---------- model ---------- */

/** Numery części danego rodzaju. */
const partsWhere = ({ model }: PlaceView, matches: (kind: string) => boolean): Set<number> =>
  new Set(model.parts.flatMap(({ k }, part) => matches(k) ? [part] : []));

/** Model jest na ekranie: dokłada układ, lasery i pokój wybrany w czasie wczytywania. */
function modelReady(controller: Controller): void {
  const { view } = controller;
  const { lasers } = view.model;
  if (viewer) {
    viewer.walls = partsWhere(view, isWall);
    viewer.pins = partsWhere(view, isMachine);
  }
  controller.applyLayout();
  if (lasers) void viewer?.loadLasers(lasers, `place-${view.place.id}-lasers`);
  if (view.room !== null) controller.goTo(view.room, view.inside);
}

export function bindModel(view: PlaceView, redraw: () => void): void {
  const { place, model } = view;
  const controller = new Controller(view);
  const root = $(".pl-view");
  bindRooms(controller);
  bindSameRoom();
  bindMotion(view, () => controller.toggleMoving());
  bindSteps(controller);
  bindView(controller);
  bindMarks(root, controller);
  bindCameraSettings(root);
  void showModel({
    file: modelFile(place),
    name: place.name[getLang()],
    model: model.model,
    tones: model.parts.map(({ k }) => TONE[k]),
    dots: model.parts.map(({ at }) => at),
    movers: model.movers,
    failed: redraw,
    ready: () => modelReady(controller),
  }, {
    hover: part => controller.point(part),
    pick: part => controller.pick(part),
    moved: stand => controller.cameraMoved(stand),
  });
}
