import {
  BufferAttribute, DataTexture, DynamicDrawUsage, GLSL3, InstancedBufferAttribute, InstancedBufferGeometry,
  Mesh, NearestFilter, RawShaderMaterial, RGBAFormat, UnsignedByteType, type IUniform,
} from 'three';
import { hexToRgb } from '../core/math';
import palette from '../data/palette.json';
import { SPRITE_FRAG, SPRITE_SHADOW_FRAG, SPRITE_SHADOW_VERT, SPRITE_VERT } from './shaders/sprite';
import type { Frame, SpriteAtlasData } from './SpriteRaster';

export type RegionColors = Partial<Record<string, string>>;

const pixelTexture = (data: Uint8Array, width: number, height: number): DataTexture => {
  const t = new DataTexture(data as Uint8Array<ArrayBuffer>, width, height, RGBAFormat, UnsignedByteType);
  t.minFilter = t.magFilter = NearestFilter;
  t.needsUpdate = true;
  return t;
};

/** One row per character or species, one column per region. */
export function paletteTexture(rows: readonly RegionColors[]): DataTexture {
  const columns = palette.regions.length;
  const data = new Uint8Array(columns * rows.length * 4);
  rows.forEach((row, y) => palette.regions.forEach((name, x) => {
    const [r, g, b] = hexToRgb(row[name] ?? '#ff00ff');
    data.set([r * 255, g * 255, b * 255, 255].map(Math.round), (y * columns + x) * 4);
  }));
  return pixelTexture(data, columns, rows.length);
}

export const regionIndex = (name: string): number => {
  const i = palette.regions.indexOf(name);
  if (i < 0) throw new Error(`Unknown sprite region "${name}"`);
  return i;
};

/** Pool of instanced sprites sharing one atlas. `mesh` draws them; `shadow` casts for them. */
export class SpriteBatch {
  readonly mesh: Mesh;
  readonly shadow: Mesh;
  private readonly geometry = new InstancedBufferGeometry();
  private readonly pos: InstancedBufferAttribute;
  private readonly rect: InstancedBufferAttribute;
  private readonly info: InstancedBufferAttribute;

  constructor(
    capacity: number, atlas: SpriteAtlasData, rows: readonly RegionColors[],
    shared: Record<string, IUniform>, sunBias: number, fadesNearHero: boolean, glow = 0,
  ) {
    const g = this.geometry;
    g.setAttribute('aCorner', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1, 0, 2, 1, 2]), 2));
    g.setIndex([0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4]);
    const make = (name: string, size: number): InstancedBufferAttribute => {
      const a = new InstancedBufferAttribute(new Float32Array(capacity * size), size);
      a.setUsage(DynamicDrawUsage);
      g.setAttribute(name, a);
      return a;
    };
    this.pos = make('iPos', 3);
    this.rect = make('iRect', 4);
    this.info = make('iInfo', 4);
    g.instanceCount = 0;

    const own: Record<string, IUniform> = {
      ...shared,
      tAtlas: { value: pixelTexture(atlas.pixels, atlas.width, atlas.height) },
      tPalette: { value: paletteTexture(rows) },
      uSunBias: { value: sunBias },
      uGlow: { value: glow },
    };
    if (!fadesNearHero) own['uHero'] = { value: [0, 0, 0, 0] };
    const material = (vertexShader: string, fragmentShader: string): RawShaderMaterial =>
      new RawShaderMaterial({ glslVersion: GLSL3, vertexShader, fragmentShader, uniforms: own, side: 2 });
    this.mesh = new Mesh(g, material(SPRITE_VERT, SPRITE_FRAG));
    this.shadow = new Mesh(g, material(SPRITE_SHADOW_VERT, SPRITE_SHADOW_FRAG));
    this.mesh.frustumCulled = this.shadow.frustumCulled = false;
  }

  set count(n: number) {
    this.geometry.instanceCount = n;
  }

  set(i: number, x: number, y: number, z: number, frame: Frame, row: number, id: number): void {
    this.pos.setXYZ(i, x, y, z);
    this.rect.setXYZW(i, frame.x, frame.y, frame.width, frame.height);
    this.info.setXYZW(i, frame.anchorX, frame.anchorY, row, id);
    this.pos.needsUpdate = this.rect.needsUpdate = this.info.needsUpdate = true;
  }
}
