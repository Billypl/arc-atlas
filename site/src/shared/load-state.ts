// Panel w czasie wczytywania danych widoku i po błędzie.
import { $, esc } from "./dom";
import { t } from "./i18n";

export const loading = (): string =>
  `<div class="state"><p class="state-h">${t("load.loading")}</p><span class="state-bar" aria-hidden="true"></span></div>`;

export function loadFailed(err: Error): void {
  $("#panel").innerHTML = `<p class="empty" role="alert">${t("load.error")} (${esc(err.message)})</p>`;
}
