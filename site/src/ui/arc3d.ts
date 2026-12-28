/* ---------- 3D model of an ARC: plain geometry, no textures ---------- */
// Osobny plik, ładowany dopiero po otwarciu widoku ARC (three.js nie obciąża reszty strony). Jeden kontekst WebGL na
// całą wizytę. Klatka rysuje się tylko po zmianie (obrót, wskazanie części, rozmiar), więc bezczynny model nic nie kosztuje.
// Plik modelu: pipeline/datamine/enemies.py i place_models.py (u16 x,y,z na wierzchołek, potem indeksy u16, a przy ponad
// 65535 wierzchołkach u32; trójkąty pogrupowane po częściach). Warstwy to wymienne kawałki miejsca (trasy cesarza): osobne
// pliki w skali modelu głównego, pobierane przy pierwszym pokazaniu i potem tylko chowane.
// Pokój (room) wycina z modelu pudełko: ściany rysują się tylko od wewnętrznej strony, więc z zewnątrz widać środek jak
// w domku dla lalek. „Od środka” kamera stoi w pokoju: przeciąganie rozgląda, klik przenosi w to miejsce.
import { AmbientLight, Box3, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, Fog, FrontSide, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, PerspectiveCamera, Plane, Points, PointsMaterial, Raycaster, Scene, Vector2, Vector3, WebGLRenderer, type Intersection } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { curveAt, hitBox, slideAt } from "./lasers";
import type { Lasers, Model3D, ModelChunk, Mover, Room, Step } from "../game/types";
import { cam } from "../state/options";

export type Tone = "weak" | "crit" | "armor" | "body" | "loot" | "use";
export interface ViewerEvents { hover(part: number | null): void; pick(part: number | null): void; /** Kamera weszła do pokoju albo z niego wyszła (dwuklik, Esc). */ inside?(on: boolean): void }

const FRONT = new Vector3(1, .42, .85).normalize(), ABOVE = new Vector3(.75, 1.15, .65).normalize();
const EYE = 1.7, STEP = 2.5; // m: wysokość oczu i odstęp od klikniętej ściany

/** Klawisze ruchu od środka: wektor w układzie kamery (x w prawo, y w górę, z do tyłu). */
const MOVES: Record<string, [number, number, number]> = {
  KeyW: [0, 0, -1], ArrowUp: [0, 0, -1], KeyS: [0, 0, 1], ArrowDown: [0, 0, 1], KeyA: [-1, 0, 0], ArrowLeft: [-1, 0, 0],
  KeyD: [1, 0, 0], ArrowRight: [1, 0, 0], KeyE: [0, 1, 0], KeyQ: [0, -1, 0],
};

/** Ruch maszyn: tempo, tor, a w sali laserów (lasers) także promienie. */
export interface MotionView { lasers: boolean; beams: boolean; path: boolean; move: boolean; rate: number }
const dotMat = (size: number): PointsMaterial => {
  const m = new PointsMaterial({ size, sizeAttenuation: false, depthTest: false, transparent: true, fog: false });
  m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\nif (length(gl_PointCoord - .5) > .5) discard;"); };
  return m;
};
const dotsAt = (at: Vector3[], size: number): Points<BufferGeometry, PointsMaterial> => new Points(new BufferGeometry().setFromPoints(at), dotMat(size));

