// „Wyróżnij na modelu”: pola wyboru części i etykieta na modelu.
import { marks } from "../../game/place-layout";
import type { PlaceModel } from "../../game/place-types";
import { $opt } from "../../shared/dom";
import { fmt } from "../../shared/format";
import { icon } from "../../shared/icons";
import { partName, swatch } from "./parts";
import { t, type Key } from "./texts";
import { countNow, type PlaceView } from "./view-state";

/** Gdy model pokazuje coś innego, niż sugeruje nazwa miejsca. */
const NOTE: Record<string, Key> = {
  "harvester-payload": "place.model.relay",
  emperor: "place.model.emperor",
  probe: "place.model.probe",
};

export const checkbox = (checked: boolean): string =>
  `<span class="box" aria-hidden="true">${checked ? icon("check", 12) : ""}</span>`;

export function markChip({ model, selected }: PlaceView, part: number): string {
  const { k } = model.parts[part];
  const count = countNow(model, part);
  return `${checkbox(selected.has(part))}${swatch(k)}<span class="cn">${partName(k)}</span>`
    + (count > 1 ? `<span class="cc">${count}×</span>` : "");
}

/** Dłuższy bok miejsca w metrach. */
function sizeText({ model }: PlaceModel): string {
  const [width, , depth] = model.size.map(side => side / 100);
  const size = Math.max(width, depth);
  const rounded = size < 10 ? Math.round(size * 10) / 10 : Math.round(size);
  return t("place.model.size", { n: fmt(rounded) });
}

export function marksSection(view: PlaceView): string {
  const { model, place } = view;
  const chips = marks(model).map(part => {
    const hidden = countNow(model, part) ? "" : " hidden";
    return `<li${hidden}><button class="chip" data-part="${part}" aria-pressed="false">${markChip(view, part)}</button></li>`;
  });
  const list = chips.length
    ? `<h2 id="pl-marks">${t("place.marks")}</h2><ul class="chips" aria-labelledby="pl-marks">${chips.join("")}</ul>`
    : "";
  const note = NOTE[place.id] ? ` ${t(NOTE[place.id] as "place.model.probe")}` : "";
  return `<div class="pl-marks">${list}<p class="note">${sizeText(model)}${note}</p></div>`;
}

function tipText({ model, place, room }: PlaceView, part: number): string {
  const { k } = model.parts[part];
  const hp = place.targets?.find(target => target.k === k)?.hp;
  const count = countNow(model, part);
  return `${swatch(k)}<span>${partName(k)}</span>`
    + (hp ? `<span><b>${fmt(hp)}</b> HP</span>` : "")
    // liczba jest dla całego modelu
    + (count > 1 && room === null ? `<span class="m">${count}×</span>` : "");
}

/** Etykieta na modelu: wskazana część, a bez wskazania jedyna wybrana. */
export function paintTip(view: PlaceView, pointed: number | null): void {
  const tip = $opt("#arc-tip");
  const part = pointed ?? (view.lit.size === 1 ? [...view.lit][0] : null);
  if (!tip) return;
  tip.hidden = !part;
  if (part) tip.innerHTML = tipText(view, part);
}
