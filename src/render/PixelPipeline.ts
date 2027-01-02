import {
  BufferAttribute, BufferGeometry, Camera, type InstancedBufferGeometry, Color, DataTexture, DepthTexture, GLSL3, LinearFilter, LinearSRGBColorSpace,
  Matrix4, Mesh, NearestFilter, OrthographicCamera, Quaternion, RawShaderMaterial, Scene,
  UnsignedIntType, Vector2, Vector3, Vector4, WebGLRenderer, WebGLRenderTarget, type IUniform,
} from 'three';
import { hexToRgb, smoothstep, type Vec3 } from '../core/math';
import type { Light } from '../world/Sky';
import cfg from '../data/render.json';
import palette from '../data/palette.json';
import { createRain, FxLayer } from './Fx';
import { fitWindow, snapToSubject, snapToWorld, unsnapped, UP, VIEW, dot, type SnappedView, RIGHT } from './PixelGrid';
import { COMPOSITE_FRAG, FULLSCREEN_VERT, RESOLVE_FRAG } from './shaders/post';
import { SHADOW_FRAG, SHADOW_VERT, SURFACE_FRAG, SURFACE_VERT } from './shaders/surface';

/** `solid` casts its own shadow. `sprite` and `hero` need a twin in `spriteShadow`. */
export const LAYER = { solid: 0, sprite: 1, hero: 2, spriteShadow: 3 } as const;

export interface RenderOptions {
  snap: boolean;
  carryRemainder: boolean;
  dither: boolean;
  outlines: boolean;
  reflections: boolean;
  /** Lightning, muzzle flashes and blinking lamps. Off, they are left out or hold still. */
  flashes: boolean;
  /** Set from the weather every frame. */
  rain: number;
  wetness: number;
  mist: number;
}

export interface Lamp {
  position: Vec3;
  radius: number;
  color: string;
  /** Comes on once this share of the town's lamps is lit. Left out, it is always on. */
  from?: number;
}

/** How far a lamp that comes on at `from` has warmed up. */
export const lampLevel = (from: number | undefined, lamps: number): number => (from === undefined ? 1 : smoothstep(from, from + 0.2, lamps));

// Room for the full zoom-out plus a guard band for the sub-texel shift. Both sizes stay even so
// that the image centre falls on a texel corner.
const even = (n: number): number => 2 * Math.ceil(n / 2);
export const TARGET_WIDTH = even(cfg.baseWidth * 1.25) + cfg.guardTexels;
export const TARGET_HEIGHT = even(cfg.baseHeight * 1.25) + cfg.guardTexels;

/**
 * sun shadow -> world layer -> hero layer -> finish each layer -> rain and effects -> scale up.
 *
 * Zooming out shows more texels rather than resizing them, so the grid holds still during a zoom.
 */
export class PixelPipeline {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly shared: Record<string, IUniform>;
  readonly surfaceMaterial: RawShaderMaterial;
  readonly shadowMaterial: RawShaderMaterial;
  /** Same two, for InstancedMesh. */
  readonly instancedSurface: RawShaderMaterial;
  readonly instancedShadow: RawShaderMaterial;
  readonly fx: FxLayer;
  readonly options: RenderOptions = {
    snap: true, carryRemainder: true, dither: true, outlines: true, reflections: true, flashes: true, rain: 0.75, wetness: 1, mist: 0.6,
  };
  /** Camera placement used for the last frame, for tests. */
  lastView: SnappedView | null = null;

  private readonly camera: OrthographicCamera;
  private readonly sunCamera: OrthographicCamera;
  private readonly shadowTarget: WebGLRenderTarget;
  private readonly world: WebGLRenderTarget;
  private readonly hero: WebGLRenderTarget;
  private readonly worldDone: WebGLRenderTarget;
  private readonly heroDone: WebGLRenderTarget;
  private readonly overlayScene = new Scene();
  private readonly passScene = new Scene();
  private readonly passCamera = new Camera();
  private readonly passQuad: Mesh;
  private readonly resolve: RawShaderMaterial;
  private readonly composite: RawShaderMaterial;
  private readonly rain: Mesh;
  private readonly fades: Vector4[];
  private lamps: Lamp[] = [];
  private lampsLit = 1;
  private veil = 0;
  /** Short-lived lights, such as fires. They take the place of the furthest lamps. */
  glows: readonly Lamp[] = [];
  private plain = false;
  private shadowSize: number = cfg.shadowMapSize;
  private page = { cssWidth: 0, cssHeight: 0, devicePixelRatio: 1 };
  private output = { width: 1, height: 1, scale: 1, ratio: 1 };
  private shown = { focus: { x: 0, y: 0, z: 0 }, zoom: 1 };

