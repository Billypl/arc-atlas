/* ---------- 3D model of an ARC: plain geometry, no textures ---------- */
// Osobny plik, ładowany dopiero po otwarciu widoku ARC (three.js nie obciąża reszty strony). Jeden kontekst WebGL na
// całą wizytę. Klatka rysuje się tylko po zmianie (obrót, wskazanie części, rozmiar), więc bezczynny model nic nie kosztuje.
// Plik modelu: tools/datamine/enemies.py i place_models.py (u16 x,y,z na wierzchołek, potem indeksy u16, a przy ponad
// 65535 wierzchołkach u32; trójkąty pogrupowane po częściach).
import { AmbientLight, BufferAttribute, BufferGeometry, Color, DirectionalLight, DoubleSide, Group, Mesh, MeshLambertMaterial, PerspectiveCamera, Points, PointsMaterial, Raycaster, Scene, Vector2, Vector3, WebGLRenderer } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { Model3D } from "../data/types";

export type Tone = "weak" | "crit" | "armor" | "body" | "loot" | "use";
export interface ViewerEvents { hover(part: number | null): void; pick(part: number | null): void }

const FRONT = new Vector3(1, .42, .85).normalize();

export class Viewer {
  private renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  private scene = new Scene();
  private camera = new PerspectiveCamera(32, 1, .01, 100);
  private controls: OrbitControls;
  private model = new Group();
  private meshes = new Map<number, Mesh<BufferGeometry, MeshLambertMaterial>>();
  private dots = new Map<number, Points<BufferGeometry, PointsMaterial>>();
  private tones: Tone[] = [];
  private shown: ReadonlySet<number> | null = null;
  private hot: number | null = null;
  private queued = false;
  private loading = 0;
  private radius = 1;
  private ro = new ResizeObserver(() => this.resize());
  private ev: ViewerEvents = { hover() {}, pick() {} };

