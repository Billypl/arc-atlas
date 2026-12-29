/* ---------- start strony: podpięcie nagłówka i zdarzeń, wczytanie data.json ---------- */
import { loadLoot } from "../shared/loot-map";
import { t } from "../shared/i18n";
import { connectPage } from "../shared/page";
import { bindGo } from "../shared/side-nav";
import { $, esc } from "../shared/dom";
import { bindScroll } from "../shared/scroll-memory";
import { bindTreeToggle } from "../features/items/uses/tree";
import { V, idx, setLoot } from "../shared/view";
import { repaintArc } from "../shared/viewer/stage";
import { renderChrome, renderDrawers } from "./chrome";
import { bindDisclosures } from "./disclosures";
import { bindHeader, loadIndex } from "./header";
import { refreshList, render, renderItemHead, renderPanel } from "./render";
import { openAddress } from "./router";
import { bindTabs } from "./tabs";

/** Grafy i model 3D mają kolory motywu narysowane na stałe. */
function repaintTheme(): void {
  const showsGraph = V.view === "map" || (V.view === "item" && V.tab === "graph");
  if (idx && showsGraph) renderPanel();
  repaintArc();
}

/** Przerysowuje stronę bez zmiany przewijania. */
function repaintDisplay(): void {
  if (!idx) return;
  const top = window.scrollY;
  render();
  window.scrollTo({ top });
}

function repaintLanguage(): void {
  if (idx) render();
}

function bindViews(): void {
  bindTreeToggle();
  bindTabs();
  bindDisclosures();
  bindGo();
  bindScroll();
}

/** Mapa łupu dochodzi po reszcie danych: dokłada wiersz w nagłówku przedmiotu. */
async function addLoot(): Promise<void> {
  const maps = await loadLoot();
  if (!maps) return;
  setLoot(maps);
  renderItemHead();
}

function showData(): void {
  renderChrome();
  openAddress();
  void addLoot();
}

function showLoadError(err: Error): void {
  document.body.dataset.view = "error";
  $("#stamp").textContent = t("stamp.noData");
  $("#tabs").hidden = true;
  const panel = $("#panel");
  panel.removeAttribute("aria-busy");
  panel.innerHTML = `<div class="state err" role="alert"><h1 class="state-h">${t("load.error")}</h1><p>${t("load.error.sub")}</p>
      <p><button class="btn pri" id="reload">${t("load.retry")}</button></p>
      <p class="dev">${t("load.error.dev", { err: esc(err.message) })}</p></div>`;
  $("#reload").onclick = () => location.reload();
}

export function start(): void {
  connectPage({ render, renderPanel, renderDrawers, reopen: () => openAddress(true), listChanged: refreshList });
  bindHeader({ language: repaintLanguage, theme: repaintTheme, display: repaintDisplay });
  bindViews();
  window.addEventListener("hashchange", () => {
    if (idx) openAddress();
  });
  loadIndex().then(showData).catch(showLoadError);
}
