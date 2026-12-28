// Pictures of the objects (scripts/thumbs.sh → thumbs/<group id>.webp).
import { isAlias } from "../../game/loot-map/names";
import type { Group, Row } from "../../game/loot-map/types";
import { el } from "../../shared/el";

/** The groups that have a picture, so that nothing ever asks for a missing file. */
let known = new Set<string>();

export async function loadThumbs(): Promise<void> {
  try {
    const response = await fetch("thumbs/index.json");
    if (response.ok) known = new Set(await response.json() as string[]);
  } catch {
    /* the map works without pictures */
  }
}

export const thumbOf = ({ id }: Group): string | null => known.has(id) ? `thumbs/${id}.webp` : null;

const isEventVersion = ({ name, variant }: Group): boolean => !!variant || isAlias(name);

/** A row shows its base version: the Raider Cache, not the winter or the self-destruct one. */
export function rowThumb({ groups }: Row): string | null {
  const pictured = groups.filter(({ id }) => known.has(id));
  const shown = pictured.find(group => !isEventVersion(group)) ?? pictured[0];
  return shown ? thumbOf(shown) : null;
}

export const thumbImage = (src: string, className: string): HTMLImageElement =>
  el("img", { class: className, src, alt: "", width: 128, height: 128, decoding: "async" });
