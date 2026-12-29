import { expect, it, vi } from "vitest";
import { Gestures } from "./gestures";
import type { ModelScene } from "./model-scene";
import type { Navigation } from "./navigation";

it("tells the page where the camera stands after leaving a room", () => {
  const navigation = { standing: "inside", leave: () => { navigation.standing = "plan"; } };
  const gestures = new Gestures({} as HTMLCanvasElement, {} as ModelScene, navigation as unknown as Navigation);
  const moved = vi.fn();
  gestures.events = { hover() {}, pick() {}, moved };
  gestures.leave();
  expect(moved).toHaveBeenCalledExactlyOnceWith("plan");
});
