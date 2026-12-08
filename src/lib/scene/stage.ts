// The 3D stage. Pages talk to it only through setMaterial(), setTide(), setUnsew() and setCut(); the lab drives it with
// a picker and a slider, the scroll story with the scroll position.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { exampleDress } from '../garment/example-dress.ts';
import { type Placement, markerOutlines } from '../garment/marker.ts';
import { buildFlat, buildGarment, buildMarker } from '../garment/mesh.ts';
import { type Panel, flattenPanel } from '../garment/pattern.ts';
import { READY, UNDYED, materialBySlug } from '../materials/catalogue.ts';
import { type GarmentMaterial, type SharedUniforms, createGarmentMaterial } from '../materials/library.ts';
import { SHADERS } from '../materials/shaders.ts';

/** A cutting marker for the stage's garment (from nestPieces(), which pages run at build time). */
export interface MarkerLayout {
  width: number;
  length: number;
  placements: Placement[];
}

export interface StageOptions {
  reducedMotion?: boolean;
  /** Slowly turn the dress when nobody is touching it. */
  autoTurn?: boolean;
  /** Called when the reader taps the dress, with the point (on the sewn dress) the dye should spread from. */
  onTap?: (origin: THREE.Vector3) => void;
  initialMaterial?: string;
  /** Start sewn (0) or laid flat (1), without animating there. */
  initialUnsew?: number;
  /** The cloth the pieces are cut from; without it setCut() does nothing. */
  marker?: MarkerLayout;
  /** Start at this point of the cutting (see setCut()), without animating there. */
  initialCut?: number;
}

/** Where the dye starts when a material is picked from the list: the front waist. */
export const DEFAULT_ORIGIN = new THREE.Vector3(0, 1.03, 0.1);

const LAYOUT_CENTRE_Y = 0.95;
const SEWN_BOX = { width: 0.68, height: 1.16 };
const SEWN_MARGIN = 1.18;
/** Lowest hem point and highest strap point of the sewn dress, in metres. */
const HEM_Y = 0.4;
const TOP_Y = 1.51;
/**
 * The tide (scroll-driven dye) grows from a point far below the hem, so its front is a nearly flat line rising up the
 * dress rather than a sphere. TIDE_JITTER covers the ragged edge (the noise in FRAGMENT_DYE).
 */
const TIDE_RADIUS = 6;
const TIDE_ORIGIN = new THREE.Vector3(0, HEM_Y - TIDE_RADIUS, 0);
const TIDE_JITTER = 0.06;
/** The tide's wet edge glows less than a tap's, so it reads as dye soaking in. */
const TIDE_EDGE = 0.15;
const DYE_SECONDS = 2.2;
const DYE_MAX_RADIUS = 1.5;
const AUTO_TURN_SPEED = 0.18;
/**
 * The cutting, as setCut() goes from 1 to 0: chalk traces round the pieces from 1 down to CHALK_DONE; then the offcut
 * darkens round the pieces (down to WASTE_SHOWN) so the waste shows; then from LIFT_FROM down to 0 the pieces lift off
 * one by one and travel to the pattern layout, leaving the offcut behind.
 */
const CHALK_DONE = 0.64;
const WASTE_SHOWN = 0.56;
const LIFT_FROM = 0.42;
const OFFCUT_SHADE = 0.22;
const CHALK = '#4f74c8';
const CHALK_WIDTH = 0.005;
const SELVEDGE_WIDTH = 0.012;

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};
const seconds = () => performance.now() / 1000;
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Returns null when WebGL isn't available, so the page can show its fallback. */
export function createStage(canvas: HTMLCanvasElement, options: StageOptions = {}): Stage | null {
  try {
    return new Stage(canvas, options);
  } catch (err) {
    console.warn('Unsewn: WebGL is not available', err);
    return null;
  }
}

