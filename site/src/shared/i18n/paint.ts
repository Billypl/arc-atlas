// Texts of the page's own HTML: data-i18n (content), data-i18n-placeholder / -title / -aria-label (attributes).
import { all } from "../dom";

const ATTRIBUTES = [
  ["placeholder", "i18nPlaceholder"],
  ["title", "i18nTitle"],
  ["aria-label", "i18nAriaLabel"],
] as const;

/** A key that `textOf` doesn't know (another feature's) is left alone. */
export function paintTexts(textOf: (key: string) => string | undefined): void {
  for (const element of all("[data-i18n]")) {
    const text = textOf(element.dataset.i18n!);
    if (text !== undefined) element.textContent = text;
  }
  for (const [attribute, key] of ATTRIBUTES) {
    for (const element of all(`[data-i18n-${attribute}]`)) {
      const text = textOf(element.dataset[key]!);
      if (text !== undefined) element.setAttribute(attribute, text);
    }
  }
}
