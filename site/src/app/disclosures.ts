/* ---------- "How does this work?" and "More options": remember open / closed ---------- */
import { setHelpOpen } from "../shared/settings/help";
import { V } from "../shared/view";

function rememberOpen(details: HTMLDetailsElement): void {
  const { help, more } = details.dataset;
  if (help) {
    setHelpOpen(help, details.open);
  } else if (more) {
    if (details.open) V.more.add(more);
    else V.more.delete(more);
  }
}

export function bindDisclosures(): void {
  // toggle nie bąbelkuje: jeden nasłuch w fazie przechwytywania na cały dokument
  document.addEventListener("toggle", e => {
    if (e.target instanceof HTMLDetailsElement) rememberOpen(e.target);
  }, true);
}
