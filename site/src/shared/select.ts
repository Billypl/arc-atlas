// Lista rozwijana z podpisem.
import { esc } from "./dom";
import { icon } from "./icons";

export interface Option {
  /** bez wartości: wartością jest sam tekst */
  value?: string | number;
  label: string;
  selected?: boolean;
}

export function options(list: Option[]): string {
  return list.map(({ value, label, selected }) => {
    const attributes = (value === undefined ? "" : ` value="${esc(value)}"`) + (selected ? " selected" : "");
    return `<option${attributes}>${esc(label)}</option>`;
  }).join("");
}

interface SelectBox {
  id: string;
  label: string;
  /** gotowe <option> */
  options: string;
  /** dodatkowe atrybuty pola */
  attributes?: string;
  disabled?: boolean;
}

export function selectBox({ id, label, options, attributes = "", disabled = false }: SelectBox): string {
  const field = `<select class="field" id="${id}"${attributes}${disabled ? " disabled" : ""}>${options}</select>`;
  return `<label class="ctl" for="${id}">${label} <span class="selw">${field}${icon("chevron", 12, "cv")}</span></label>`;
}