  constructor() {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.scene.add(this.model, new AmbientLight(0xffffff, 1.1));
    // światła jadą z kamerą: model jest czytelny z każdej strony
    for (const [x, y, z, i] of [[-2, 3, 2, 2.1], [3, 0, 1, .7]] as const) {
      const l = new DirectionalLight(0xffffff, i);
      l.position.set(x, y, z);
      this.camera.add(l, l.target);
    }
    this.scene.add(this.camera);
    const el = this.canvas;
    this.controls = new OrbitControls(this.camera, el);
    this.controls.enablePan = false;
    this.controls.enableDamping = false;
    this.controls.addEventListener("change", () => this.draw());
    el.style.touchAction = "pan-y"; // na telefonie pionowy ruch przewija stronę, poziomy obraca model
    let down: [number, number] | null = null, move: PointerEvent | null = null;
    el.addEventListener("pointerdown", e => { down = [e.clientX, e.clientY]; });
    el.addEventListener("pointermove", e => {
      if (e.buttons || e.pointerType === "touch") return;
      if (!move) requestAnimationFrame(() => { const m = move; move = null; if (m) this.ev.hover(this.partAt(m)); });
      move = e;
    });
    el.addEventListener("pointerleave", () => { move = null; this.ev.hover(null); });
    el.addEventListener("pointerup", e => {
      if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5) this.ev.pick(this.partAt(e));
      down = null;
    });
    el.addEventListener("keydown", e => {
      const turn = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
      const zoom = e.key === "+" || e.key === "=" ? .85 : e.key === "-" ? 1 / .85 : 1;
      if (!turn && zoom === 1) return;
      e.preventDefault();
      this.camera.position.applyAxisAngle(new Vector3(0, 1, 0), turn * Math.PI / 12).multiplyScalar(zoom)
        .clampLength(this.controls.minDistance, this.controls.maxDistance);
      this.controls.update();
      this.draw();
    });
  }

  get canvas(): HTMLCanvasElement { return this.renderer.domElement; }

  mount(holder: HTMLElement, ev: ViewerEvents): void {
    this.ev = ev;
    this.ro.disconnect();
    holder.prepend(this.canvas);
    this.ro.observe(holder);
    this.resize();
  }

  /** false, gdy w międzyczasie otwarto inny model. */
  async load(file: string, model: Model3D, tones: Tone[], dots: (number[][] | undefined)[] = []): Promise<boolean> {
    const turn = ++this.loading;
    this.clear();
    const r = await fetch(`models/${file}.bin`);
    const buf = r.ok ? await r.arrayBuffer() : null;
    if (turn !== this.loading) return false;
    // brakujący plik bywa odpowiedzią 200 z index.html: rozstrzyga długość
    const wide = model.v > 65535;
    if (!buf || buf.byteLength !== model.v * 6 + model.i * (wide ? 4 : 2)) throw new Error(`models/${file}.bin: ${r.status}`);
    this.tones = tones;
    const pos = new BufferAttribute(new Uint16Array(buf, 0, model.v * 3), 3, true);
    const idx = new (wide ? Uint32Array : Uint16Array)(buf, model.v * 6);
    const [w, h, d] = model.size.map(s => s / model.cm);
    for (const [part, start, count] of model.groups) {
      const g = new BufferGeometry();
      g.setAttribute("position", pos);
      g.setIndex(new BufferAttribute(idx.subarray(start, start + count), 1));
      const m = new Mesh(g, new MeshLambertMaterial({ flatShading: true, side: DoubleSide }));
      m.position.set(-w / 2, -h / 2, -d / 2);
      m.userData.part = part;
      this.meshes.set(part, m);
      this.model.add(m);
    }
    dots.forEach((at, part) => {
      if (!at) return;
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(new Float32Array(at.flat().map(v => v / 65535)), 3));
      const p = new Points(g, new PointsMaterial({ size: 9, sizeAttenuation: false, depthTest: false, transparent: true }));
      p.material.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace("#include <clipping_planes_fragment>", "if (length(gl_PointCoord - .5) > .5) discard;"); };
      p.position.set(-w / 2, -h / 2, -d / 2);
      p.renderOrder = 3;
      this.dots.set(part, p);
      this.model.add(p);
    });
    this.radius = Math.hypot(w, h, d) / 2;
    this.controls.minDistance = this.radius * (this.dots.size ? .25 : .8); // do wielkiego miejsca można podejść bliżej
    this.controls.maxDistance = this.radius * 6;
    this.paint();
    this.reset();
    return true;
  }

  reset(): void {
    this.controls.target.set(0, 0, 0);
    this.camera.position.copy(FRONT).multiplyScalar(this.fit());
    this.controls.update();
    this.draw();
  }

  /** Odległość kamery, z której cały model wypełnia kadr z marginesem (liczona z wierzchołków, nie z pudełka). */
  private fit(): number {
    const right = new Vector3(0, 1, 0).cross(FRONT).normalize(), up = FRONT.clone().cross(right);
    const ty = Math.tan(this.camera.fov * Math.PI / 360), tx = ty * this.camera.aspect;
    const v = new Vector3();
    let dist = 0;
    const m = this.model.children[0] as Mesh | undefined;
    const pos = m?.geometry.getAttribute("position");
    for (let i = 0; m && pos && i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).add(m.position);
      dist = Math.max(dist, v.dot(FRONT) + Math.max(Math.abs(v.dot(right)) / tx, Math.abs(v.dot(up)) / ty));
    }
    return (dist || this.radius * 3) * 1.1;
  }

  /** Części pokazane w pełni; reszta staje się przezroczysta. null: wszystkie. */
  focus(parts: ReadonlySet<number> | null): void { this.shown = parts; this.paint(); }
  highlight(part: number | null): void { if (part !== this.hot) { this.hot = part; this.paint(); } }

  /** Kolory z motywu strony (--arc-*). */
  paint(): void {
    const css = getComputedStyle(document.documentElement);
    const col = (n: string) => new Color(css.getPropertyValue(n).trim());
    const tone: Record<Tone, Color> = { weak: col("--arc-weak"), crit: col("--arc-crit"), armor: col("--arc-armor"), body: col("--arc-body"), loot: col("--arc-loot"), use: col("--arc-use") };
    const ink = col("--ink");
    for (const [part, m] of this.meshes) {
      const ghost = !!this.shown && !this.shown.has(part) && part !== this.hot;
      m.material.color.copy(tone[this.tones[part]]);
      if (part === this.hot) m.material.color.lerp(ink, .45);
      // przy prześwietleniu pełne części rysują się po duchach (stąd też „transparent”), żeby kadłub ich nie rozmywał
      const xray = !!this.shown;
      if (m.material.transparent !== xray) { m.material.transparent = xray; m.material.needsUpdate = true; }
      m.material.opacity = ghost ? (this.dots.size ? .035 : .06) : 1;
      m.material.depthWrite = !ghost;
      m.renderOrder = ghost ? 1 : 2;
    }
    for (const [part, p] of this.dots) {
      p.visible = part === this.hot || !!this.shown?.has(part);
      p.material.color.copy(tone[this.tones[part]]);
      if (part === this.hot) p.material.color.lerp(ink, .45);
    }
    this.draw();
  }

  private partAt(e: PointerEvent): number | null {
    const r = this.canvas.getBoundingClientRect();
    const at = new Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2);
    const ray = new Raycaster();
    ray.setFromCamera(at, this.camera);
    // w trybie prześwietlenia liczą się tylko widoczne części
    const solid = [...this.meshes].filter(([p]) => !this.shown || this.shown.has(p)).map(x => x[1]);
    const hit = ray.intersectObjects(solid, false)[0] ?? ray.intersectObjects([...this.meshes.values()], false)[0];
    return hit ? hit.object.userData.part as number : null;
  }

  private clear(): void {
    for (const m of this.meshes.values()) { m.geometry.dispose(); m.material.dispose(); }
    for (const p of this.dots.values()) { p.geometry.dispose(); p.material.dispose(); }
    this.meshes.clear(); this.dots.clear(); this.model.clear();
    this.shown = null; this.hot = null;
    this.draw();
  }
  private resize(): void {
    const box = this.canvas.parentElement;
    if (!box || !box.clientWidth) return;
    this.renderer.setSize(box.clientWidth, box.clientHeight);
    this.camera.aspect = box.clientWidth / box.clientHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.render(this.scene, this.camera);
  }
  private draw(): void {
    if (this.queued) return;
    this.queued = true;
    requestAnimationFrame(() => { this.queued = false; if (this.canvas.isConnected) this.renderer.render(this.scene, this.camera); });
  }
}
