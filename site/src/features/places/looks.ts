// Jak patrzysz na model: sposoby patrzenia, podpowiedź pod modelem i ustawienia kamery.
import { icon } from "../../shared/icons";
import { CAM, cam, saveCam, type Cam } from "../../shared/settings/camera";
import { viewer } from "../../shared/viewer/stage";
import { t } from "./texts";
import type { PlaceView } from "./view-state";

export type Look = "out" | "xray" | "top" | "plan" | "inside";

export function currentLook({ room, xray, inside, plan }: PlaceView): Look {
  if (room === null) return xray ? "xray" : "out";
  if (inside) return "inside";
  return plan ? "plan" : "top";
}

/** Zawsze te same: „przekrój” i „od środka” z całego modelu wchodzą do pierwszego pokoju. */
export function lookButtons(view: PlaceView): string {
  const looks: Look[] = view.model.rooms ? ["out", "xray", "top", "plan", "inside"] : ["out", "xray"];
  const current = currentLook(view);
  return looks.map(look =>
    `<button data-look="${look}" aria-pressed="${look === current}">${t(`place.look.${look}`)}</button>`).join("");
}

/** Wielkie miejsca mają położenia małych części i można do nich podejść. */
export const isBig = ({ model }: PlaceView): boolean => model.parts.some(({ at }) => at);

export function hint(view: PlaceView): string {
  if (view.inside) return t("place.hint.inside");
  if (view.room !== null) return t("place.hint.room");
  return t(isBig(view) ? "place.hint.all" : "place.hint.small");
}

/* ---------- czułość kamery ---------- */

const percent = (key: keyof Cam): string => `${Math.round(cam[key] * 100)}%`;

function speedRow(key: keyof Cam): string {
  const range = `<input type="range" data-cam="${key}" min="20" max="300" step="10" value="${Math.round(cam[key] * 100)}">`;
  return `<label class="pl-cam-${key}"><span>${t(`place.cam.${key}`)}</span>${range}<output>${percent(key)}</output></label>`;
}

export function cameraSettings({ model }: PlaceView): string {
  const keys: (keyof Cam)[] = model.rooms ? ["turn", "zoom", "walk"] : ["turn", "zoom"];
  return `<details class="pl-cam"><summary>${t("place.cam")}${icon("chevron", 12)}</summary>`
    + `<div>${keys.map(speedRow).join("")}<button class="btn sm ghost" id="pl-cam0">${t("place.cam.reset")}</button></div></details>`;
}

export function bindCameraSettings(root: HTMLElement): void {
  const sliders = root.querySelectorAll<HTMLInputElement>("[data-cam]");
  const set = (slider: HTMLInputElement, speed: number): void => {
    const key = slider.dataset.cam as keyof Cam;
    cam[key] = speed;
    saveCam();
    viewer?.speed();
    slider.nextElementSibling!.textContent = percent(key);
  };
  for (const slider of sliders) slider.oninput = () => set(slider, Number(slider.value) / 100);
  root.querySelector<HTMLElement>("#pl-cam0")!.onclick = () => {
    for (const slider of sliders) {
      const speed = CAM[slider.dataset.cam as keyof Cam];
      slider.value = String(speed * 100);
      set(slider, speed);
    }
  };
}
