// Obrońcy miejsca: stali i fale.
import { mix, type Group } from "../../game/place-machines";
import type { Place } from "../../game/place-types";
import { machineLink } from "./rich-text";
import { range } from "./parts";
import { t, type Key } from "./texts";

type Wave = NonNullable<Place["waves"]>[number];

/** Więcej składów niż tyle pokazujemy jako jedną listę z zakresem sztuk. */
const MAX_GROUPS = 3;

const groupText = (group: Group): string =>
  group.map(([id, min, max]) => `<span class="pl-m"><b>${range(min, max)}×</b> ${machineLink(id)}</span>`).join(" ");

function waveNote({ groups }: Wave): string {
  if (groups.length > MAX_GROUPS) return t("place.wave.mix");
  return groups.length > 1 ? t("place.wave.one") : "";
}

function wave(described: Wave): string {
  const { k, groups } = described;
  const shown = groups.length > MAX_GROUPS ? [mix(groups)] : groups;
  const note = waveNote(described);
  const heading = t(`place.wave.${k}` as Key) + (note ? ` <span class="m">${note}</span>` : "");
  const rows = shown.map(group => `<li>${groupText(group)}</li>`).join("");
  return `<div class="pl-wave"><h3>${heading}</h3><ul>${rows}</ul></div>`;
}

export function defenders({ guards, waves = [] }: Place): string {
  if (!guards && !waves.length) return "";
  const always = guards ? `<p>${t("place.guards")} ${guards.map(id => machineLink(id)).join(", ")}</p>` : "";
  return `<section class="arc-atk" aria-labelledby="pl-def"><h2 id="pl-def">${t("place.defenders")}</h2>
    ${always}${waves.map(wave).join("")}</section>`;
}
