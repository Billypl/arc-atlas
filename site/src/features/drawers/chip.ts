import { esc } from "../../shared/dom";
import { icon } from "../../shared/icons";

export interface Chip {
  /** atrybut data-…, po którym klik poznaje chip */
  attribute: "bp" | "type";
  key: string;
  label: string;
  isOn: boolean;
  title?: string;
  count?: number;
}

/** Przycisk z ptaszkiem na liście w szufladzie. */
export function chip({ attribute, key, label, isOn, title, count }: Chip): string {
  const hint = title ? ` title="${esc(title)}"` : "";
  const mark = `<span class="box" aria-hidden="true">${isOn ? icon("check", 12) : ""}</span>`;
  const tail = count == null ? "" : `<span class="cc">${count}</span>`;
  return `<li><button class="chip" data-${attribute}="${esc(key)}" aria-pressed="${isOn}"${hint}>${mark}`
    + `<span class="cn">${esc(label)}</span>${tail}</button></li>`;
}
