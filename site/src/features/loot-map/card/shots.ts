// 3D renders of the spot (scripts/scene.py + scripts/shoot.mjs), shown when they exist.
import { el } from "../../../shared/el";
import { lootMap } from "../state";
import { t } from "../texts";
import { openViewer, type Picture } from "../viewer";

/** The name of the spot's files. */
export const fileName = (spot: string): string => spot.replace(/[^A-Za-z0-9_.-]/g, "_");

function picturesOf(spot: string): Picture[] {
  const file = (view: string): string => `shots/${lootMap.id}/${fileName(spot)}.${view}.jpg`;
  const pictures = [{ label: t("shot.eye"), src: file("eye") }, { label: t("shot.top"), src: file("top") }];
  const isCutOpen = lootMap.cutOpen.has(fileName(spot));
  return isCutOpen ? [...pictures, { label: t("shot.section"), src: file("section") }] : pictures;
}

const caption = (isCutOpen: boolean): HTMLElement => el("figcaption", {},
  t("shot.note"),
  el("details", {},
    el("summary", {}, t("shot.how")),
    el("p", {}, t("shot.how.text"), isCutOpen && ` ${t("shot.how.section")}`)));

/** `spot`: a spawner's id, or `<group>#<point>`. The figure removes itself when there is no picture. */
export function shots(spot: string, title: string): HTMLElement {
  const pictures = picturesOf(spot);
  let shown = 0;
  // not lazy: the figure stays hidden until the image loads
  const image = el("img", { alt: t("shot.alt") });
  const tabs = el("div", { class: "seg", role: "group", "aria-label": t("shot.views") });

  const show = (index: number): void => {
    shown = index;
    image.src = pictures[index].src;
    [...tabs.children].forEach((tab, i) => tab.setAttribute("aria-pressed", String(i === index)));
  };
  const openFull = (): void => {
    open.focus({ preventScroll: true });
    openViewer(pictures, shown, title, index => {
      if (index !== shown) show(index);
    });
  };
  const open = el("button", { class: "shot-open", onclick: openFull }, image, el("span", {}, t("shot.open")));
  const figure = el("figure", { class: "shot", hidden: true },
    el("div", { class: "shot-frame" }, open, tabs), caption(pictures.length > 2));

  tabs.append(...pictures.map(({ label }, i) => el("button", { type: "button", onclick: () => show(i) }, label)));
  image.addEventListener("load", () => {
    figure.hidden = false;
  });
  image.addEventListener("error", () => {
    if (shown === 0) figure.remove();
  });
  show(0);
  return figure;
}
