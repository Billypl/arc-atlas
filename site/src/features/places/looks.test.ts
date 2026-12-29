import { expect, it } from "vitest";
import type { Place, PlaceModel } from "../../game/place-types";
import { currentLook } from "./looks";
import { followCamera, newView } from "./view-state";

it("marks the view that the camera came back to", () => {
  const view = newView({} as Place, {} as PlaceModel);
  view.room = 0;
  view.plan = true;
  followCamera(view, "inside");
  expect(currentLook(view)).toBe("inside");
  followCamera(view, "plan");
  expect(currentLook(view)).toBe("plan");
  followCamera(view, "outside");
  expect(currentLook(view)).toBe("top");
});