  constructor(canvas: HTMLCanvasElement, puddles: DataTexture, puddleSpan: number) {
    this.renderer = new WebGLRenderer({ canvas, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = LinearSRGBColorSpace;
    this.renderer.autoClear = false;
    this.renderer.info.autoReset = false;

    const w = TARGET_WIDTH, h = TARGET_HEIGHT;
    const hw = w / cfg.pixelsPerMetre / 2, hh = h / cfg.pixelsPerMetre / 2;
    this.camera = new OrthographicCamera(-hw, hw, hh, -hh, cfg.near, cfg.far);
    this.camera.quaternion.copy(facing(VIEW, UP));
    const e = cfg.shadowExtentMetres / 2;
    this.sunCamera = new OrthographicCamera(-e, e, e, -e, 1, 160);
    this.sunCamera.layers.set(LAYER.solid);

    const layer = (): WebGLRenderTarget => {
      const t = new WebGLRenderTarget(w, h, { count: 2, minFilter: NearestFilter, magFilter: NearestFilter, generateMipmaps: false });
      t.depthTexture = depthTexture(w, h);
      return t;
    };
    const flat = (): WebGLRenderTarget =>
      new WebGLRenderTarget(w, h, { minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false, depthBuffer: false });
    this.world = layer();
    this.hero = layer();
    this.worldDone = flat();
    this.heroDone = flat();
    this.shadowTarget = new WebGLRenderTarget(cfg.shadowMapSize, cfg.shadowMapSize, { minFilter: NearestFilter, magFilter: NearestFilter });
    this.shadowTarget.depthTexture = depthTexture(cfg.shadowMapSize, cfg.shadowMapSize);

    const light = palette.lighting;
    const [sx, sy, sz] = light.toSun as [number, number, number];
    this.fades = Array.from({ length: cfg.maxFadedOccluders }, () => new Vector4(0, 1, 0, 0));
    this.shared = {
      uTime: { value: 0 },
      uTarget: { value: new Vector2(w, h) },
      uGridOffset: { value: [0, 0] },
      uGridTexel: { value: new Vector2() },
      uGridPhase: { value: new Vector2() },
      uFocus: { value: new Vector3() },
      uRain: { value: 0 },
      uWet: { value: 0 },
      uDither: { value: light.ditherWidth },
      uSunPower: { value: 1 },
      uLamps: { value: 1 },
      uWindows: { value: 1 },
      uWind: { value: 1 },
      uToSun: { value: new Vector3(sx, sy, sz).normalize() },
      uBands: { value: light.bands.map((b) => new Vector3(...(b as [number, number, number]))) },
      uShadowMatrix: { value: new Matrix4() },
      tShadow: { value: this.shadowTarget.depthTexture },
      uLampPos: { value: Array.from({ length: cfg.maxPointLights }, () => new Vector4()) },
      uLampColor: { value: Array.from({ length: cfg.maxPointLights }, () => new Vector3()) },
      uLampCount: { value: 0 },
      uFade: { value: this.fades },
      uHero: { value: new Vector4() },
      tPuddles: { value: puddles },
      uPuddleSpan: { value: puddleSpan },
      tDepth: { value: this.world.depthTexture },
      uOverHero: { value: false },
    };

    const raw = (vertexShader: string, fragmentShader: string, uniforms: Record<string, IUniform>): RawShaderMaterial =>
      new RawShaderMaterial({ glslVersion: GLSL3, vertexShader, fragmentShader, uniforms });
    this.surfaceMaterial = raw(SURFACE_VERT, SURFACE_FRAG, this.shared);
    this.shadowMaterial = raw(SHADOW_VERT, SHADOW_FRAG, {});
    this.instancedSurface = raw(SURFACE_VERT, SURFACE_FRAG, this.shared);
    this.instancedShadow = raw(SHADOW_VERT, SHADOW_FRAG, {});
    this.instancedSurface.defines = { INSTANCED: 1 };
    this.instancedShadow.defines = { INSTANCED: 1 };
    this.resolve = raw(FULLSCREEN_VERT, RESOLVE_FRAG, {
      ...this.shared,
      tColor: { value: null }, tData: { value: null }, tDepth: { value: null },
      tHero: { value: this.heroDone.texture }, tHeroDepth: { value: this.hero.depthTexture },
      uIsWorld: { value: true }, uOutline: { value: 1 }, uReflect: { value: 1 }, uMist: { value: 1 }, uVeil: { value: 0 },
      uSky: { value: new Vector3(...hexToRgb(light.sky)) }, uMistColor: { value: new Vector3(...hexToRgb(light.mist)) },
    });
    this.composite = raw(FULLSCREEN_VERT, COMPOSITE_FRAG, {
      tWorld: { value: this.worldDone.texture }, tWorldDepth: { value: this.world.depthTexture },
      tHero: { value: this.heroDone.texture }, tHeroDepth: { value: this.hero.depthTexture },
      uOutput: { value: new Vector2() }, uScale: { value: 1 },
      uWorldRemainder: { value: new Vector2() }, uHeroRemainder: { value: new Vector2() },
    });
    this.resolve.depthTest = this.resolve.depthWrite = this.composite.depthTest = this.composite.depthWrite = false;

    const triangle = new BufferGeometry();
    triangle.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.passQuad = new Mesh(triangle, this.resolve);
    this.passQuad.frustumCulled = false;
    this.passScene.add(this.passQuad);

    this.rain = createRain(this.shared);
    this.fx = new FxLayer(this.shared);
    this.overlayScene.add(this.fx.mesh, this.rain);
  }

  /** Gets every shader ready before the first frame, so that nothing stalls the first time it comes into view. */
  warm(): void {
    this.renderer.compile(this.scene, this.camera);
    this.renderer.compile(this.overlayScene, this.camera);
    for (const material of [this.resolve, this.composite]) {
      this.passQuad.material = material;
      this.renderer.compile(this.passScene, this.passCamera);
    }
  }

  resize(cssWidth: number, cssHeight: number, devicePixelRatio: number): void {
    this.page = { cssWidth, cssHeight, devicePixelRatio };
    const ratio = this.plain ? plainRatio(cssWidth, devicePixelRatio) : Math.min(devicePixelRatio, cfg.maxDevicePixelRatio);
    const width = Math.max(1, Math.round(cssWidth * ratio)), height = Math.max(1, Math.round(cssHeight * ratio));
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.output = { width, height, scale: fitWindow(width, height).scale, ratio };
  }

  /** Less work for slower graphics: no reflections, half the shadow detail and rain, one output pixel for each page pixel. */
  setDetail(plain: boolean): void {
    this.options.reflections = !plain;
    if (plain === this.plain) return;
    this.plain = plain;
    this.shadowSize = plain ? cfg.shadowMapSize / 2 : cfg.shadowMapSize;
    this.shadowTarget.setSize(this.shadowSize, this.shadowSize);
    (this.rain.geometry as InstancedBufferGeometry).instanceCount = plain ? cfg.rainDrops / 2 : cfg.rainDrops;
    const { cssWidth, cssHeight, devicePixelRatio } = this.page;
    if (cssWidth > 0) this.resize(cssWidth, cssHeight, devicePixelRatio);
  }

  /** The size of the picture on the page, in page pixels. */
  get size(): { width: number; height: number } {
    return { width: this.page.cssWidth, height: this.page.cssHeight };
  }

  /** Metres of picture from the middle of the page to its edges, zoomed out as it is now. */
  get reach(): { x: number; y: number } {
    const { width, height, scale } = this.output, metres = this.shown.zoom / (scale * cfg.pixelsPerMetre) / 2;
    return { x: width * metres, y: height * metres };
  }

  /** The place at a given height that a point on the page is over. */
  under(pageX: number, pageY: number, height: number): Vec3 {
    const { width, height: tall, scale, ratio } = this.output, { focus, zoom } = this.shown, metres = zoom / (scale * cfg.pixelsPerMetre);
    const a = (pageX * ratio - width / 2) * metres, b = (tall / 2 - pageY * ratio) * metres;
    const y = focus.y + UP.y * b, k = (height - y) / VIEW.y;
    return { x: focus.x + RIGHT.x * a + UP.x * b + VIEW.x * k, y: height, z: focus.z + RIGHT.z * a + UP.z * b + VIEW.z * k };
  }

  /** Where on the page a place in the world is drawn. The opposite of `under`. */
  over(at: Readonly<Vec3>): { x: number; y: number } {
    const { width, height: tall, scale, ratio } = this.output, { focus, zoom } = this.shown, texels = (scale * cfg.pixelsPerMetre) / zoom;
    const d = { x: at.x - focus.x, y: at.y - focus.y, z: at.z - focus.z }, along = (axis: Readonly<Vec3>): number => d.x * axis.x + d.y * axis.y + d.z * axis.z;
    return { x: (width / 2 + along(RIGHT) * texels) / ratio, y: (tall / 2 - along(UP) * texels) / ratio };
  }

  /** Something drawn over the finished world, along with the rain. */
  addOverlay(mesh: Mesh): void {
    mesh.renderOrder = -1;
    this.overlayScene.add(mesh);
  }

  /** Takes on the light of the hour and the weather. */
  light(l: Light): void {
    const u = this.shared, r = this.resolve.uniforms;
    (u['uToSun'] as IUniform<Vector3>).value.set(l.toSun.x, l.toSun.y, l.toSun.z);
    (u['uBands'] as IUniform<Vector3[]>).value.forEach((band, i) => band.set(...(l.bands[i] as [number, number, number])));
    set(u, 'uSunPower', l.power);
    set(u, 'uLamps', l.lamps);
    set(u, 'uWindows', l.windows);
    set(u, 'uWind', l.wind);
    (r['uSky'] as IUniform<Vector3>).value.set(...l.sky);
    (r['uMistColor'] as IUniform<Vector3>).value.set(...l.mist);
    this.veil = l.veil;
    this.lampsLit = l.lamps;
    this.fx.lamps = l.lamps;
    this.fx.windows = l.windows;
  }

  setLamps(lamps: Lamp[]): void {
    this.lamps = lamps;
  }

  /** Opacity per building currently hiding the player. */
  setFades(fades: ReadonlyMap<number, number>): void {
    let i = 0;
    for (const [id, opacity] of fades) {
      if (i >= this.fades.length) break;
      this.fades[i++]?.set(id, opacity, 0, 0);
    }
    for (; i < this.fades.length; i++) this.fades[i]?.set(0, 1, 0, 0);
  }

  render(focus: Readonly<Vec3>, subject: Readonly<Vec3>, zoom: number, time: number, subjectSize = 1): void {
    const o = this.options, u = this.shared;
    const worldView = o.snap ? snapToWorld(focus) : unsnapped(focus);
    const heroView = o.snap ? snapToSubject(focus, subject) : unsnapped(focus);
    this.lastView = worldView;
    this.shown = { focus: { ...focus }, zoom };
    set(u, 'uTime', time);
    set(u, 'uRain', o.rain);
    set(u, 'uWet', o.wetness);
    set(u, 'uDither', o.dither ? palette.lighting.ditherWidth : 0);
    (u['uFocus'] as IUniform<Vector3>).value.set(focus.x, focus.y, focus.z);
    this.pickLamps(focus);
    this.renderer.info.reset();

    this.drawShadows(focus);
    this.drawLayer(this.hero, heroView, [LAYER.hero]);
    this.finish(this.hero, this.heroDone, false);
    this.rain.visible = o.rain > 0;
    this.drawOverlay(this.hero, this.heroDone, true);

    const wx = (dot(subject, { x: Math.SQRT1_2, y: 0, z: -Math.SQRT1_2 }) * cfg.pixelsPerMetre) - worldView.texelX;
    const wy = dot(subject, UP) * cfg.pixelsPerMetre - worldView.texelY;
    const depth = dot(subject, VIEW) - dot(worldView.position, VIEW);
    (u['uHero'] as IUniform<Vector4>).value.set(wx + TARGET_WIDTH / 2, wy + TARGET_HEIGHT / 2 + 10, depth, subjectSize);
    this.drawLayer(this.world, worldView, [LAYER.solid, LAYER.sprite]);
    this.finish(this.world, this.worldDone, true);

    this.drawOverlay(this.world, this.worldDone, false);

    const c = this.composite.uniforms;
    const carry = o.carryRemainder ? 1 : 0;
    (c['uOutput'] as IUniform<Vector2>).value.set(this.output.width, this.output.height);
    set(c, 'uScale', this.output.scale / zoom);
    (c['uWorldRemainder'] as IUniform<Vector2>).value.set(worldView.remainderX * carry, worldView.remainderY * carry);
    (c['uHeroRemainder'] as IUniform<Vector2>).value.set(heroView.remainderX * carry, heroView.remainderY * carry);
    this.pass(this.composite, null);
  }

  /** Finished low-res world image, for the automated shimmer check. */
  readWorld(): { width: number; height: number; pixels: Uint8Array } {
    const pixels = new Uint8Array(TARGET_WIDTH * TARGET_HEIGHT * 4);
    this.renderer.readRenderTargetPixels(this.worldDone, 0, 0, TARGET_WIDTH, TARGET_HEIGHT, pixels);
    return { width: TARGET_WIDTH, height: TARGET_HEIGHT, pixels };
  }

  private drawLayer(target: WebGLRenderTarget, view: SnappedView, layers: number[]): void {
    this.camera.position.set(view.position.x, view.position.y, view.position.z);
    this.camera.layers.disableAll();
    for (const l of layers) this.camera.layers.enable(l);
    this.camera.updateMatrixWorld();
    set(this.shared, 'uGridOffset', [view.texelX, view.texelY]);
    (this.shared['uGridTexel'] as IUniform<Vector2>).value.set(view.texelX, view.texelY);
    (this.shared['uGridPhase'] as IUniform<Vector2>).value.set(view.phaseX, view.phaseY);
    this.renderer.setRenderTarget(target);
    this.renderer.setClearColor(CLEAR, 0);
    this.renderer.clear(true, true, false);
    this.renderer.render(this.scene, this.camera);
  }

  /** Rain and effects over one finished layer, hidden where that layer is nearer. */
  private drawOverlay(layer: WebGLRenderTarget, target: WebGLRenderTarget, overHero: boolean): void {
    set(this.shared, 'tDepth', layer.depthTexture);
    set(this.shared, 'uOverHero', overHero);
    this.camera.layers.enable(LAYER.solid);
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.overlayScene, this.camera);
  }

  private drawShadows(focus: Readonly<Vec3>): void {
    const toSun = (this.shared['uToSun'] as IUniform<Vector3>).value;
    const q = facing({ x: -toSun.x, y: -toSun.y, z: -toSun.z }, { x: 0, y: 1, z: 0 });
    // Move in whole shadow texels, or shadow edges would crawl as the camera moves.
    const texel = cfg.shadowExtentMetres / this.shadowSize;
    const local = new Vector3(focus.x, 0, focus.z).applyQuaternion(q.clone().invert());
    local.x = (Math.round(local.x / texel) + 0.0131) * texel;
    local.y = (Math.round(local.y / texel) + 0.0173) * texel;
    local.z = Math.round(local.z);
    this.sunCamera.quaternion.copy(q);
    this.sunCamera.position.copy(local.applyQuaternion(q)).addScaledVector(toSun, 80);
    this.sunCamera.updateMatrixWorld();
    (this.shared['uShadowMatrix'] as IUniform<Matrix4>).value
      .multiplyMatrices(this.sunCamera.projectionMatrix, this.sunCamera.matrixWorldInverse);

    this.renderer.setRenderTarget(this.shadowTarget);
    this.renderer.clear(true, true, false);
    this.scene.overrideMaterial = this.shadowMaterial;
    this.sunCamera.layers.set(LAYER.solid);
    this.renderer.render(this.scene, this.sunCamera);
    this.scene.overrideMaterial = null;
    this.sunCamera.layers.set(LAYER.spriteShadow);
    this.renderer.render(this.scene, this.sunCamera);
  }

  private finish(from: WebGLRenderTarget, to: WebGLRenderTarget, isWorld: boolean): void {
    const u = this.resolve.uniforms, o = this.options;
    set(u, 'tColor', from.textures[0]);
    set(u, 'tData', from.textures[1]);
    set(u, 'tDepth', from.depthTexture);
    // The hero pass writes the texture the world pass reads, so it must not be bound here.
    set(u, 'tHero', isWorld ? this.heroDone.texture : null);
    set(u, 'uIsWorld', isWorld);
    set(u, 'uOutline', o.outlines ? 1 : 0);
    set(u, 'uReflect', o.reflections ? 1 : 0);
    set(u, 'uMist', o.mist);
    set(u, 'uVeil', o.mist > 0 ? this.veil : 0);
    this.pass(this.resolve, to);
  }

  private pass(material: RawShaderMaterial, target: WebGLRenderTarget | null): void {
    this.passQuad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.passScene, this.passCamera);
  }

