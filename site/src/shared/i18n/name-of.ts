// Names from the game's data come in both languages, but not every one of them has a Polish version.
import { getLang } from "./index";

/** In the page's language; a name the data has in one language only stays in that one. */
export function nameOf(name: { en: string; pl?: string | null } | null | undefined): string {
  if (!name) return "?";
  const { en, pl } = name;
  return (getLang() === "pl" ? pl || en : en || pl) || "?";
}
