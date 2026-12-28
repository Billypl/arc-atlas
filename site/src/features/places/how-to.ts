// Jak dostać się do łupu i na co uważać: jeden punkt na linię tekstu.
import type { Place } from "../../game/place-types";
import { rich } from "./rich-text";
import { t, type Key } from "./texts";

/** Pusty tekst: sekcji nie ma. */
export function points({ id }: Place, kind: "how" | "danger"): string {
  const lines = t(`place.${id}.${kind}` as Key).split("\n").filter(Boolean);
  if (!lines.length) return "";
  // jeden krok to nie kolejność
  const tag = kind === "how" && lines.length > 1 ? "ol" : "ul";
  const rows = lines.map(line => `<li>${rich(line)}</li>`).join("");
  return `<section class="arc-atk" aria-labelledby="pl-${kind}"><h2 id="pl-${kind}">${t(`place.${kind}`)}</h2>`
    + `<${tag} class="pl-steps">${rows}</${tag}></section>`;
}
