// Łup z maszyny albo miejsca.
import { t } from "../i18n";
import { link } from "../links";

export function lootList(items: string[]): string {
  if (!items.length) return "";
  const rows = items.map(name => `<li>${link(name)}</li>`).join("");
  return `<section class="arc-atk" aria-labelledby="arc-loot-h"><h2 id="arc-loot-h">${t("arc.loot")}</h2>`
    + `<ul class="arc-loot">${rows}</ul><p class="note">${t("arc.loot.note")}</p></section>`;
}
