import { expect, it } from "vitest";
import rawEnemies from "../../../../data/enemies.json";
import rawData from "../../../../data/data.json";
import { buildIndex } from "../../game/data-index";
import type { Enemies } from "../../game/machine-types";
import type { Data } from "../../game/types";
import { setIndex } from "../../shared/view";
import { partsTable } from "./parts-table";

const [enemy] = (rawEnemies as unknown as Enemies).enemies;

it("names the parts without buttons when there is no model to show them on", () => {
  setIndex(buildIndex(rawData as unknown as Data));
  expect(partsTable(enemy, true)).toContain("data-pick");
  expect(partsTable(enemy, false)).not.toContain("<button");
});
