// Builds DOM elements, for the pages that don't write HTML as text (the loot map and the encyclopedia).

type Value = string | number | boolean | null | undefined;
type Handlers = { [Type in keyof HTMLElementEventMap as `on${Type}`]?: (event: HTMLElementEventMap[Type]) => void };

/** true: an empty attribute; false, null and undefined: none. */
export interface Attributes extends Handlers {
  class?: string;
  id?: string;
  role?: string;
  type?: string;
  title?: string | null;
  style?: string;
  tabindex?: number;
  hidden?: boolean;
  open?: boolean;
  checked?: boolean;
  selected?: boolean;
  value?: string;
  href?: string;
  src?: string;
  alt?: string;
  width?: number;
  height?: number;
  loading?: "lazy";
  decoding?: "async";
  [aria: `aria-${string}`]: Value;
  [data: `data-${string}`]: Value;
}

/** null, undefined and false are left out, so a child can depend on a condition: `isOpen && el(…)`. */
export type Child = Node | string | number | false | null | undefined;
export type Children = Child | Children[];

const flat = (children: Children[]): Child[] => children.flatMap(child => Array.isArray(child) ? flat(child) : [child]);

/** What stays of the children: elements and texts. */
export function nodes(...children: Children[]): (Node | string)[] {
  const kept = flat(children).filter(child => child !== null && child !== undefined && child !== false);
  return kept.map(child => child instanceof Node ? child : String(child));
}

export function el<Tag extends keyof HTMLElementTagNameMap>(
  tag: Tag, attributes: Attributes = {}, ...children: Children[]
): HTMLElementTagNameMap[Tag] {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value === undefined || value === null || value === false) continue;
    if (name === "class") element.className = value;
    else if (typeof value === "function") element.addEventListener(name.slice(2), value);
    else element.setAttribute(name, value === true ? "" : value);
  }
  element.append(...nodes(...children));
  return element;
}
