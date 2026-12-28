// Z czego dostać otwarty przedmiot recyklingiem, według ustawień gracza (przegląd przedmiotu i graf).
import { sourcePaths, type SortKey, type SourcePath } from "../game/sources";
import { t } from "./i18n";
import { vis } from "./items";
import { opt } from "./settings/options";
import { V, idx } from "./view";

/** Etykieta miary sortowania. */
export const sortLabel = (key: SortKey): string => t(`sort.${key}`);

export const curSourcePaths = (): SourcePath[] => sourcePaths(idx, V.cur, opt, vis);
