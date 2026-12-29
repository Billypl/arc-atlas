// Co gracz ogląda na modelu miejsca.
import { chosen, countOf, type Picked } from "../../game/place-layout";
import type { Place, PlaceModel } from "../../game/place-types";
import type { Stand } from "../../shared/viewer/camera-rig";

export interface PlaceView {
  readonly place: Place;
  readonly model: PlaceModel;
  /** części wyróżnione na modelu (puste: wszystkie zwyczajnie) */
  selected: Set<number>;
  /** te z nich, które są w oglądanym pokoju i układzie */
  lit: Set<number>;
  /** cały model bez kadłuba */
  xray: boolean;
  /** oglądane pomieszczenie (indeks w rooms); null: cały model */
  room: number | null;
  /** kamera stoi w środku */
  inside: boolean;
  /** widok prosto z góry */
  plan: boolean;
  /** oglądany krok przy przyciskach */
  step: number | null;
}

export const newView = (place: Place, model: PlaceModel): PlaceView => ({
  place,
  model,
  selected: new Set(),
  lit: new Set(),
  xray: false,
  room: null,
  inside: false,
  plan: false,
  step: null,
});

/** Po ruchu kamery w podglądzie przyciski idą za nią: to on pamięta, z jakiego widoku gracz wszedł do środka. */
export function followCamera(view: PlaceView, stand: Stand): void {
  view.inside = stand === "inside";
  view.plan = stand === "plan";
}

/** Układ z rajdu gracza; zostaje przy przejściu między miejscami. */
export const picked: Picked = {};

/** Sztuki części przy wybranym układzie. */
export const countNow = (model: PlaceModel, part: number): number => countOf(model, part, chosen(model, picked));

/** Rodzaj oglądanego pokoju; null: cały model. */
export const roomKind = ({ model, room }: PlaceView): string | null => room === null ? null : model.rooms![room].k;

/** W sali laserów widać promienie, a oś czasu pokazuje ich odległość. */
export const isInLasers = (view: PlaceView): boolean =>
  !!view.model.lasers && roomKind(view) === view.model.lasers.room;
