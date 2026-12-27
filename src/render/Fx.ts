import {
  BufferAttribute, CustomBlending, DynamicDrawUsage, GLSL3, InstancedBufferAttribute, InstancedBufferGeometry,
  Mesh, OneFactor, OneMinusSrcAlphaFactor, RawShaderMaterial, type IUniform,
} from 'three';
import { hexToRgb, smoothstep, type Vec3 } from '../core/math';
import { Rng } from '../core/Rng';
import cfg from '../data/render.json';
import { FX_FRAG, FX_VERT, RAIN_FRAG, RAIN_VERT } from './shaders/post';

const quad = (): InstancedBufferGeometry => {
  const g = new InstancedBufferGeometry();
  g.setAttribute('aCorner', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2));
  g.setIndex([0, 1, 3, 0, 3, 2]);
  return g;
};
const overlay = (vertexShader: string, fragmentShader: string, uniforms: Record<string, IUniform>): RawShaderMaterial =>
  new RawShaderMaterial({
    glslVersion: GLSL3, vertexShader, fragmentShader, uniforms, side: 2,
    depthTest: false, depthWrite: false, transparent: true,
    blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
  });

export function createRain(shared: Record<string, IUniform>): Mesh {
  const g = quad();
  const rng = new Rng(9091);
  const seeds = new Float32Array(cfg.rainDrops * 4).map(() => rng.next());
  g.setAttribute('iSeed', new InstancedBufferAttribute(seeds, 4));
  g.instanceCount = cfg.rainDrops;
  const mesh = new Mesh(g, overlay(RAIN_VERT, RAIN_FRAG, shared));
  mesh.frustumCulled = false;
  return mesh;
}

interface Particle {
  p: Vec3;
  v: Vec3;
  life: number;
  span: number;
  size: number;
  color: [number, number, number];
  gravity: number;
  floor: number;
  puff: boolean;
}

export interface Halo {
  p: Vec3;
  size: number;
  color: [number, number, number];
  opacity: number;
  /** Which lights it belongs to, and how many of them must be on before it is. Left out, it always shows. */
  with?: 'lamps' | 'windows';
  from?: number;
}

const HALO_CELL = 32;
/** Halos further than this from the middle of the view cannot be on screen. */
const HALO_REACH = 48;

/** Pooled effect sprites: the light halos near the view first, then short-lived particles. */
export class FxLayer {
  readonly mesh: Mesh;
  private readonly geometry = quad();
  private readonly pos: InstancedBufferAttribute;
  private readonly tint: InstancedBufferAttribute;
  private readonly glow: InstancedBufferAttribute;
  /** Halos that come and go, set afresh by whoever owns them. */
  glints: Halo[] = [];
  /** 0 to 1: how many street lamps and windows are lit. */
  lamps = 1;
  windows = 1;
  private halos = 0;
  private readonly haloGrid = new Map<string, Halo[]>();
  private readonly live: Particle[] = [];
  private readonly free: Particle[] = [];
  private readonly rng = new Rng(4242);

  constructor(shared: Record<string, IUniform>) {
    const make = (name: string, size: number): InstancedBufferAttribute => {
      const a = new InstancedBufferAttribute(new Float32Array(cfg.maxFxSprites * size), size);
      a.setUsage(DynamicDrawUsage);
      this.geometry.setAttribute(name, a);
      return a;
    };
    this.pos = make('iPos', 4);
    this.tint = make('iTint', 4);
    this.glow = make('iGlow', 1);
    this.geometry.instanceCount = 0;
    this.mesh = new Mesh(this.geometry, overlay(FX_VERT, FX_FRAG, shared));
    this.mesh.frustumCulled = false;
  }

  addHalo({ p, size, color, opacity, with: group, from }: Omit<Halo, 'color'> & { color: string }): void {
    const key = `${Math.floor(p.x / HALO_CELL)},${Math.floor(p.z / HALO_CELL)}`;
    let cell = this.haloGrid.get(key);
    if (!cell) this.haloGrid.set(key, (cell = []));
    cell.push({ p, size, color: hexToRgb(color), opacity, ...(group && { with: group, from: from ?? 0 }) });
  }

