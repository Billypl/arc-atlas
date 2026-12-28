// Znaczniki przy przedmiocie i przepisie: do czego jest potrzebny, gdzie się go robi, czy masz blueprint.
import { stOk } from "../game/base";
import type { Recipe, Upgrade } from "../game/types";
import { esc } from "./dom";
import { t } from "./i18n";
import { icon } from "./icons";
import { BASE, BASE_BP } from "./settings/base";
import { idx } from "./view";

/** Ulepszenia stołów wymagające przedmiotu, bez tych, które już masz (gdy Moja baza jest włączona). */
export function pendingUps(name: string): Upgrade[] {
  const upgrades = idx.ups.get(name) || [];
  if (!BASE.on) return upgrades;
  return upgrades.filter(({ station, level }) => (BASE.st[station] || 0) < level);
}

const badge = (title: string, label: string): string => `<span class="bd" title="${esc(title)}">${label}</span>`;

/** Do czego przedmiot jest potrzebny: ulepszenia, projekty, questy, amplifikacje, badania. */
export function needBadges(name: string): string {
  const upgrades = pendingUps(name).length;
  const projects = new Set(idx.projs.get(name)?.map(({ project }) => project)).size;
  const quests = idx.quests.get(name)?.length;
  const amps = idx.ampUse.get(name)?.length;
  const research = name === "Research Points" ? 0 : idx.resUse.get(name)?.length;
  const badges: string[] = [];
  if (upgrades) badges.push(badge(t("badge.upgrades.title"), t("badge.upgrades", { n: upgrades })));
  if (projects) badges.push(badge(t("badge.projects.title"), t("badge.projects", { n: projects })));
  if (quests) badges.push(badge(t("badge.quests.title"), t("badge.quests", { n: quests })));
  if (amps) badges.push(badge(t("badge.amps.title"), t("badge.amps", { n: amps })));
  if (research) badges.push(badge(t("badge.research.title"), t("badge.research", { n: research })));
  return badges.length ? `<span class="badges">${badges.join("")}</span>` : "";
}

/** Stoły przepisu, z oznaczeniem, gdy w Mojej bazie nie ma żadnego z nich. */
export function stations(recipe: Recipe): string {
  if (!recipe.stations.length) return "";
  const names = recipe.stations.map(esc).join(" / ");
  const isMissing = BASE.on && !recipe.stations.some(station => stOk(BASE, station));
  if (!isMissing) return `<span class="st">${names}</span>`;
  return `<span class="st miss" title="${esc(t("st.missing.title"))}">${names}</span>`;
}

/** Blueprint przepisu; z włączoną bazą mówi, czy go masz. */
export function bp({ blueprint }: Recipe): string {
  if (!blueprint) return "";
  if (!BASE.on) return `<span class="bp" title="${esc(blueprint)}">${t("bp.label")}</span>`;
  if (BASE_BP.has(blueprint)) {
    return `<span class="bp have" title="${esc(t("bp.have.title", { bp: blueprint }))}">${icon("check", 12)} ${t("bp.have")}</span>`;
  }
  return `<span class="bp miss" title="${esc(t("bp.miss.title", { bp: blueprint }))}">${t("bp.miss")}</span>`;
}
