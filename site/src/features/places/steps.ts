// Kroki przy przyciskach (fregata): lista na stronie i pasek pod modelem.
import type { PlaceModel, Step } from "../../game/place-types";
import { rich } from "./rich-text";
import { t, type Key } from "./texts";
import type { PlaceView } from "./view-state";

/** Części, które w danym kroku zostają pełne; reszta jest przezroczysta. */
export const STEP_PARTS: Record<string, string[]> = {
  lift: ["button"],
  three: ["button", "shield"],
  pair: ["shield"],
  bridge: ["button"],
  ladder: ["button"],
  deck: ["shield"],
  doors: ["yellow"],
  inner: ["shield", "latch"],
  latch: ["latch"],
  drum: ["latch"],
};

export function partsOfStep({ parts, steps }: PlaceModel, step: number): Set<number> {
  const kinds = STEP_PARTS[steps![step].k];
  return new Set(parts.flatMap(({ k }, part) => kinds.includes(k) ? [part] : []));
}

const stepName = ({ k }: Step): string => t(`place.step.${k}` as Key);

const people = ({ who }: Step): string =>
  `<span class="pl-who" data-n="${who}">${t(who === 1 ? "place.step.one" : "place.step.many", { n: who })}</span>`;

const stepText = ({ k }: Step): string =>
  `<p>${rich(t(`place.step.${k}.do` as Key))}</p>`
  + `<p class="pl-opens"><b>${t("place.step.opens")}</b> ${rich(t(`place.step.${k}.opens` as Key))}</p>`;

/** Pasek pod modelem z oglądanym krokiem. */
export function stepBox({ model, step }: PlaceView): string {
  if (step === null) return "";
  const steps = model.steps!;
  const goTo = (target: number, label: string): string =>
    `<button class="btn sm" data-step="${target}"${steps[target] ? "" : " disabled"}>${label}</button>`;
  const buttons = goTo(step - 1, t("place.step.prev")) + goTo(step + 1, t("place.step.next"))
    + `<button class="btn sm ghost" data-step="">${t("place.step.close")}</button>`;
  return `<div class="pl-lz-h"><b>${step + 1}/${steps.length} ${stepName(steps[step])}</b>${people(steps[step])}`
    + `<span class="pl-step-b">${buttons}</span></div>${stepText(steps[step])}`;
}

export function stepList(steps: Step[]): string {
  const rows = steps.map((step, index) => {
    const button = `<button class="pl-stepb" data-step="${index}" aria-pressed="false"><b>${stepName(step)}</b>${people(step)}</button>`;
    return `<li>${button}${stepText(step)}</li>`;
  });
  return `<section class="arc-atk" aria-labelledby="pl-steps"><h2 id="pl-steps">${t("place.steps")}</h2>`
    + `<p class="note">${t("place.steps.note")}</p>`
    + `<ol class="pl-steps pl-steplist" id="pl-steplist">${rows.join("")}</ol></section>`;
}