  burst(at: Vec3, count: number, color: string, speed: number, lift: number, size: number, gravity = 9): void {
    const rgb = hexToRgb(color);
    for (let i = 0; i < count && this.halos + this.live.length < cfg.maxFxSprites; i++) {
      const p: Particle = this.free.pop() ?? {
        p: { x: 0, y: 0, z: 0 }, v: { x: 0, y: 0, z: 0 }, life: 0, span: 1, size: 1, color: rgb, gravity: 0, floor: 0, puff: false,
      };
      const a = this.rng.range(0, Math.PI * 2);
      const s = speed * this.rng.range(0.4, 1);
      p.p.x = at.x + Math.cos(a) * 0.12; p.p.y = at.y + 0.06; p.p.z = at.z + Math.sin(a) * 0.12;
      p.v.x = Math.cos(a) * s; p.v.y = lift * this.rng.range(0.5, 1); p.v.z = Math.sin(a) * s;
      p.life = 0; p.span = this.rng.range(0.28, 0.55);
      p.size = Math.max(1, Math.round(size * this.rng.range(0.6, 1.2)));
      p.color = rgb; p.gravity = gravity; p.floor = at.y; p.puff = false;
      this.live.push(p);
    }
  }

  /** One soft cloud that drifts, swells and thins out. */
  puff(at: Vec3, drift: Vec3, color: string, size: number, seconds: number): void {
    if (this.halos + this.live.length >= cfg.maxFxSprites) return;
    const jitter = (): number => this.rng.range(-0.18, 0.18);
    this.live.push({
      p: { x: at.x + jitter(), y: at.y + 0.15, z: at.z + jitter() },
      v: { x: drift.x + jitter() * 3, y: drift.y + this.rng.range(0.3, 0.8), z: drift.z + jitter() * 3 },
      life: 0, span: seconds * this.rng.range(0.7, 1.2), size: size * this.rng.range(0.8, 1.2),
      color: hexToRgb(color), gravity: 0, floor: -50, puff: true,
    });
  }

  update(dt: number, focus: Readonly<Vec3>): void {
    this.placeHalos(focus);
    for (let i = this.live.length - 1; i >= 0; i--) {
      const p = this.live[i] as Particle;
      p.life += dt;
      p.v.y -= p.gravity * dt;
      p.p.x += p.v.x * dt; p.p.y += p.v.y * dt; p.p.z += p.v.z * dt;
      if (p.life < p.span && p.p.y >= p.floor) continue;
      if (!p.puff) this.free.push(p);
      this.live[i] = this.live[this.live.length - 1] as Particle;
      this.live.pop();
    }
    this.live.forEach((p, k) => {
      const i = this.halos + k;
      if (i >= cfg.maxFxSprites) return;
      const age = p.life / p.span;
      this.pos.setXYZW(i, p.p.x, p.p.y, p.p.z, p.puff ? Math.max(1, Math.round(p.size * Math.sin(Math.PI * (0.22 + age * 0.76)))) : p.size);
      this.tint.setXYZW(i, ...p.color, p.puff ? 0.8 : 1);
      this.glow.setX(i, p.puff ? 2 : 0);
    });
    this.flush();
  }

  private placeHalos(focus: Readonly<Vec3>): void {
    this.halos = 0;
    const put = (h: Halo): boolean => {
      const level = h.with === undefined ? 1 : h.with === 'windows' ? (this.windows > (h.from ?? 0) ? 1 : 0) : smoothstep(h.from ?? 0, (h.from ?? 0) + 0.2, this.lamps);
      if (level === 0) return true;
      if (this.halos >= cfg.maxHalos) return false;
      const n = this.halos++;
      this.pos.setXYZW(n, h.p.x, h.p.y, h.p.z, h.size);
      this.tint.setXYZW(n, ...h.color, h.opacity * level);
      this.glow.setX(n, 1);
      return true;
    };
    for (const h of this.glints) if (!put(h)) return;
    const cell = (v: number): number => Math.floor(v / HALO_CELL);
    for (let i = cell(focus.x - HALO_REACH); i <= cell(focus.x + HALO_REACH); i++) for (let j = cell(focus.z - HALO_REACH); j <= cell(focus.z + HALO_REACH); j++) {
      for (const h of this.haloGrid.get(`${i},${j}`) ?? []) if (!put(h)) return;
    }
  }

  private flush(): void {
    this.geometry.instanceCount = Math.min(cfg.maxFxSprites, this.halos + this.live.length);
    this.pos.needsUpdate = this.tint.needsUpdate = this.glow.needsUpdate = true;
  }
}