  /** Only the nearest few lamps are real lights. The rest are halos. */
  private pickLamps(focus: Readonly<Vec3>): void {
    const near = [...this.glows, ...this.lamps]
      .map((lamp, i) => ({ lamp, level: lampLevel(lamp.from, this.lampsLit), d: Math.hypot(lamp.position.x - focus.x, lamp.position.z - focus.z) - (i < this.glows.length ? 12 : 0) }))
      .filter(({ lamp, level, d }) => level > 0 && d < LAMP_REACH + lamp.radius)
      .sort((a, b) => a.d - b.d)
      .slice(0, cfg.maxPointLights);
    const pos = (this.shared['uLampPos'] as IUniform<Vector4[]>).value;
    const color = (this.shared['uLampColor'] as IUniform<Vector3[]>).value;
    near.forEach(({ lamp, level }, i) => {
      pos[i]?.set(lamp.position.x, lamp.position.y, lamp.position.z, lamp.radius);
      color[i]?.set(...hexToRgb(lamp.color)).multiplyScalar(level);
    });
    set(this.shared, 'uLampCount', near.length);
  }
}

/**
 * Output pixels for each page pixel with light graphics: one, or more on a small page, where that is
 * still little work. Always a whole share of the screen's own pixels, so that none comes out wider.
 */
export function plainRatio(cssWidth: number, devicePixelRatio: number): number {
  const most = Math.max(1, cfg.plainWidth / cssWidth);
  return Math.max(1, devicePixelRatio / Math.ceil(devicePixelRatio / most - 1e-6));
}

/** Further than this from the middle of the view a lamp lights nothing on screen. */
const LAMP_REACH = 34;
const CLEAR = new Color(...hexToRgb(palette.lighting.void));

function set(uniforms: Record<string, IUniform>, name: string, value: unknown): void {
  const u = uniforms[name];
  if (!u) throw new Error(`No uniform "${name}"`);
  u.value = value;
}

function depthTexture(w: number, h: number): DepthTexture {
  const d = new DepthTexture(w, h, UnsignedIntType);
  d.minFilter = d.magFilter = NearestFilter;
  return d;
}

/** Rotation for a camera looking along `view`. */
function facing(view: Readonly<Vec3>, up: Readonly<Vec3>): Quaternion {
  const m = new Matrix4().lookAt(new Vector3(), new Vector3(view.x, view.y, view.z), new Vector3(up.x, up.y, up.z));
  return new Quaternion().setFromRotationMatrix(m);
}
