// Płótno, światła i mgła: jeden kontekst WebGL na całą wizytę.
import { AmbientLight, DirectionalLight, Fog, Group, Scene, Vector3, WebGLRenderer, type Color, type PerspectiveCamera } from "three";
import type { RoomView } from "./room";

/** Światła jadą z kamerą, więc model jest czytelny z każdej strony: [x, y, z, siła]. */
const LIGHTS = [[-2, 3, 2, 2.1], [3, 0, 1, .7]] as const;

export interface Depth {
  room: RoomView | null;
  within: boolean;
  plan: boolean;
  metre: number;
  /** odległość kamery od środka obrotu */
  distance: number;
}

/** Zakres mgły: im dalej, tym ciemniej. Bez tekstur to jedyna wskazówka głębi. */
function fogRange({ box, full }: RoomView, { within, plan, distance }: Depth): [near: number, far: number] {
  if (plan) {
    // z góry jasne są szczyty, ciemna podłoga
    const height = full.max.y - full.min.y;
    return [distance - height / 2, distance + height * .8];
  }
  const size = box.getSize(new Vector3()).length();
  return within ? [0, size] : [distance - size * .4, distance + size * .75];
}

export class Stage3D {
  private readonly renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  private readonly scene = new Scene();
  readonly model = new Group();

  constructor() {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.localClippingEnabled = true;
    this.scene.add(this.model, new AmbientLight(0xffffff, 1.1));
  }

  get canvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  addCamera(camera: PerspectiveCamera): void {
    for (const [x, y, z, intensity] of LIGHTS) {
      const light = new DirectionalLight(0xffffff, intensity);
      light.position.set(x, y, z);
      camera.add(light, light.target);
    }
    this.scene.add(camera);
  }

  /** color: kolor mgły; null: bez mgły. */
  setFog(color: Color | null): void {
    this.scene.fog = color ? new Fog(color, 0, 1) : null;
  }

  resize(width: number, height: number): void {
    this.renderer.setSize(width, height);
  }

  render(camera: PerspectiveCamera, depth: Depth): void {
    const { room, within, metre, distance } = depth;
    if (room && this.scene.fog instanceof Fog) {
      const [near, far] = fogRange(room, depth);
      this.scene.fog.near = near;
      this.scene.fog.far = far;
    }
    // blisko trzeba ciąć bliżej kamery, z daleka dalej: inaczej dalekie ściany migoczą
    camera.near = within ? .1 * metre : Math.min(.01, Math.max(distance * .03, .3 * metre));
    camera.far = within ? 3 : 100;
    camera.updateProjectionMatrix();
    this.renderer.render(this.scene, camera);
  }
}
