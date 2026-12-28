// Pomieszczenia: lista obok modelu, a na telefonie lista rozwijana.
import { roomOrder, ruleOf } from "../../game/place-layout";
import type { PlaceModel } from "../../game/place-types";
import { esc } from "../../shared/dom";
import { options } from "../../shared/select";
import { t, type Key } from "./texts";
import { picked, type PlaceView } from "./view-state";

/** mazes: labirynty trasy; trasa bez żadnego ma w tym miejscu salę z celami. */
export function roomName(kind: string, mazes?: string[]): string {
  const isTargetRoom = kind === "maze" && mazes?.length === 0;
  return t(`place.room.${isTargetRoom ? "targets" : kind}` as Key);
}

/** null: cały model. */
export function nameOf(model: PlaceModel, room: number | null): string {
  if (room === null) return t("place.room.all");
  return roomName(model.rooms![room].k, ruleOf(model, picked)?.mazes);
}

export function roomList({ model, room: current }: PlaceView): string {
  const { on, off } = roomOrder(model, picked);
  const row = (room: number | null): string => {
    const here = room === current ? ' aria-current="true"' : "";
    return `<li><button data-room="${room ?? ""}"${here}>${nameOf(model, room)}</button></li>`;
  };
  const closed = off.length ? `<h3>${t("place.rooms.off")}</h3><ul>${off.map(row).join("")}</ul>` : "";
  return `<ul>${row(null)}</ul><ol>${on.map(row).join("")}</ol>${closed}`;
}

export function roomOptions({ model, room: current }: PlaceView): string {
  const { on, off } = roomOrder(model, picked);
  const choices = (rooms: number[]): string =>
    options(rooms.map(room => ({ value: room, label: nameOf(model, room), selected: room === current })));
  const closed = off.length ? `<optgroup label="${esc(t("place.rooms.off"))}">${choices(off)}</optgroup>` : "";
  return options([{ value: "", label: t("place.room.all") }]) + choices(on) + closed;
}