export class Viewer {
  private renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  private scene = new Scene();
  private camera = new PerspectiveCamera(32, 1, .01, 100);
  private controls: OrbitControls;
  private model = new Group();
  /** Bryły i kropki: userData.part to numer części, userData.layer warstwa ("" to model główny). */
  private meshes: Mesh<BufferGeometry, MeshLambertMaterial>[] = [];
  private dots: Points<BufferGeometry, PointsMaterial>[] = [];
  private big = false;
  private lasers: { movers: { m: Lasers["movers"][number]; g: Group; pivot: Vector3 }[]; beams: Mesh[]; paths: Mesh[]; rig: MeshLambertMaterial; beam: MeshBasicMaterial; dim: MeshBasicMaterial; path: MeshBasicMaterial; hits: Points<BufferGeometry, PointsMaterial> } | null = null;
  /** Osłony w oglądanej trasie (Lasers.cover) i ile promieni teraz w nie trafia. */
  cover: number[][] = [];
  blocked = 0;
  /** Pokazywany krok (przyciski i to, co otwierają). */
  private step3d = new Group();
  private plan = false;
  private motion: MotionView | null = null;
  time = 0;
  /** Ruchome zespoły modelu (place-models.json); ustawić przed load(). */
  movers: Mover[] = [];
  private tracks: Mesh<BufferGeometry, MeshBasicMaterial>[] = [];
  /** Części, których kropki widać w pokoju zawsze: przeciwnicy są za mali, żeby ich dojrzeć. */
  pins: ReadonlySet<number> = new Set();
  /** Po każdej zmianie czasu (oś czasu na stronie). */
  onTime: ((t: number) => void) | null = null;
  private ticking = false;
  private planes: Plane[] = [];
  private layers = new Set<string>();
  private on: ReadonlySet<string> = new Set();
  private origin = new Vector3();
  private room: { box: Box3; full: Box3; eye: Vector3; look: Vector3 } | null = null;
  private within = false;
  private yaw = 0;
  private pitch = 0;
  private metre = 1;
  private keys = new Set<string>();
  private moving = 0;
  private tones: Tone[] = [];
  /** Części, które w pokoju są tłem: mają kolor kadłuba, żeby wyróżniało się to, co ważne. */
  walls: ReadonlySet<number> = new Set();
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
    this.renderer.localClippingEnabled = true;
    this.controls.enableDamping = false;
    this.speed();
    this.controls.addEventListener("change", () => this.draw());
    el.style.touchAction = "pan-y"; // na telefonie pionowy ruch przewija stronę, poziomy obraca model
    let down: [number, number] | null = null, move: PointerEvent | null = null, last: [number, number] | null = null;
    el.addEventListener("pointerdown", e => {
      down = [e.clientX, e.clientY];
      if (this.within && e.isPrimary) { last = down; el.setPointerCapture(e.pointerId); el.focus({ preventScroll: true }); }
    });
    el.addEventListener("pointermove", e => {
      if (last && this.within && e.isPrimary) {
        const k = this.camera.fov * Math.PI / 180 / el.clientHeight * .7 * cam.turn; // obraz jedzie za palcem, trochę wolniej
        this.turn((e.clientX - last[0]) * k, (e.clientY - last[1]) * k);
        last = [e.clientX, e.clientY];
        return;
      }
      if (e.buttons || e.pointerType === "touch") return;
      if (!move) requestAnimationFrame(() => { const m = move; move = null; if (m) this.ev.hover(this.partAt(m)); });
      move = e;
    });
    el.addEventListener("pointerleave", () => { move = null; this.ev.hover(null); });
    el.addEventListener("pointercancel", () => { down = last = null; });
    el.addEventListener("pointerup", e => {
      last = null;
      if (down && e.button === 0 && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5) {
        if (this.within) this.walk(e); else this.ev.pick(this.partAt(e));
      }
      down = null;
    });
    el.addEventListener("dblclick", e => {
      if (!this.big || this.within) return;
      const hit = this.hitAt(e);
      if (!hit) return;
      if (this.room) { this.enter(this.stand(hit)); return; }
      const off = this.camera.position.clone().sub(this.controls.target);
      this.glide(hit.point.clone().add(off.setLength(Math.max(off.length() * .4, 12 * this.metre))), hit.point);
    });
    el.addEventListener("wheel", e => {
      if (!this.within) return;
      e.preventDefault();
      const px = e.deltaY * (e.deltaMode ? 33 : 1); // touchpad śle dużo małych zdarzeń, więc liczy się długość ruchu
      this.step(new Vector3(0, 0, Math.max(-1, Math.min(1, px / 100)) * .8 * cam.zoom));
    }, { passive: false });
    el.addEventListener("keyup", e => this.keys.delete(e.code));
    el.addEventListener("blur", () => this.keys.clear());
    el.addEventListener("keydown", e => {
      if (this.within) {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.code === "Escape") { this.leave(); return; }
        if (!(e.code in MOVES)) return;
        e.preventDefault();
        if (!this.keys.size) this.run();
        this.keys.add(e.code);
        return;
      }
      const turn = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
      const zoom = e.key === "+" || e.key === "=" ? .85 : e.key === "-" ? 1 / .85 : 1;
      if (!turn && zoom === 1) return;
      e.preventDefault();
      const to = this.controls.target;
      this.camera.position.sub(to).applyAxisAngle(new Vector3(0, 1, 0), turn * Math.PI / 12).multiplyScalar(zoom)
        .clampLength(this.controls.minDistance, this.controls.maxDistance).add(to);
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
    const buf = await this.fetch(file, model);
    if (turn !== this.loading) return false;
    this.tones = tones;
    const [w, h, d] = model.size.map(s => s / model.cm);
    this.origin.set(-w / 2, -h / 2, -d / 2);
    this.big = dots.some(Boolean);
    this.metre = 100 / model.cm;
    this.build(buf, model, "", dots);
    this.radius = Math.hypot(w, h, d) / 2;
    this.controls.minDistance = this.big ? 3 * this.metre : this.radius * .8; // do wielkiego miejsca można podejść blisko
    this.controls.enablePan = this.controls.zoomToCursor = this.big;
    this.controls.maxDistance = this.radius * 6;
    this.paint();
    this.reset();
    return true;
  }

