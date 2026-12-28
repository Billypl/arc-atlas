// Panel ruchu pod modelem: odtwarzanie, tempo, oś czasu i opis tego, co się rusza.
import { getLang } from "../../shared/i18n";
import { icon } from "../../shared/icons";
import { viewer } from "../../shared/viewer/stage";
import { SPAN, SPAN_ALL } from "../../shared/viewer/timeline";
import { decimal, FAR, NEAR, ringCurve, ringText } from "./laser-ring";
import { checkbox } from "./marks";
import { isRunning, motion, RATES } from "./motion-state";
import { partName } from "./parts";
import { t, type Key } from "./texts";
import { isInLasers, type PlaceView } from "./view-state";

/** Długość osi czasu w sekundach. */
export const spanOf = (view: PlaceView): number => isInLasers(view) ? SPAN : SPAN_ALL;

/** Opis chwili: czas, a w sali laserów także położenie promieni. */
export function momentText(view: PlaceView, time: number): string {
  const seconds = Math.floor((time % spanOf(view)) * 10) / 10;
  const clock = `${decimal(seconds)} s`;
  return isInLasers(view) ? `${clock} · ${ringText(view.model.lasers!, time)}` : clock;
}

export function playLabel(view: PlaceView): string {
  const running = isRunning(view);
  return `${icon(running ? "pause" : "play", 14)}<span>${t(running ? "place.motion.pause" : "place.motion.play")}</span>`;
}

/** Oś czasu. W sali laserów krzywa nad suwakiem to odległość promieni wewnętrznych od osi sali. */
function timeline(view: PlaceView): string {
  const now = viewer?.time ?? 0;
  const span = spanOf(view);
  const lasers = isInLasers(view) ? view.model.lasers! : null;
  const scale = lasers
    ? `<div class="pl-time-y" aria-hidden="true"><span>${FAR} m</span><span>${decimal(NEAR)} m</span></div>`
    : "";
  const label = t("place.motion.time");
  return `<div class="pl-time${lasers ? " lz" : ""}">${scale}
    <div class="pl-time-t">${lasers ? ringCurve(lasers) : ""}
    <input type="range" id="pl-t" min="0" max="${span}" step="0.1" value="${now % span}" aria-label="${label}"></div></div>
    <p class="pl-say" id="pl-say">${momentText(view, now)}</p>`;
}

function chip(key: string, on: boolean, name: string): string {
  return `<li><button class="chip" data-motion="${key}" aria-pressed="${on}">${checkbox(on)}<span class="cn">${name}</span></button></li>`;
}

function controls(view: PlaceView, moving: number[]): string {
  const rates = RATES.map(rate =>
    `<button data-rate="${rate}" aria-pressed="${motion.rate === rate}">${rate.toLocaleString(getLang())}×</button>`);
  const isMarked = moving.every(part => view.selected.has(part));
  const chips = [
    isInLasers(view) ? chip("beams", motion.beams, t("place.laser.beams")) : "",
    chip("path", motion.path, t("place.motion.path")),
    moving.length ? chip("mark", isMarked, t("place.motion.mark")) : "",
  ];
  return `<div class="pl-lz-h"><button class="btn sm" data-motion="play">${playLabel(view)}</button>
    <div class="seg" role="group" aria-label="${t("place.motion.rate")}">${rates.join("")}</div>
    <ul class="chips">${chips.join("")}</ul></div>`;
}

const laserNotes = (): string =>
  `<ul class="pl-mv"><li>${t("place.laser.dmg")}</li><li>${t("place.laser.block")}</li></ul>`
  + `<p class="note">${t("place.laser.note")}</p>`;

function movingNotes({ model }: PlaceView, moving: number[]): string {
  if (!moving.length) return "";
  const rows = moving.map(part => {
    const { k } = model.parts[part];
    return `<li><b>${partName(k)}</b> ${t(`place.mv.${k}` as Key)}</li>`;
  });
  return `<ul class="pl-mv">${rows.join("")}</ul>`;
}

/** moving: ruchome części, które widać w tym miejscu. */
export const motionPanel = (view: PlaceView, moving: number[]): string =>
  controls(view, moving) + timeline(view) + (isInLasers(view) ? laserNotes() : "") + movingNotes(view, moving);