export class Stage {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.05, 50);
  private dress = new THREE.Group();
  private geometry: THREE.BufferGeometry;
  private panels: Panel[];
  private meshes: [THREE.Mesh, THREE.Mesh];
  private floor: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private shared: SharedUniforms = { uTime: { value: 0 }, uUnsew: { value: 0 }, uCut: { value: 0 } };
  private cloth: {
    group: THREE.Group;
    fades: THREE.Material[];
    trace: THREE.IUniform<number>;
    backing: THREE.Mesh;
    silk: THREE.MeshPhysicalMaterial;
    silkColour: THREE.Color;
  } | null = null;
  private cutTarget = 0;
  private cutNow = 0;
  private pool = new Map<string, GarmentMaterial>();
  private current: GarmentMaterial;
  private transition: { to: GarmentMaterial; start: number } | null = null;
  private tide: GarmentMaterial | null = null;
  private perRow = 0;
  private insets = { top: 0, bottom: 0 };
  private layoutSize = { width: 1, height: 1 };
  private unsewTarget = 0;
  private yaw = 0.5;
  private yawVelocity = 0;
  private lastInteraction = -Infinity;
  private pointer: { id: number; x: number; y: number; startX: number; startY: number; time: number } | null = null;
  private raycaster = new THREE.Raycaster();
  private running = false;
  private visible = true;
  private frame = 0;
  private lastFrame = performance.now();
  private frameTimes: number[] = [];
  private resizeObserver: ResizeObserver;
  private intersectionObserver: IntersectionObserver;
  private options: StageOptions;

  constructor(private canvas: HTMLCanvasElement, options: StageOptions) {
    this.options = options;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.85;
    pmrem.dispose();

    const key = new THREE.DirectionalLight('#fff1e0', 1.6);
    key.position.set(2, 3, 3);
    const rim = new THREE.DirectionalLight('#cfe0ff', 1.4);
    rim.position.set(-3, 2, -2.5);
    this.scene.add(key, rim);

    // The garment: one geometry, two meshes (the current material, and the incoming one during a dye transition).
    this.panels = exampleDress().map(flattenPanel);
    const g = buildGarment(this.panels);
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(g.position, 3));
    this.geometry.setAttribute('normal', new THREE.BufferAttribute(g.normal, 3));
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(g.uv, 2));
    this.geometry.setAttribute('aSeam', new THREE.BufferAttribute(g.seam, 1));
    this.geometry.setAttribute('aCentre', new THREE.BufferAttribute(g.centre, 3));
    this.geometry.setAttribute('aOut', new THREE.BufferAttribute(g.out, 3));
    this.geometry.setAttribute('aTurn', new THREE.BufferAttribute(g.turn, 4));
    this.geometry.setAttribute('aOrder', new THREE.BufferAttribute(g.order, 1));
    this.geometry.setIndex(new THREE.BufferAttribute(g.index, 1));
    this.updateLayout(10);
    if (options.marker) {
      this.geometry.setAttribute('aMarker', new THREE.BufferAttribute(buildMarker(this.panels, options.marker.placements, LAYOUT_CENTRE_Y), 4));
      this.cloth = this.buildCloth(options.marker);
      this.scene.add(this.cloth.group);
      this.cutTarget = this.cutNow = Math.min(Math.max(options.initialCut ?? 0, 0), 1);
    }

    this.current = this.materialFor(options.initialMaterial ?? READY[0].slug);
    if (options.initialUnsew !== undefined) {
      this.unsewTarget = Math.min(Math.max(options.initialUnsew, 0), 1);
      this.shared.uUnsew.value = this.unsewTarget;
    }
    this.meshes = [new THREE.Mesh(this.geometry, this.current.material), new THREE.Mesh(this.geometry)];
    for (const m of this.meshes) m.frustumCulled = false; // the shader moves vertices well outside the sewn bounds
    this.meshes[1].visible = false;
    this.meshes[1].renderOrder = 1;
    this.dress.add(...this.meshes);
    this.scene.add(this.dress);

    this.floor = new THREE.Mesh(
      new THREE.PlaneGeometry(1.4, 1.4),
      new THREE.MeshBasicMaterial({ map: floorTexture(cssColor('--site-stage-floor', '#3a3540')), transparent: true, depthWrite: false }),
    );
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.position.y = 0.34;
    this.scene.add(this.floor);

    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('pointercancel', this.onPointerUp);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.canvas);
    this.intersectionObserver = new IntersectionObserver(([e]) => {
      this.visible = e.isIntersecting;
      this.updateRunning();
    });
    this.intersectionObserver.observe(this.canvas);
    document.addEventListener('visibilitychange', this.updateRunning);

    this.resize();
    this.updateRunning();
    void this.warmUp();
  }

  get materialSlug(): string {
    return this.transition?.to.slug ?? this.current.slug;
  }

  /** Dye the dress in a new material, spreading from `origin` (a point on the sewn dress). */
  setMaterial(slug: string, origin: THREE.Vector3 = DEFAULT_ORIGIN): void {
    this.clearTide();
    if (slug === this.materialSlug) return;
    if (this.transition) this.finishTransition();
    const next = this.materialFor(slug);
    next.dye.uEdge.value.set(materialBySlug(slug)!.edge);

    if (this.options.reducedMotion) {
      this.current = next;
      next.dye.uSign.value = 0;
      this.meshes[0].material = next.material;
      return;
    }
    for (const m of [this.current, next]) {
      m.dye.uOrigin.value.copy(origin);
      m.dye.uRadius.value = 0;
    }
    this.current.dye.uSign.value = -1;
    next.dye.uSign.value = 1;
    this.meshes[1].material = next.material;
    this.meshes[1].visible = true;
    this.transition = { to: next, start: seconds() };
  }

  /**
   * Dye rising from the hem, held at `level` (0 = none, 1 = all the way up) rather than animated, so a page can drive
   * it from the scroll position. The current material stays underneath; setMaterial() ends the tide.
   */
  setTide(slug: string, level: number): void {
    if (this.transition) this.finishTransition();
    const top = this.materialFor(slug);
    const l = Math.min(Math.max(level, 0), 1);
    if (top === this.current || l <= 0) {
      this.clearTide();
      return;
    }
    if (this.tide !== top) {
      this.clearTide();
      this.tide = top;
      top.dye.uEdge.value.set(materialBySlug(slug)!.edge).multiplyScalar(TIDE_EDGE);
      for (const m of [this.current, top]) m.dye.uOrigin.value.copy(TIDE_ORIGIN);
      this.current.dye.uSign.value = -1;
      top.dye.uSign.value = 1;
      this.meshes[1].material = top.material;
      this.meshes[1].visible = true;
    }
    const r = TIDE_RADIUS - TIDE_JITTER + l * (TOP_Y - HEM_Y + 2 * TIDE_JITTER);
    this.current.dye.uRadius.value = r;
    top.dye.uRadius.value = r;
  }

  /** How tall the sewn dress is on screen, in CSS pixels: scrolling this far raises a tide from hem to top. */
  garmentHeightPx(): number {
    const d = this.distanceFor(SEWN_BOX.width, SEWN_BOX.height, SEWN_MARGIN);
    const t = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    return ((TOP_Y - HEM_Y) * this.canvas.clientHeight) / (2 * d * t);
  }

  /** 0 = sewn, 1 = laid flat as the pattern. */
  setUnsew(value: number): void {
    this.unsewTarget = Math.min(Math.max(value, 0), 1);
  }

  /**
   * The cutting, before the pattern (only with unsew at 1): 1 = one length of cloth, 0 = the pieces cut out and laid
   * out as the pattern. Chalk marks the pieces first, then they lift off the cloth.
   */
  setCut(value: number): void {
    this.cutTarget = Math.min(Math.max(value, 0), 1);
  }

  dispose(): void {
    this.running = false;
    cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect();
    this.intersectionObserver.disconnect();
    document.removeEventListener('visibilitychange', this.updateRunning);
    this.geometry.dispose();
    for (const m of this.pool.values()) m.material.dispose();
    this.cloth?.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    for (const m of this.cloth?.fades ?? []) m.dispose();
    this.renderer.dispose();
  }

  private materialFor(slug: string): GarmentMaterial {
    let m = this.pool.get(slug);
    if (!m) {
      m = createGarmentMaterial(slug, this.shared);
      this.pool.set(slug, m);
    }
    return m;
  }

  /** Compile every ready material up front, so the first switch to each doesn't stutter. */
  private async warmUp() {
    const warm = new THREE.Scene();
    for (const entry of [...READY, UNDYED]) warm.add(new THREE.Mesh(this.geometry, this.materialFor(entry.slug).material));
    for (const o of warm.children) o.frustumCulled = false;
    try {
      await this.renderer.compileAsync(warm, this.camera, this.scene);
    } catch {
      // Compiling early is only an optimisation.
    }
  }

  /**
   * The cloth the pieces are cut from: a length of undyed silk with a hole where each piece is (the pieces sit in the
   * holes until they lift off), its two selvedges, and a chalk line round every piece, drawn left to right.
   */
  private buildCloth(m: MarkerLayout) {
    const outlines = markerOutlines(this.panels, m.placements);
    const [hw, hl] = [m.width / 2, m.length / 2];
    const v = (x: number, y: number) => new THREE.Vector2(x, y);
    const shape = new THREE.Shape([v(-hw, -hl), v(hw, -hl), v(hw, hl), v(-hw, hl)]);
    for (const o of outlines) shape.holes.push(new THREE.Path(o.map(([x, y]) => v(x, y))));

    const silk = new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, transparent: true });
    silk.setValues(SHADERS[UNDYED.slug].physical as THREE.MeshPhysicalMaterialParameters);
    const selvedge = new THREE.MeshStandardMaterial({ color: '#9a8e78', roughness: 0.7, transparent: true, side: THREE.DoubleSide });

    // Chalk: a thin strip just outside each piece's edge. aTrace says how far along the drawing each bit is (0 to 1).
    const trace = { value: 0 };
    const chalk = new THREE.MeshBasicMaterial({ color: CHALK, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    chalk.onBeforeCompile = (shader) => {
      shader.uniforms.uTrace = trace;
      shader.vertexShader = 'attribute float aTrace;\nvarying float vTrace;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvTrace = aTrace;');
      shader.fragmentShader = 'uniform float uTrace;\nvarying float vTrace;\n' + shader.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vTrace > uTrace) discard;');
    };
    chalk.customProgramCacheKey = () => 'unsewn:chalk';
    const pos: number[] = [];
    const along: number[] = [];
    const index: number[] = [];
    const leftToRight = outlines.map((_, i) => i).sort((a, b) => m.placements[a].x - m.placements[b].x);
    leftToRight.forEach((pi, rank) => {
      const o = outlines[pi];
      let signed = 0;
      let perimeter = 0;
      o.forEach(([x0, y0], i) => {
        const [x1, y1] = o[(i + 1) % o.length];
        signed += x0 * y1 - x1 * y0;
        perimeter += Math.hypot(x1 - x0, y1 - y0);
      });
      const out = signed > 0 ? 1 : -1;
      let run = 0;
      o.forEach(([x0, y0], i) => {
        const [x1, y1] = o[(i + 1) % o.length];
        const len = Math.hypot(x1 - x0, y1 - y0) || 1;
        const [nx, ny] = [((y1 - y0) / len) * out * CHALK_WIDTH, (-(x1 - x0) / len) * out * CHALK_WIDTH];
        const base = pos.length / 3;
        pos.push(x0, y0, 0, x1, y1, 0, x0 + nx, y0 + ny, 0, x1 + nx, y1 + ny, 0);
        const [t0, t1] = [(rank + run / perimeter) / outlines.length, (rank + (run + len) / perimeter) / outlines.length];
        along.push(t0, t1, t0, t1);
        index.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
        run += len;
      });
    });
    const chalkGeometry = new THREE.BufferGeometry();
    chalkGeometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    chalkGeometry.setAttribute('aTrace', new THREE.Float32BufferAttribute(along, 1));
    chalkGeometry.setIndex(index);

    const group = new THREE.Group();
    const cloth = new THREE.Mesh(new THREE.ShapeGeometry(shape), silk);
    const chalkLines = new THREE.Mesh(chalkGeometry, chalk);
    chalkLines.position.z = 0.0006;
    chalkLines.renderOrder = 2;
    // Until the first piece lifts, a whole backing hides the hairline cracks where the pieces meet their holes.
    const backing = new THREE.Mesh(new THREE.PlaneGeometry(m.width, m.length), silk);
    backing.position.z = -0.002;
    group.add(cloth, chalkLines, backing);
    for (const side of [-1, 1]) {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(SELVEDGE_WIDTH, m.length), selvedge);
      strip.position.set(side * (hw - SELVEDGE_WIDTH / 2), 0, 0.0003);
      group.add(strip);
    }
    group.position.y = LAYOUT_CENTRE_Y;
    group.visible = false;
    return { group, fades: [silk, selvedge, chalk], trace, backing, silk, silkColour: silk.color.clone() };
  }

  private clearTide() {
    if (!this.tide) return;
    this.current.dye.uSign.value = 0;
    this.tide.dye.uSign.value = 0;
    this.meshes[1].visible = false;
    this.tide = null;
  }

  private finishTransition() {
    if (!this.transition) return;
    const next = this.transition.to;
    this.current.dye.uSign.value = 0;
    next.dye.uSign.value = 0;
    this.meshes[0].material = next.material;
    this.meshes[1].visible = false;
    this.current = next;
    this.transition = null;
  }

  private updateLayout(perRow: number) {
    if (perRow === this.perRow) return;
    this.perRow = perRow;
    const f = buildFlat(this.panels, perRow, LAYOUT_CENTRE_Y);
    this.geometry.setAttribute('aFlat', new THREE.BufferAttribute(f.flat, 3));
    this.geometry.setAttribute('aFlatCentre', new THREE.BufferAttribute(f.flatCentre, 3));
    this.layoutSize = { width: f.width, height: f.height };
  }

  /**
   * Keep the top and bottom fractions of the canvas clear (for a header or text laid over it): the garment is framed
   * in the space between.
   */
  setInsets(top: number, bottom: number): void {
    this.insets = { top: Math.min(Math.max(top, 0), 0.4), bottom: Math.min(Math.max(bottom, 0), 0.6) };
    this.resize();
  }

  private get usable() {
    return 1 - this.insets.top - this.insets.bottom;
  }

  private resize() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Shift the picture so the framed area is centred in the space between the insets.
    const shift = ((this.insets.bottom - this.insets.top) * h) / 2;
    if (shift !== 0) this.camera.setViewOffset(w, h, 0, shift, w, h);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    this.updateLayout(w / (h * this.usable) < 1.1 ? 5 : 10);
    if (!this.running) this.render(0);
  }

  /** Camera distance that fits a box of this size, with a margin, in the space between the insets. */
  private distanceFor(width: number, height: number, margin: number) {
    const t = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.usable;
    const usableAspect = this.camera.aspect / this.usable;
    return Math.max(height / 2 / t, width / 2 / (t * usableAspect)) * margin;
  }

  private updateRunning = () => {
    const shouldRun = this.visible && document.visibilityState === 'visible';
    if (shouldRun && !this.running) {
      this.running = true;
      this.lastFrame = performance.now();
      this.frame = requestAnimationFrame(this.tick);
    } else if (!shouldRun) {
      this.running = false;
      cancelAnimationFrame(this.frame);
    }
  };

  private tick = () => {
    if (!this.running) return;
    const t = performance.now();
    const dt = Math.min((t - this.lastFrame) / 1000, 0.1);
    this.lastFrame = t;
    this.render(dt);
    this.watchFrameRate(dt);
    this.frame = requestAnimationFrame(this.tick);
  };

  private render(dt: number) {
    const now = seconds();
    const reduced = this.options.reducedMotion;
    if (!reduced) this.shared.uTime.value += dt;

    // Unsew eases toward its target so slider and scroll jumps look smooth.
    const u = this.shared.uUnsew;
    u.value += (this.unsewTarget - u.value) * (reduced ? 1 : 1 - Math.exp(-dt * 8));
    if (Math.abs(this.unsewTarget - u.value) < 1e-4) u.value = this.unsewTarget;
    const flatness = smoothstep(0.05, 0.85, u.value);

    // The cutting eases the same way.
    this.cutNow += (this.cutTarget - this.cutNow) * (reduced ? 1 : 1 - Math.exp(-dt * 8));
    if (Math.abs(this.cutTarget - this.cutNow) < 1e-4) this.cutNow = this.cutTarget;
    const cut = this.cloth ? this.cutNow : 0;
    this.shared.uCut.value = Math.min(cut / LIFT_FROM, 1);
    if (this.cloth) {
      this.cloth.trace.value = 1 - smoothstep(CHALK_DONE, 0.97, cut);
      // The offcut stays while the pieces lift off, then drops back and fades as the last ones reach the pattern.
      const shown = smoothstep(0.02, 0.2, cut);
      this.cloth.group.visible = shown > 0.001;
      this.cloth.backing.visible = cut > LIFT_FROM;
      const waste = 1 - smoothstep(WASTE_SHOWN, CHALK_DONE - 0.02, cut);
      this.cloth.silk.color.copy(this.cloth.silkColour).multiplyScalar(1 - (1 - OFFCUT_SHADE) * waste);
      for (const m of this.cloth.fades) m.opacity = shown;
      this.cloth.group.position.z = -0.003 - (1 - smoothstep(0, 0.3, cut)) * 0.5;
    }
    const onCloth = smoothstep(0.08, 0.4, cut);

    // Turntable: drag momentum, then a slow idle turn. Laid flat, the dress always faces front.
    if (!this.pointer) {
      this.yaw += this.yawVelocity;
      this.yawVelocity *= 0.92;
      // Only once sewn, so pieces come together facing the viewer.
      const idle = now - this.lastInteraction > 3 && u.value < 0.02;
      if (this.options.autoTurn && !reduced && idle) this.yaw += AUTO_TURN_SPEED * dt;
    }
    this.yaw = wrapAngle(this.yaw);
    this.dress.rotation.y = this.yaw * (1 - smoothstep(0.02, 0.45, u.value));
    this.dress.position.y = reduced ? 0 : Math.sin(now * 1.1) * 0.006 * (1 - flatness);
    this.floor.material.opacity = 1 - flatness;

    // Camera: frame the sewn dress, or the whole pattern layout.
    const dSewn = this.distanceFor(SEWN_BOX.width, SEWN_BOX.height, SEWN_MARGIN);
    const dFlat = this.distanceFor(this.layoutSize.width, this.layoutSize.height, 1.16);
    const dCloth = this.options.marker ? this.distanceFor(this.options.marker.width, this.options.marker.length, 1.12) : dFlat;
    const d = THREE.MathUtils.lerp(THREE.MathUtils.lerp(dSewn, dFlat, flatness), dCloth, onCloth);
    this.camera.position.set(0, LAYOUT_CENTRE_Y + 0.04 * (1 - flatness), d);
    this.camera.lookAt(0, LAYOUT_CENTRE_Y, 0);

    if (this.transition) {
      const p = Math.min((now - this.transition.start) / DYE_SECONDS, 1);
      // Slow start so you see where it begins, then it soaks through.
      const r = p * p * (3 - 2 * p) * DYE_MAX_RADIUS;
      this.current.dye.uRadius.value = r;
      this.transition.to.dye.uRadius.value = r;
      if (p >= 1) this.finishTransition();
    }

    this.renderer.render(this.scene, this.camera);
  }

  /** Drop to 1× pixels if the last couple of seconds averaged under ~40 fps. */
  private watchFrameRate(dt: number) {
    if (this.renderer.getPixelRatio() <= 1) return;
    this.frameTimes.push(dt);
    if (this.frameTimes.length < 120) return;
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
    this.frameTimes = [];
    if (avg > 1 / 40) {
      this.renderer.setPixelRatio(1);
      this.resize();
    }
  }

  private onPointerDown = (e: PointerEvent) => {
    this.pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, time: performance.now() };
    this.yawVelocity = 0;
    this.lastInteraction = seconds();
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.pointer || e.pointerId !== this.pointer.id) return;
    const dx = e.clientX - this.pointer.x;
    this.pointer.x = e.clientX;
    this.pointer.y = e.clientY;
    if (Math.abs(e.clientX - this.pointer.startX) > 6) {
      this.yaw += dx * 0.01;
      this.yawVelocity = dx * 0.01;
    }
    this.lastInteraction = seconds();
  };

  private onPointerUp = (e: PointerEvent) => {
    const p = this.pointer;
    this.pointer = null;
    if (!p || e.pointerId !== p.id || e.type === 'pointercancel') return;
    const moved = Math.hypot(e.clientX - p.startX, e.clientY - p.startY);
    if (moved < 8 && performance.now() - p.time < 500) this.tap(e);
  };

  private tap(e: PointerEvent) {
    if (!this.options.onTap) return;
    // Laid flat, the pieces have moved away from the sewn geometry the raycaster sees, so dye from the waist.
    if (this.shared.uUnsew.value > 0.05) {
      this.options.onTap(DEFAULT_ORIGIN.clone());
      return;
    }
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = this.raycaster.intersectObject(this.meshes[0], false)[0];
    if (hit) this.options.onTap(this.dress.worldToLocal(hit.point.clone()));
  }
}

/** Read a colour token from CSS, so the 3D scene follows tokens.json. */
function cssColor(name: string, fallback: string): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

function floorTexture(colour: string): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, colour);
  g.addColorStop(1, 'transparent');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