  /** Pokazuje te warstwy, chowa pozostałe; brakujące pobiera. Wołać po load(). */
  async show(on: ReadonlySet<string>, files: Map<string, { file: string; chunk: ModelChunk; dots: (number[][] | undefined)[] }>): Promise<void> {
    this.on = on;
    this.paint();
    const turn = this.loading;
    for (const key of on) {
      const f = files.get(key);
      if (!f || this.layers.has(key)) continue;
      this.layers.add(key);
      try {
        const buf = await this.fetch(f.file, f.chunk);
        if (turn !== this.loading) return;
        this.build(buf, f.chunk, key, f.dots);
        this.pose();
        this.clip();
        this.paint();
      } catch (err) { console.warn(err); this.layers.delete(key); }
    }
  }

  private async fetch(file: string, c: ModelChunk): Promise<ArrayBuffer> {
    const r = await fetch(`models/${file}.bin`);
    const buf = r.ok ? await r.arrayBuffer() : null;
    // brakujący plik bywa odpowiedzią 200 z index.html: rozstrzyga długość
    if (!buf || buf.byteLength !== c.v * 6 + c.i * (c.v > 65535 ? 4 : 2)) throw new Error(`models/${file}.bin: ${r.status}`);
    return buf;
  }

  private build(buf: ArrayBuffer, c: ModelChunk, layer: string, dots: (number[][] | undefined)[]): void {
    const pos = new BufferAttribute(new Uint16Array(buf, 0, c.v * 3), 3, true);
    const idx = new (c.v > 65535 ? Uint32Array : Uint16Array)(buf, c.v * 6);
    for (const [part, start, count, mover] of c.groups) {
      const g = new BufferGeometry();
      g.setAttribute("position", pos);
      g.setIndex(new BufferAttribute(idx.subarray(start, start + count), 1));
      const m = new Mesh(g, new MeshLambertMaterial({ flatShading: true, side: DoubleSide }));
      m.position.copy(this.origin);
      m.userData = { part, layer, mover };
      this.meshes.push(m);
      this.model.add(m);
      const how = mover === undefined ? undefined : this.movers[mover];
      if (how && "slide" in how) this.track(m, how.slide);
    }
    dots.forEach((at, part) => {
      if (!at) return;
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(new Float32Array(at.flat().map(v => v / 65535)), 3));
      const p = new Points(g, dotMat(10));
      p.position.copy(this.origin);
      p.renderOrder = 3;
      p.userData = { part, layer };
      this.dots.push(p);
      this.model.add(p);
    });
  }

  /** Tor maszyny: pręt od środka bryły do końca drogi. */
  private track(m: Mesh, slide: number[]): void {
    const box = new Box3(), v = new Vector3(), i = m.geometry.index!, pos = m.geometry.getAttribute("position");
    for (let k = 0; k < i.count; k++) box.expandByPoint(v.fromBufferAttribute(pos, i.getX(k)));
    const d = new Vector3(...slide as [number, number, number]).divideScalar(65535), r = .2 * this.metre;
    const o = new Mesh(new CylinderGeometry(r, r, d.length(), 8), new MeshBasicMaterial({ transparent: true, opacity: .7, depthTest: false, fog: false }));
    o.position.copy(box.getCenter(v)).addScaledVector(d, .5).add(this.origin);
    o.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), d.normalize());
    o.renderOrder = 3;
    o.userData = m.userData;
    this.tracks.push(o);
    this.model.add(o);
  }

  /** Lasery miejsca: obudowy są częścią modelu, promienie i ich tor widać tylko w pokoju z laserami. */
  async loadLasers(l: Lasers, file: string): Promise<void> {
    const turn = this.loading;
    let buf: ArrayBuffer;
    try { buf = await this.fetch(file, l); } catch (err) { console.warn(err); return; }
    if (turn !== this.loading) return;
    const at = (v: number[]) => new Vector3(v[0], v[1], v[2]).divideScalar(65535).add(this.origin);
    const pos = new BufferAttribute(new Uint16Array(buf, 0, l.v * 3), 3, true), idx = new Uint16Array(buf, l.v * 6);
    const rig = new MeshLambertMaterial({ flatShading: true, side: DoubleSide }), beam = new MeshBasicMaterial({ fog: false }), dim = new MeshBasicMaterial({ fog: false, transparent: true, opacity: .16, depthWrite: false });
    const path = new MeshBasicMaterial({ transparent: true, opacity: .13, side: DoubleSide, depthWrite: false, fog: false });
    const movers = l.movers.map((m, i) => {
      const g = new Group(), pivot = "spin" in m ? at(m.at) : new Vector3();
      g.position.copy(pivot);
      const [, start, count] = l.groups[i], geo = new BufferGeometry();
      geo.setAttribute("position", pos);
      geo.setIndex(new BufferAttribute(idx.subarray(start, start + count), 1));
      const h = new Mesh(geo, rig);
      h.position.copy(this.origin).sub(pivot);
      g.add(h);
      return { m, g, pivot };
    });
    const paths: Mesh[] = [], beams: Mesh[] = [];
    const rod = (a: Vector3, b: Vector3, r: number, mat: MeshBasicMaterial, sides: number, open: boolean): Mesh => {
      const d = b.clone().sub(a), o = new Mesh(new CylinderGeometry(r, r, d.length(), sides, 1, open), mat);
      o.position.copy(a).add(b).multiplyScalar(.5);
      o.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), d.normalize());
      return o;
    };
    const spun = new Set<number>();
    for (const [i, a, b] of l.beams) {
      const { m, g, pivot } = movers[i], p = at(a), q = at(b), ray = rod(p.clone().sub(pivot), q.clone().sub(pivot), .13 * this.metre, beam, 8, false);
      beams.push(ray);
      g.add(ray);
      if ("spin" in m) { // wszystkie promienie pierścienia krążą po jednym walcu
        if (spun.has(i)) continue;
        spun.add(i);
        const ax = new Vector3(...m.axis as [number, number, number]), on = (v: Vector3) => pivot.clone().addScaledVector(ax, v.clone().sub(pivot).dot(ax));
        paths.push(rod(on(p), on(q), p.distanceTo(on(p)), path, 72, true));
      } else {
        const d = new Vector3(...m.slide as [number, number, number]).divideScalar(65535), p2 = p.clone().add(d), q2 = q.clone().add(d), geo = new BufferGeometry();
        geo.setAttribute("position", new BufferAttribute(new Float32Array([p, q, q2, p, q2, p2].flatMap(v => v.toArray())), 3));
        paths.push(new Mesh(geo, path));
      }
    }
    for (const o of paths) o.renderOrder = 4;
    const hits = dotsAt([], 9);
    this.model.add(...movers.map(x => x.g), ...paths, hits);
    this.lasers = { movers, beams, paths, rig, beam, dim, path, hits };
    this.clip();
    this.paint();
    this.showMotion(this.motion);
  }
  /** Co widać i czy się rusza; null: w tym miejscu nic się nie rusza. */
  showMotion(v: MotionView | null): void {
    this.motion = v;
    for (const o of this.lasers?.beams || []) o.visible = !!v?.lasers && v.beams;
    for (const o of this.lasers?.paths || []) o.visible = !!v?.lasers && v.path;
    this.showTracks();
    this.pose();
    this.draw();
    if (v?.move && !this.ticking) {
      this.ticking = true;
      let before = performance.now();
      const tick = (now: number): void => {
        if (!this.motion?.move || !this.canvas.isConnected) { this.ticking = false; return; }
        const r = this.canvas.getBoundingClientRect();
        if (r.bottom > 0 && r.top < innerHeight) { this.time += Math.min(now - before, 100) / 1000 * this.motion.rate; this.pose(); this.draw(); }
        before = now;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }
  }
  private showTracks(): void { for (const o of this.tracks) o.visible = !!this.motion?.path && this.live(o) && (!this.shown || this.shown.has(o.userData.part as number)); }
  /** Ustawia maszyny w wybranej chwili. */
  timeAt(t: number): void { this.time = t; this.pose(); this.draw(); }
  private pose(): void {
    const vec = (v: number[]): Vector3 => new Vector3(...v as [number, number, number]);
    for (const m of this.meshes) {
      const how = m.userData.mover === undefined ? undefined : this.movers[m.userData.mover as number];
      if (!how) continue;
      if ("spin" in how) { // zamiana osi odwraca kierunek
        m.quaternion.setFromAxisAngle(vec(how.axis), -this.time / how.spin * Math.PI * 2);
        const pivot = vec(how.at).divideScalar(65535);
        m.position.copy(this.origin).add(pivot).sub(pivot.applyQuaternion(m.quaternion));
      } else m.position.copy(this.origin).addScaledVector(vec(how.slide), curveAt(this.time, how.keys) / 65535);
    }
    if (this.motion?.lasers) for (const { m, g } of this.lasers?.movers || []) {
      if ("spin" in m) g.quaternion.setFromAxisAngle(vec(m.axis), -this.time / m.spin * Math.PI * 2);
      else g.position.copy(vec(m.slide)).multiplyScalar(slideAt(this.time, m.keys) / 65535);
    }
    this.block();
    if (this.motion) this.onTime?.(this.time);
  }

  /** Które promienie trafiają teraz w osłonę: te bledną, a w miejscu trafienia jest kropka. */
  private block(): void {
    const l = this.lasers;
    if (!l) return;
    l.hits.visible = !!this.motion?.lasers && this.motion.beams;
    if (!l.hits.visible) return;
    const at: Vector3[] = [], end = (o: Mesh, y: number): Vector3 => new Vector3(0, y, 0).applyMatrix4(o.matrixWorld);
    this.model.updateMatrixWorld(true);
    this.blocked = 0;
    for (const o of l.beams) {
      const half = (o.geometry as CylinderGeometry).parameters.height / 2, a = end(o, -half), b = end(o, half);
      const own = (v: Vector3): number[] => v.clone().sub(this.origin).multiplyScalar(65535).toArray(), p = own(a), q = own(b);
      const cut = this.cover.map(c => hitBox(p, q, c)).filter(k => k !== null);
      o.material = cut.length ? l.dim : l.beam;
      if (cut.length) this.blocked++;
      for (const k of cut) at.push(a.clone().lerp(b, k));
    }
    l.hits.geometry.dispose();
    l.hits.geometry = new BufferGeometry().setFromPoints(at);
  }

  /** Krok: kropki w miejscach, gdzie się stoi, linie do tego, co się odblokowuje, i dojazd kamery. null: koniec. */
  showStep(s: Step | null): void {
    for (const o of this.step3d.children as (Mesh | Points)[]) { o.geometry.dispose(); (o.material as MeshBasicMaterial).dispose(); }
    this.step3d.clear();
    if (!s) { this.paint(); return; }
    const own = (v: number[]): Vector3 => new Vector3(...v as [number, number, number]).divideScalar(65535).add(this.origin), at = s.at.map(own), to = s.to.map(own);
    const near = (v: Vector3, l: Vector3[]): Vector3 => l.reduce((a, b) => v.distanceTo(b) < v.distanceTo(a) ? b : a);
    const pairs = at.length >= to.length ? at.map(a => [a, near(a, to)]) : to.map(b => [near(b, at), b]), r = .12 * this.metre;
    for (const [a, b] of pairs) {
      const d = b.clone().sub(a), o = new Mesh(new CylinderGeometry(r, r, d.length(), 6), new MeshBasicMaterial({ transparent: true, opacity: .55, depthTest: false, fog: false }));
      o.position.copy(a).addScaledVector(d, .5);
      o.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), d.normalize());
      o.userData.tone = "use"; o.renderOrder = 3;
      this.step3d.add(o);
    }
    for (const [l, tone, size] of [[to, "use", 13], [at, "weak", 16]] as const) { const o = dotsAt(l, size); o.userData.tone = tone; o.renderOrder = 5; this.step3d.add(o); }
    this.model.add(this.step3d);
    this.paint();
    const box = new Box3().setFromPoints([...at, ...to]).expandByScalar(6 * this.metre), mid = box.getCenter(new Vector3());
    this.glide(mid.clone().addScaledVector(ABOVE, this.fitBox(box)), mid);
  }

  private live(o: Mesh | Points): boolean { return !o.userData.layer || this.on.has(o.userData.layer as string); }

  /** Po zmianie suwaków kamery (state/options.ts). */
  speed(): void { this.controls.rotateSpeed = .5 * cam.turn; this.controls.zoomSpeed = cam.zoom; }

  reset(): void {
    this.moving++;
    // z góry obraca się tylko plan, bez przechylania
    this.controls.maxPolarAngle = this.plan ? .001 : Math.PI;
    if (this.within && this.room) { this.aim(this.room.eye, this.room.look); return; }
    const box = this.room?.full;
    if (box) {
      box.getCenter(this.controls.target);
      if (this.plan) { // dłuższy bok sali wzdłuż dłuższego boku obrazu; mały kąt kamery, żeby ściany się nie kładły
        const { x, y, z } = box.getSize(new Vector3()), ty = Math.tan(this.camera.fov * Math.PI / 360), tx = ty * this.camera.aspect;
        const far = (w: number, h: number): number => Math.max(w / 2 / tx, h / 2 / ty) * 1.08 + y / 2, flat = far(x, z) <= far(z, x);
        this.camera.position.set(flat ? 0 : .001, 1, flat ? .001 : 0).normalize().multiplyScalar(Math.min(far(x, z), far(z, x))).add(this.controls.target);
        this.controls.update();
        this.draw();
        return;
      }
      this.camera.position.copy(ABOVE).multiplyScalar(this.fitBox(box)).add(this.controls.target);
    } else {
      this.controls.target.set(0, 0, 0);
      this.camera.position.copy(FRONT).multiplyScalar(this.fit());
    }
    this.controls.update();
    this.draw();
  }

  /** Pokazuje sam pokój (null: cały model), z góry albo od środka. */
  /** plan: widok prosto z góry. */
  enterRoom(r: Room | null, within: boolean, plan = false): void {
    this.plan = plan && !!r && !within;
    const at = (v: number[], i = 0) => new Vector3(v[i], v[i + 1], v[i + 2]).divideScalar(65535).add(this.origin);
    this.room = r && { box: new Box3(at(r.box), at(r.box, 3)), full: new Box3(at(r.box), at(r.box, 3)), eye: at(r.eye), look: at(r.look) };
    this.mode(within && !!r);
    this.paint();
    this.reset();
  }
  /** Części, które są w oglądanym pokoju; null: cały model. */
  get here(): ReadonlySet<number> | null {
    if (!this.room) return null;
    const out = new Set<number>(), v = new Vector3(), box = this.room.full;
    for (const m of this.meshes) {
      const part = m.userData.part as number, index = m.geometry.index, pos = m.geometry.getAttribute("position");
      if (!part || out.has(part) || !this.live(m) || !pos) continue;
      if (m.userData.mover !== undefined) { // ruchoma maszyna: co najmniej 1/5 jej obrysu na początku albo końcu drogi, bo bryły wystają przez ściany
        const how = this.movers[m.userData.mover as number];
        if (!m.userData.box) { const b = new Box3(); for (let i = 0; i < index!.count; i++) b.expandByPoint(v.fromBufferAttribute(pos, index!.getX(i))); m.userData.box = b; }
        const at = (m.userData.box as Box3).clone().translate(this.origin), size = (b: Box3): number => { const d = b.getSize(new Vector3()); return d.x * d.y * d.z; };
        const inRoom = (): boolean => size(at.clone().intersect(box)) >= size(at) / 5; // pusta część wspólna ma rozmiar 0
        if (inRoom()) out.add(part);
        else if ("slide" in how) { at.translate(v.set(...how.slide as [number, number, number]).divideScalar(65535)); if (inRoom()) out.add(part); }
        continue;
      }
      const { start, count } = m.geometry.drawRange, end = Math.min(start + count, index?.count ?? pos.count);
      for (let i = start; i < end; i++) if (box.containsPoint(v.fromBufferAttribute(pos, index ? index.getX(i) : i).add(m.position))) { out.add(part); break; }
    }
    return out;
  }
  /** Ucina pokój od góry: 1 to cały, 0 sama podłoga. */
  cut(k: number): void {
    if (!this.room) return;
    const { box, full } = this.room;
    box.max.y = full.min.y + (full.max.y - full.min.y) * k;
    this.clip();
    this.draw();
  }
  private clip(): void {
    this.planes = [];
    if (this.room && !this.within) { // od środka widać też sąsiednie pokoje i da się do nich przejść
      const { min, max } = this.room.box.clone().expandByScalar(.3 * this.metre);
      this.planes = [new Plane(new Vector3(1, 0, 0), -min.x), new Plane(new Vector3(-1, 0, 0), max.x), new Plane(new Vector3(0, 1, 0), -min.y),
        new Plane(new Vector3(0, -1, 0), max.y), new Plane(new Vector3(0, 0, 1), -min.z), new Plane(new Vector3(0, 0, -1), max.z)];
    }
    // promienie laserów zostają całe, choć pokój jest ucięty
    for (const m of [...this.meshes, ...this.dots, ...this.tracks]) m.material.clippingPlanes = this.planes;
    if (this.lasers) this.lasers.rig.clippingPlanes = this.planes;
  }

  private mode(within: boolean): void {
    this.within = within;
    this.keys.clear();
    this.controls.enabled = !within;
    this.camera.fov = within ? 65 : this.plan ? 10 : 32;
    this.camera.updateProjectionMatrix();
    this.canvas.style.touchAction = within ? "none" : "pan-y";
    this.clip();
  }
  private enter(eye: Vector3): void {
    if (!this.room) return;
    this.cut(1);
    const look = this.controls.target.clone().setY(eye.y);
    if (look.distanceTo(eye) < this.metre) look.x += this.metre;
    this.mode(true);
    this.aim(eye, look);
    this.ev.inside?.(true);
  }
  private leave(): void { this.mode(false); this.reset(); this.ev.inside?.(false); }

  private aim(eye: Vector3, look: Vector3): void {
    const d = look.clone().sub(eye).normalize();
    this.camera.position.copy(eye);
    this.yaw = Math.atan2(-d.x, -d.z);
    this.pitch = Math.asin(d.y);
    this.turn(0, 0);
  }
  private turn(yaw: number, pitch: number): void {
    this.yaw += yaw;
    this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch + pitch));
    this.camera.rotation.set(this.pitch, this.yaw, 0, "YXZ");
    this.draw();
  }
  /** Krok w metrach w układzie kamery; ściany nie zatrzymują. */
  private step(v: Vector3): void {
    this.moving++;
    this.camera.position.add(v.multiplyScalar(this.metre).applyQuaternion(this.camera.quaternion)).clampLength(0, this.radius);
    this.draw();
  }
  private run(): void {
    let before = performance.now();
    const tick = (now: number): void => {
      if (!this.keys.size || !this.within || !this.canvas.isConnected) { this.keys.clear(); return; }
      const v = new Vector3();
      for (const k of this.keys) v.add(new Vector3(...MOVES[k]));
      this.step(v.multiplyScalar(5 * cam.walk * Math.min(now - before, 100) / 1000)); // 5 m/s
      before = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  /** Miejsce dla oczu przy trafionym punkcie: nad podłogą albo przed ścianą. */
  private stand(hit: Intersection): Vector3 {
    const n = hit.face!.normal.clone();
    if (n.dot(this.camera.position.clone().sub(hit.point)) < 0) n.negate();
    const p = hit.point.clone();
    if (n.y > .6) p.y += EYE * this.metre;
    else p.addScaledVector(n, Math.min(STEP * this.metre, hit.distance / 2));
    return p;
  }
  private walk(e: MouseEvent): void { const hit = this.hitAt(e); if (hit) this.glide(this.stand(hit)); }
  /** Płynny przejazd kamery (i środka obrotu); bez animacji, gdy system prosi o ograniczenie ruchu. */
  private glide(to: Vector3, target?: Vector3): void {
    const turn = ++this.moving, from = this.camera.position.clone(), aim = this.controls.target.clone(), start = performance.now();
    const ms = matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : 380;
    const tick = (now: number): void => {
      if (turn !== this.moving) return;
      const k = Math.min(Math.max(now - start, 0) / ms, 1), s = 1 - (1 - k) ** 3;
      this.camera.position.lerpVectors(from, to, s);
      if (target) { this.controls.target.lerpVectors(aim, target, s); this.controls.update(); }
      this.draw();
      if (k < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  private fitBox(b: Box3): number {
    const c = b.getCenter(new Vector3()), right = new Vector3(0, 1, 0).cross(ABOVE).normalize(), up = ABOVE.clone().cross(right);
    const ty = Math.tan(this.camera.fov * Math.PI / 360), tx = ty * this.camera.aspect;
    let dist = 0;
    for (let i = 0; i < 8; i++) {
      const v = new Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).sub(c);
      dist = Math.max(dist, v.dot(ABOVE) + Math.max(Math.abs(v.dot(right)) / tx, Math.abs(v.dot(up)) / ty));
    }
    return dist * 1.05;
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
    this.scene.fog = this.room ? new Fog(col("--arc-stage"), 0, 1) : null;
    for (const m of this.meshes) {
      const part = m.userData.part as number;
      m.visible = this.live(m) && !(this.room && !part); // pokój bez kadłuba
      const side = this.room ? FrontSide : DoubleSide;
      if (m.material.side !== side) { m.material.side = side; m.material.needsUpdate = true; }
      const ghost = !!this.shown && !this.shown.has(part) && part !== this.hot;
      m.material.color.copy(tone[this.room && this.walls.has(part) ? "body" : this.tones[part]]);
      if (part === this.hot) m.material.color.lerp(ink, .45);
      // przy prześwietleniu pełne części rysują się po duchach (stąd też „transparent”), żeby kadłub ich nie rozmywał
      const xray = !!this.shown;
      if (m.material.transparent !== xray) { m.material.transparent = xray; m.material.needsUpdate = true; }
      m.material.opacity = ghost ? (this.room ? .12 : this.step3d.children.length ? .09 : this.big ? .035 : .06) : 1;
      m.material.depthWrite = !ghost;
      m.renderOrder = ghost ? 1 : 2;
    }
    if (this.lasers) {
      const { rig, beam, path } = this.lasers, ghost = !!this.shown;
      rig.color.copy(tone.body); beam.color.copy(tone.crit); this.lasers.dim.color.copy(tone.crit); this.lasers.hits.material.color.copy(ink); path.color.copy(tone.crit);
      path.opacity = this.within ? .05 : .13; // od środka tor otacza kamerę z każdej strony
      rig.side = this.room ? FrontSide : DoubleSide;
      rig.transparent = ghost; rig.opacity = ghost ? .12 : 1; rig.depthWrite = !ghost;
      rig.needsUpdate = true;
    }
    for (const p of this.dots) {
      const part = p.userData.part as number;
      p.visible = this.live(p) && !this.step3d.children.length && (part === this.hot || !!this.shown?.has(part) || !!this.room && !this.within && !this.shown && this.pins.has(part));
      p.material.color.copy(tone[this.tones[part]]);
      if (part === this.hot) p.material.color.lerp(ink, .45);
    }
    for (const o of this.step3d.children as Mesh<BufferGeometry, MeshBasicMaterial>[]) o.material.color.copy(tone[o.userData.tone as Tone]);
    for (const o of this.tracks) o.material.color.copy(tone[this.tones[o.userData.part as number]]);
    this.showTracks();
    this.draw();
  }

  private partAt(e: MouseEvent): number | null {
    const part = this.hitAt(e)?.object.userData.part as number | undefined;
    return part === undefined || this.room && this.walls.has(part) ? null : part; // ściany pokoju to tło
  }
  private hitAt(e: MouseEvent): Intersection | null {
    const r = this.canvas.getBoundingClientRect();
    const at = new Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2);
    const ray = new Raycaster();
    ray.setFromCamera(at, this.camera);
    // w trybie prześwietlenia liczą się tylko widoczne części
    const seen = this.meshes.filter(m => m.visible);
    const solid = seen.filter(m => !this.shown || this.shown.has(m.userData.part as number));
    const first = (l: Mesh[]) => ray.intersectObjects(l, false).find(h => !this.room || this.within || this.room.box.containsPoint(h.point));
    return first(solid) ?? (this.shown ? first(seen) : undefined) ?? null;
  }

  private clear(): void {
    for (const m of this.meshes) { m.geometry.dispose(); m.material.dispose(); }
    for (const p of this.dots) { p.geometry.dispose(); p.material.dispose(); }
    if (this.lasers) {
      for (const o of [...this.lasers.movers.flatMap(x => x.g.children as Mesh[]), ...this.lasers.paths]) o.geometry.dispose();
      this.lasers.rig.dispose(); this.lasers.beam.dispose(); this.lasers.dim.dispose(); this.lasers.path.dispose(); this.lasers.hits.geometry.dispose(); this.lasers.hits.material.dispose();
      this.lasers = null;
    }
    for (const o of this.tracks) { o.geometry.dispose(); o.material.dispose(); }
    this.motion = null; this.time = 0; this.plan = false; this.cover = [];
    this.showStep(null);
    this.meshes = []; this.dots = []; this.tracks = []; this.model.clear(); this.layers.clear();
    this.on = new Set(); this.shown = null; this.hot = null;
    this.room = null; this.moving++;
    this.mode(false);
    this.draw();
  }
  private resize(): void {
    const box = this.canvas.parentElement;
    if (!box || !box.clientWidth) return;
    this.renderer.setSize(box.clientWidth, box.clientHeight);
    this.camera.aspect = box.clientWidth / box.clientHeight;
    this.camera.updateProjectionMatrix();
    this.render();
  }
  private render(): void {
    // blisko trzeba ciąć bliżej kamery, z daleka dalej: inaczej dalekie ściany migoczą
    const c = this.camera, d = c.position.distanceTo(this.controls.target);
    if (this.room && this.scene.fog) { // im dalej, tym ciemniej: bez tekstur to jedyna wskazówka głębi
      const f = this.scene.fog as Fog, size = this.room.box.getSize(new Vector3()).length();
      f.near = this.within ? 0 : d - size * .4;
      f.far = this.within ? size : d + size * .75;
      if (this.plan) { const h = this.room.full.max.y - this.room.full.min.y; f.near = d - h / 2; f.far = d + h * .8; } // z góry jasne są szczyty, ciemna podłoga
    }
    c.near = this.within ? .1 * this.metre : Math.min(.01, Math.max(d * .03, .3 * this.metre));
    c.far = this.within ? 3 : 100;
    c.updateProjectionMatrix();
    this.renderer.render(this.scene, c);
  }
  private draw(): void {
    if (this.queued) return;
    this.queued = true;
    requestAnimationFrame(() => { this.queued = false; if (this.canvas.isConnected) this.render(); });
  }
}
