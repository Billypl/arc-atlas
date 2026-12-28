// Układ w rajdzie gracza: wybór trasy i labiryntu oraz maszyny, które wtedy stoją w miejscu.
import { allowedKeys, chosenKeys, routeKey, slots } from "../../game/place-layout";
import { foes, type Standing } from "../../game/place-machines";
import type { PlaceModel } from "../../game/place-types";
import { options, selectBox } from "../../shared/select";
import { range } from "./parts";
import { machineLink } from "./rich-text";
import { t, type Key } from "./texts";
import { picked, roomKind, type PlaceView } from "./view-state";

function machineRow([id, min, max, groups, spots]: Standing): string {
  const from = spots > groups ? ` <span>${t("place.foes.spots", { n: spots })}</span>` : "";
  return `<div><dt>${machineLink(id)}${from}</dt><dd>${range(min, max)}</dd></div>`;
}

function machines(heading: string, standing: Standing[]): string {
  const rows = standing.length
    ? `<dl class="pl-facts">${standing.map(machineRow).join("")}</dl>`
    : `<p class="note">${t("place.foes.none")}</p>`;
  return `<h3>${heading}</h3>${rows}`;
}

/** Maszyny w oglądanym pokoju i na całej trasie. */
export function machineFacts(view: PlaceView): string {
  const route = routeKey(view.model, picked);
  const room = roomKind(view);
  const here = room ? machines(t("place.foes.here"), foes(view.model, route, room)) : "";
  return here + machines(t("place.foes.all"), foes(view.model, route));
}

/** Lista wariantów jednego rodzaju. Labirynty tylko te, które ta trasa losuje. */
function variantBox(model: PlaceModel, kind: string, all: string[]): string {
  const current = chosenKeys(model, picked);
  const keys = allowedKeys(model, kind, all, picked);
  const choices = keys.map(key => ({ value: key, label: key.split(":")[1], selected: current.includes(key) }));
  return selectBox({
    id: `pl-var-${kind}`,
    label: t(`place.var.${kind}` as Key),
    options: options(choices.length ? choices : [{ value: "", label: t("place.var.none"), selected: true }]),
    attributes: ` data-var="${kind}"`,
    disabled: keys.length < 2,
  });
}

/** Wybór układu i to, co z niego wynika. */
export function raidPicks(view: PlaceView): string {
  const { model } = view;
  const boxes = slots(model).map(([kind, keys]) => variantBox(model, kind, keys)).join("");
  return boxes + (model.spawns ? `<div id="pl-foes">${machineFacts(view)}</div>` : "");
}

export const raidSection = (view: PlaceView): string =>
  `<section class="pl-raid" aria-labelledby="pl-raid"><h2 id="pl-raid">${t("place.raid")}</h2>`
  + `<p class="note">${t("place.raid.note")}</p><div id="pl-picks">${raidPicks(view)}</div></section>`;
