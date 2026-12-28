import { withTexts } from "../../../shared/i18n";
import { en } from "./en";
import { pl } from "./pl";

export const { t, tn } = withTexts(en, pl);
/** Klucz tekstu składany z danych (np. `place.room.${k}`). */
export type Key = Parameters<typeof t>[0];
