// places.json i opis modeli: ładują się dopiero na stronie miejsca.
import type { Place, PlaceModel, Places } from "../../game/place-types";
import { loadEnemies } from "../../shared/encounters/enemies";
import { getLang } from "../../shared/i18n";
import { V } from "../../shared/view";

export let places: Places | null = null;
let models: PlaceModel[] = [];

/** W repo opis modeli jest bez położeń stałych maszyn (EXTRACTING.md §8). Pełny, z data/local/, widać tylko w serwerze deweloperskim. */
const local = import.meta.env.DEV
  ? import.meta.glob<{ default: unknown }>("../../../../data/local/place-models.json")
  : {};

function loadModels(): Promise<{ default: unknown }> {
  const [full] = Object.values(local);
  return full ? full() : import("../../../../data/place-models.json");
}

export async function loadPlaces(): Promise<void> {
  const [placeFile, modelFile] = await Promise.all([import("../../../../data/places.json"), loadModels(), loadEnemies()]);
  models = modelFile.default as unknown as PlaceModel[];
  places = placeFile.default as unknown as Places;
}

export const currentPlace = (): Place => places!.places.find(({ id }) => id === V.place) ?? places!.places[0];

export const modelOf = ({ id }: Place): PlaceModel | undefined => models.find(model => model.id === id);

/** Plik z bryłą miejsca (assets/models). */
export const modelFile = ({ id }: Place): string => `place-${id}`;

/** Mapy, na których stoi miejsce. */
export const mapNames = ({ maps }: Place): string[] => maps.map(map => places!.maps[map][getLang()]);
