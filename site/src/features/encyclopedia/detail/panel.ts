// The panel with details that slides in from the right, and the parts its contents share.
import { $ } from "../../../shared/dom";
import { el, nodes, type Children } from "../../../shared/el";
import { selectItem } from "../selection";

/** As long as the slide in items.css. */
const SLIDE = 200;

/** Hides the panel after it has slid out. */
let hiding: ReturnType<typeof setTimeout>;

export function openPanel(...content: Children[]): void {
  const panel = $("#detail");
  clearTimeout(hiding);
  $("#detail-body").replaceChildren(...nodes(content));
  panel.hidden = false;
  requestAnimationFrame(() => panel.classList.add("open"));
}

export function closePanel(): void {
  const panel = $("#detail");
  panel.classList.remove("open");
  clearTimeout(hiding);
  hiding = setTimeout(() => {
    panel.hidden = true;
  }, SLIDE);
  selectItem(null);
}

export function heading(name: string, note: string | undefined): Children[] {
  return [el("h2", { class: "detail-name" }, name), note && el("div", { class: "detail-name-pl" }, note)];
}

/** Rows of a list of facts; one without a value is left out. */
export const facts = (rows: [label: string, value: Children][]): HTMLElement =>
  el("dl", { class: "detail-props" }, rows.filter(([, value]) => value).map(([label, value]) =>
    [el("dt", {}, label), el("dd", {}, value)]));

export const section = (title: string, ...content: Children[]): HTMLElement =>
  el("div", { class: "detail-section" }, el("h3", {}, title), content);
