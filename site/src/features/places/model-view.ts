/*
 * Model miejsca z kontrolkami. Cztery rodzaje, każdy w swoim miejscu i o swoim wyglądzie:
 * lista obok modelu: gdzie jesteś; ramka modelu: jak patrzysz; listy rozwijane: układ z rajdu; pola wyboru: co wyróżnić.
 */
import { selectBox } from "../../shared/select";
import { stageHtml } from "../../shared/viewer/stage";
import { cameraSettings, hint, lookButtons } from "./looks";
import { marksSection } from "./marks";
import { raidSection } from "./raid-layout";
import { roomList, roomOptions } from "./rooms";
import { routeSection } from "./route-map";
import { t } from "./texts";
import type { PlaceView } from "./view-state";

/** Pasek nad modelem: pokój (na telefonie lista rozwijana), przekrój i sposób patrzenia. */
function frameHead(view: PlaceView): string {
  const { model } = view;
  // przy samym kadłubie i jednej części nie ma czego prześwietlać
  if (model.parts.length <= 2) return "";
  const room = model.rooms
    ? `<strong class="pl-where" id="pl-where">${t("place.room.all")}</strong>`
      + selectBox({ id: "pl-room", label: t("place.rooms"), options: roomOptions(view) })
    : "";
  return `<div class="pl-head">${room}
    <label class="pl-cut" hidden>${t("place.cut")} <input type="range" id="pl-cut" min="5" max="100" value="100"></label>
    <div class="pl-look" role="group" aria-labelledby="pl-look"><span id="pl-look">${t("place.look")}</span>`
    + `<div class="seg" id="pl-seg">${lookButtons(view)}</div></div>
  </div>`;
}

function frame(view: PlaceView): string {
  const { model } = view;
  const motion = model.movers
    ? `<section class="pl-lz" id="pl-motion" aria-label="${t("place.motion")}" hidden></section>`
    : "";
  const step = model.steps
    ? `<section class="pl-lz" id="pl-step" aria-label="${t("place.steps")}" aria-live="polite" hidden></section>`
    : "";
  return `<div class="pl-frame">${frameHead(view)}${stageHtml()}${motion}${step}
    <div class="pl-foot"><p class="note" id="pl-hint">${hint(view)}</p>`
    + `<button class="btn sm ghost" id="arc-reset">${t("arc.reset")}</button></div>
    ${cameraSettings(view)}</div>`;
}

function side(view: PlaceView): string {
  const { rooms, vars } = view.model;
  if (!rooms && !vars) return "";
  const list = rooms
    ? `<nav class="pl-rooms" aria-labelledby="pl-rooms"><h2 id="pl-rooms">${t("place.rooms")}</h2>`
      + `<div id="pl-roomlist">${roomList(view)}</div></nav>`
    : "";
  return `<div class="pl-side">${list}${vars ? raidSection(view) : ""}</div>`;
}

export function modelView(view: PlaceView): string {
  const { rooms, routes } = view.model;
  return `<div class="pl-view${rooms ? " has-rooms" : ""}">${frame(view)}${side(view)}${marksSection(view)}`
    + `${routes ? routeSection(view) : ""}</div>`;
}
