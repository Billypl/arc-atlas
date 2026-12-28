/* ---------- start strony: podpięcie nagłówka i zdarzeń, wczytanie data.json ---------- */
import { buildIndex } from "../game/data-index";
import { loadLoot } from "../shared/loot-map";
import type { Data } from "../game/types";
import { t } from "../shared/i18n";
import { connectPage } from "../shared/page";
import { bindBase } from "../features/drawers/base";
import { bindFilters } from "../features/drawers/filters";
import { bindHeaderSearch } from "../features/home/search/field";
import { bindGo } from "../shared/side-nav";
import { $, esc } from "../shared/dom";
import { icon } from "../shared/icons";
import { bindScroll } from "../shared/scroll-memory";
import { bindTreeToggle } from "../features/items/uses/tree";
import { idx, setIndex, setLoot } from "../shared/view";
import { applyStatic, renderChrome, renderDrawers } from "./chrome";
import { bindDisclosures } from "./disclosures";
import { bindMenu } from "./menu";
import { refreshList, render, renderItemHead, renderPanel } from "./render";
import { openAddress } from "./router";
import { bindSwitches } from "./switches";
import { bindTabs } from "./tabs";

function bindSkipLink(): void {
  // „Przejdź do treści” nie może zmieniać hasha: to jest adres widoku
  $(".skip").onclick = e => {
    e.preventDefault();
    $("#main").focus();
  };
}

function bindHeader(): void {
  bindFilters();
  bindBase();
  bindTreeToggle();
  bindHeaderSearch();
  bindTabs();
  bindMenu();
  bindDisclosures();
  bindGo();
  bindScroll();
  bindSkipLink();
  $("#fbtn").insertAdjacentHTML("afterbegin", icon("sliders", 14));
  $("#bbtn").insertAdjacentHTML("afterbegin", icon("base", 14));
  bindSwitches();
}

/** Mapa łupu dochodzi po reszcie danych: dokłada wiersz w nagłówku przedmiotu. */
async function addLoot(): Promise<void> {
  const maps = await loadLoot();
  if (!maps) return;
  setLoot(maps);
  renderItemHead();
}

async function fetchData(): Promise<Data> {
  const response = await fetch("data.json");
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json() as Promise<Data>;
}

function showData(data: Data): void {
  setIndex(buildIndex(data));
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
  applyStatic();
  $("#stamp").textContent = t("stamp.loading");
  bindHeader();
  window.addEventListener("hashchange", () => {
    if (idx) openAddress();
  });
  fetchData().then(showData).catch(showLoadError);
}
