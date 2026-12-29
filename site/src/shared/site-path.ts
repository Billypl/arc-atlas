// Droga z tej strony do strony głównej: pusta w atlasie, "../" na stronach mapy łupu (loot/). Wpisuje ją do nagłówka
// page-parts-plugin.ts, bo nagłówek jest ten sam na wszystkich stronach.
import { $opt } from "./dom";

export const homePath = (): string => $opt("#top")?.dataset.home ?? "";
