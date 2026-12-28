// Przełącznik „przepisy w rajdzie” (graf i lista lootu), widoczny tylko, gdy któryś przedmiot ma drugi przepis.
import { altRaidRecipe } from "../game/recipe";
import { $opt, esc } from "./dom";
import { t } from "./i18n";
import { renderPanel } from "./page";
import { opt, saveOpt } from "./settings/options";
import { idx } from "./view";

export function raidToggle(names: string[]): string {
  const recipe = altRaidRecipe(idx, names);
  if (!recipe) return "";
  const skill = recipe.skill || t("raid.skill");
  return `<label class="ctl" for="raid" title="${esc(t("raid.title", { skill }))}">`
    + `<input type="checkbox" id="raid" ${opt.raid ? "checked" : ""}> ${t("raid.label", { skill: esc(skill) })}</label>`;
}

export function bindRaid(): void {
  const box = $opt<HTMLInputElement>("#raid");
  if (!box) return;
  box.onchange = () => {
    opt.raid = box.checked;
    saveOpt();
    renderPanel();
  };
}
