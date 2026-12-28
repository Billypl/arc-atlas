// Panel ruchu: jest tam, gdzie coś się rusza, a promienie tylko w sali laserów.
import { routeKey } from "../../game/place-layout";
import { $opt } from "../../shared/dom";
import { viewer } from "../../shared/viewer/stage";
import { seek } from "../../shared/viewer/timeline";
import { CURVE_WIDTH } from "./laser-ring";
import { momentText, motionPanel, playLabel, spanOf } from "./motion-html";
import { isRunning, motion, setRunning } from "./motion-state";
import { isMoving } from "./parts";
import { countNow, isInLasers, picked, type PlaceView } from "./view-state";

/** Ruchome części, które widać w oglądanym pokoju i układzie. */
export function movingHere({ model, room }: PlaceView): number[] {
  const here = room === null ? null : viewer?.here;
  return model.parts.flatMap(({ k }, part) => {
    const isShown = isMoving(k) && countNow(model, part) > 0 && (!here || here.has(part));
    return isShown ? [part] : [];
  });
}

function showMotion(view: PlaceView, move: boolean): void {
  const { beams, path, rate } = motion;
  viewer?.showMotion({ lasers: isInLasers(view), beams, path, move, rate });
}

/** Suwak, kreska i opis po zmianie czasu. */
function paintTime(view: PlaceView, time: number): void {
  const span = spanOf(view);
  const text = momentText(view, time);
  const slider = $opt<HTMLInputElement>("#pl-t");
  const line = $opt("#pl-now");
  const label = $opt("#pl-say");
  if (slider) {
    slider.value = String(time % span);
    slider.setAttribute("aria-valuetext", text);
  }
  line?.setAttribute("transform", `translate(${time % span / span * CURVE_WIDTH} 0)`);
  if (label && label.textContent !== text) label.textContent = text;
}

/** Osłony z oglądanej trasy zatrzymują promienie. */
function setCover({ model }: PlaceView): void {
  if (!viewer || !model.lasers?.cover || !model.routes) return;
  viewer.cover = model.lasers.cover[model.routes[routeKey(model, picked)].cover - 1];
}

/** Rysuje panel od nowa; fokus zostaje na tym samym przycisku. */
export function paintMotion(view: PlaceView): void {
  const box = $opt("#pl-motion");
  if (!box) return;
  const focused = document.activeElement?.closest<HTMLElement>("#pl-motion button")?.dataset;
  const moving = movingHere(view);
  const hasMotion = moving.length > 0 || isInLasers(view);
  box.hidden = !hasMotion;
  if (hasMotion) box.innerHTML = motionPanel(view, moving);
  if (focused) {
    const again = focused.rate ? `[data-rate="${focused.rate}"]` : `[data-motion="${focused.motion}"]`;
    box.querySelector<HTMLElement>(again)?.focus({ preventScroll: true });
  }
  setCover(view);
  if (viewer) viewer.onTime = hasMotion ? time => paintTime(view, time) : null;
  if (hasMotion) showMotion(view, isRunning(view));
  else viewer?.showMotion(null);
}

/** Przewijanie zatrzymuje ruch, inaczej suwak uciekałby spod palca. Panel zostaje, bo palec trzyma suwak. */
function pauseForScrubbing(view: PlaceView, box: HTMLElement): void {
  if (!isRunning(view)) return;
  setRunning(view, false);
  const play = box.querySelector("[data-motion=play]");
  if (play) play.innerHTML = playLabel(view);
  showMotion(view, false);
}

/** onMark: gracz wyróżnia ruchome części albo przestaje. */
export function bindMotion(view: PlaceView, onMark: () => void): void {
  const box = $opt("#pl-motion");
  if (!box) return;
  box.onclick = event => {
    const button = (event.target as HTMLElement).closest<HTMLElement>("button");
    if (!button) return;
    const { rate, motion: key } = button.dataset;
    if (key === "mark") {
      onMark();
      return;
    }
    if (rate) motion.rate = Number(rate);
    else if (key === "beams" || key === "path") motion[key] = !motion[key];
    else setRunning(view, !isRunning(view));
    paintMotion(view);
  };
  box.oninput = event => {
    const at = Number((event.target as HTMLInputElement).value); // przed pauzą, bo ona ustawia suwak na bieżący czas
    pauseForScrubbing(view, box);
    viewer?.timeAt(seek(viewer.time, at, spanOf(view)));
  };
}
