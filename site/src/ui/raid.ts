// Przełącznik „przepisy w rajdzie” (graf i kalkulator), widoczny tylko, gdy któryś przedmiot ma drugi przepis.
import { altRaidRecipe } from "../game/recipe";
import { t } from "../shared/i18n";
import { opt, saveOpt } from "../shared/settings/options";
import { renderPanel } from "../shared/page";
import { $opt, esc } from "../shared/common";
import { idx } from "../shared/view";

export const raidToggle = (names: string[]): string => {
  const r = altRaidRecipe(idx, names);
  if (!r) return "";
  const sk = r.skill || t("raid.skill");
  return `<label class="ctl" for="raid" title="${esc(t("raid.title", { skill: sk }))}"><input type="checkbox" id="raid" ${opt.raid ? "checked" : ""}> ${t("raid.label", { skill: esc(sk) })}</label>`;
};
export const bindRaid = (): void => { const c = $opt<HTMLInputElement>("#raid"); if (c) c.onchange = () => { opt.raid = c.checked; saveOpt(); renderPanel(); }; };
