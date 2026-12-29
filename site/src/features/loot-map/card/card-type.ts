import type { Children } from "../../../shared/el";

/** The heading stays in sight while the content scrolls under it. */
export interface Card {
  heading: HTMLElement;
  content: Children[];
}
