/* ---------- strony mapy łupu (loot/): nagłówek atlasu nad własną treścią ---------- */
import { all, $ } from "../shared/dom";
import { t } from "../shared/i18n";
import { connectPage } from "../shared/page";
import { renderChrome, renderDrawers } from "./chrome";
import { bindHeader, loadIndex, paintListCount } from "./header";

const nothing = (): void => {};

function markSection(): void {
  const { section, page } = document.body.dataset;
  for (const link of all(`#top [data-sec="${section}"]`)) link.setAttribute("aria-current", page === "map" ? "page" : "true");
  $(`.lootnav [data-page="${page}"]`).setAttribute("aria-current", "page");
}

/** `repaint` pisze treść strony jeszcze raz, w nowym języku. Bez danych atlasu strona działa, tylko bez wyszukiwarki w nagłówku. */
export function startLootPage(repaint: () => void): void {
  connectPage({
    render: nothing,
    renderPanel: nothing,
    renderDrawers,
    reopen: nothing,
    listChanged: paintListCount,
  });
  markSection();
  paintListCount();
  bindHeader({ language: repaint, theme: nothing, display: nothing });
  loadIndex().then(renderChrome).catch(() => {
    $("#stamp").textContent = t("stamp.noData");
  });
}
