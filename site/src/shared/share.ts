/* ---------- link do Listy i kopiowanie linków ---------- */
import { calcEncode } from "../game/list-link";
import { t } from "../i18n";
import { CALC } from "../state/calc";
import { $, $opt, esc } from "./common";

const COPIED_MS = 2000;

const listUrl = (): string => location.href.split("#")[0] + "#calc=" + calcEncode(CALC);

/** Pole z linkiem do ręcznego skopiowania, dokładane za przyciskiem. */
function insertLinkField(btn: HTMLElement, url: string): HTMLInputElement {
  const aria = esc(t("calc.link.aria"));
  btn.insertAdjacentHTML("afterend", `<input class="clink" id="clink" readonly value="${esc(url)}" aria-label="${aria}">`);
  return $<HTMLInputElement>("#clink");
}

function showLinkField(btn: HTMLElement, label: Element, url: string): void {
  let field = $opt<HTMLInputElement>("#clink");
  if (field) {
    field.value = url;
  } else {
    field = insertLinkField(btn, url);
    label.textContent = t("calc.link.below");
  }
  field.focus();
  field.select();
}

/** Kopiuje link (domyślnie do Listy); bez schowka pokazuje pole z linkiem do skopiowania obok przycisku. */
export function shareLink(btn: HTMLElement, url = listUrl()): void {
  const label = btn.querySelector("span") || btn;
  const original = label.textContent;
  const showCopied = (): void => {
    label.textContent = t("calc.link.copied");
    setTimeout(() => { label.textContent = original; }, COPIED_MS);
  };
  const showField = (): void => showLinkField(btn, label, url);

  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url).then(showCopied, showField);
  else showField();
}
