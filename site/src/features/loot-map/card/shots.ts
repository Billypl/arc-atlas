// 3D renders of the spot (scripts/scene.py + scripts/shoot.mjs), shown when they exist.
import { el } from "../../../shared/el";
import { lootMap } from "../state";
import { openViewer, type Picture } from "../viewer";

/** The name of the spot's files. */
export const fileName = (spot: string): string => spot.replace(/[^A-Za-z0-9_.-]/g, "_");

const NOTE = "Rebuilt from game files and path-traced — geometry and lamps are exact, materials simplified. The beam marks the spot;"
  + " anything in front of it is see-through.";
const CUT_NOTE = " Cut open: the building from the side, with the sun turned to shine into the rooms.";

function picturesOf(spot: string): Picture[] {
  const file = (view: string): string => `shots/${lootMap.id}/${fileName(spot)}.${view}.jpg`;
  const pictures = [{ label: "Eye level", src: file("eye") }, { label: "From above", src: file("top") }];
  const isCutOpen = lootMap.cutOpen.has(fileName(spot));
  return isCutOpen ? [...pictures, { label: "Cut open", src: file("section") }] : pictures;
}

/** `spot`: a spawner's id, or `<group>#<point>`. The figure removes itself when there is no picture. */
export function shots(spot: string, title: string): HTMLElement {
  const pictures = picturesOf(spot);
  let shown = 0;
  // not lazy: the figure stays hidden until the image loads
  const image = el("img", { alt: "Render of the spot, open full screen", role: "button", tabindex: 0 });
  const tabs = el("div", { class: "seg mini" });
  const text = NOTE + (pictures.length > 2 ? CUT_NOTE : "");
  const figure = el("figure", { class: "shot", hidden: true }, image, tabs, el("figcaption", {}, text));

  const show = (index: number): void => {
    shown = index;
    image.src = pictures[index].src;
    [...tabs.children].forEach((tab, i) => tab.classList.toggle("on", i === index));
  };
  const openFull = (): void => openViewer(pictures, shown, title, index => {
    if (index !== shown) show(index);
  });

  tabs.append(...pictures.map(({ label }, i) => el("button", { onclick: () => show(i) }, label)));
  image.addEventListener("load", () => {
    figure.hidden = false;
  });
  image.addEventListener("error", () => {
    if (shown === 0) figure.remove();
  });
  image.addEventListener("click", () => {
    image.focus({ preventScroll: true });
    openFull();
  });
  image.addEventListener("keydown", event => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    openFull();
  });
  show(0);
  return figure;
}
