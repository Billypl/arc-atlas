// Graf tras: wspólny początek, tor na trasę, wspólny koniec.
import { routeKey, START_ROOMS } from "../../game/place-layout";
import { foes } from "../../game/place-machines";
import type { PlaceModel, RouteRules } from "../../game/place-types";
import { partName, range } from "./parts";
import { roomName } from "./rooms";
import { t } from "./texts";
import { picked, type PlaceView } from "./view-state";

/** Tego pokoju nie ma w grafie: mówi o nim opis nad nim. */
const JOINED = "tunnels";

interface Node {
  kind: string;
  /** drobne linie pod nazwą */
  notes?: string[];
  /** trasa toru; bez niej pokój jest wspólny */
  route?: string;
  mazes?: string[];
}

function nodeButton({ model, room }: PlaceView, { kind, notes = [], route = "", mazes }: Node): string {
  const index = model.rooms!.findIndex(({ k }) => k === kind);
  const isHere = index === room && (!route || route === routeKey(model, picked));
  const small = notes.filter(Boolean).map(note => `<small>${note}</small>`).join("");
  return `<button class="pl-node" data-k="${kind}" data-go="${index}" data-route="${route}"${isHere ? ' aria-current="true"' : ""}>`
    + `<b>${roomName(kind, mazes)}</b>${small}</button>`;
}

/** Maszyny w pokoju na tej trasie, w jednej linii. */
const machinesIn = (model: PlaceModel, kind: string, route: string): string =>
  foes(model, route, kind).map(([id, min, max]) => `${partName(id)} ${range(min, max)}`).join(", ");

/** Czym pokój różni się między trasami. */
function routeNote(kind: string, { mazes, cover }: RouteRules): string {
  if (kind === "lasers") return t("place.map.cover", { n: cover });
  if (kind !== "maze") return "";
  const numbers = mazes.map(key => key.split(":")[1]).join(", ");
  return mazes.length ? t("place.map.mazes", { v: numbers }) : t("place.map.targets");
}

function lane(view: PlaceView, route: string, rules: RouteRules): string {
  const { model } = view;
  const name = route.split(":")[1];
  const isOn = route === routeKey(model, picked);
  const nodes = rules.path.filter(kind => kind !== JOINED).map(kind => {
    const notes = [routeNote(kind, rules), machinesIn(model, kind, route)];
    return `<li>${nodeButton(view, { kind, notes, route, mazes: rules.mazes })}</li>`;
  });
  const label = `${t("place.var.route")} ${name}`;
  return `<li class="pl-lane${isOn ? " on" : ""}">`
    + `<button class="pl-lane-n" data-route="${route}" aria-pressed="${isOn}" aria-label="${label}">${name}</button>`
    + `<ol>${nodes.join("")}</ol></li>`;
}

export function routeMap(view: PlaceView): string {
  const { model } = view;
  const current = routeKey(model, picked);
  const start = START_ROOMS.map(kind => `<li>${nodeButton(view, { kind, notes: [machinesIn(model, kind, current)] })}</li>`);
  const lanes = Object.entries(model.routes!).map(([route, rules]) => lane(view, route, rules));
  return `<div class="pl-map-in"><ol class="pl-ends">${start.join("")}</ol><ul class="pl-lanes">${lanes.join("")}</ul>`
    + `<div class="pl-ends">${nodeButton(view, { kind: "final" })}</div></div>`;
}

export const routeSection = (view: PlaceView): string =>
  `<section class="pl-map" aria-labelledby="pl-map"><h2 id="pl-map">${t("place.map")}</h2>`
  + `<p class="note">${t("place.map.note")}</p><div class="pl-map-s" id="pl-mapbox">${routeMap(view)}</div></section>`;
