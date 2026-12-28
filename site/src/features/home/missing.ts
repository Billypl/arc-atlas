// Strona „nie ma takiej strony”: nieznany adres.
import { esc } from "../../shared/dom";
import { V } from "../../shared/view";
import { searchBox } from "./search/field";
import { sectionLinks } from "./sections";
import { t } from "./texts";
import "./home.css";

export function renderMissing(): string {
  const text = t("miss.text", { hash: `<code>#${esc(V.miss)}</code>` });
  return `<div class="home"><div class="hsearch-w"><h1 class="miss">${t("miss.title")}</h1><p>${text}</p>${searchBox()}</div>`
    + `${sectionLinks()}</div>`;
}
