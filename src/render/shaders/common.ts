import cfg from '../../data/render.json';
import { COS_PITCH, FORWARD, PPM, RIGHT, SIN_PITCH, UP, VIEW } from '../PixelGrid';
import type { Vec3 } from '../../core/math';

const f = (n: number): string => (Number.isInteger(n) ? `${n}.0` : n.toPrecision(9));
const v3 = (v: Readonly<Vec3>): string => `vec3(${f(v.x)}, ${f(v.y)}, ${f(v.z)})`;

/** Surface kinds baked into mesh vertices. Order matters: the shader switches on these numbers. */
export const SURFACES = {
  plain: 0, asphalt: 1, paving: 2, water: 3, earth: 4, planks: 5, brick: 6, corrugated: 7,
  tiles: 8, paint: 9, plaster: 10, kerb: 11, glass: 12, skid: 13, lamp: 14,
} as const;
/** Ids in a row that fade together: a building, its awning and its sign. */
export const FADE_PARTS = 3;
export type Surface = keyof typeof SURFACES;

/** Constants and helpers shared by every pass. */
export const COMMON = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
const float PPM = ${f(PPM)};
const float SIN_P = ${f(SIN_PITCH)};
const float COS_P = ${f(COS_PITCH)};
const float NEAR = ${f(cfg.near)};
const float FAR = ${f(cfg.far)};
const vec3 CAM_RIGHT = ${v3(RIGHT)};
const vec3 CAM_UP = ${v3(UP)};
const vec3 CAM_VIEW = ${v3(VIEW)};
const vec3 CAM_FWD = ${v3(FORWARD)};

float hash21(vec2 p) {
  uvec2 q = uvec2(ivec2(p)) * uvec2(1597334677u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334677u;
  n ^= n >> 15;
  return float(n & 0xffffffu) / 16777215.0;
}
float bayer4(ivec2 p) {
  p &= 3;
  int x = p.x ^ p.y;
  int v = ((x & 1) << 3) | ((p.y & 1) << 2) | (x & 2) | ((p.y & 2) >> 1);
  return (float(v) + 0.5) / 16.0;
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 u = fract(p);
  u = u * u * (3.0 - 2.0 * u);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), u.x),
             mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), u.x), u.y);
}
`;

/** Lighting used by meshes and sprites alike, so both sit in the same four bands. */
export const LIGHTING = /* glsl */ `
uniform vec3 uToSun;
uniform float uSunPower;
uniform mat4 uShadowMatrix;
uniform sampler2D tShadow;
uniform vec3 uBands[4];
uniform float uDither;
uniform vec4 uLampPos[${cfg.maxPointLights}];
uniform vec3 uLampColor[${cfg.maxPointLights}];
uniform int uLampCount;
uniform ivec2 uGridOffset;

float sunVisible(vec3 p) {
  vec4 s = uShadowMatrix * vec4(p, 1.0);
  vec3 c = s.xyz * 0.5 + 0.5;
  if (any(lessThan(c, vec3(0.0))) || any(greaterThan(c, vec3(1.0)))) return 1.0;
  return texture(tShadow, c.xy).r < c.z - 0.0006 ? 0.0 : 1.0;
}
int bandOf(float light, float ditherAmount) {
  float d = (bayer4(ivec2(gl_FragCoord.xy) + uGridOffset) - 0.5) * uDither * ditherAmount;
  return clamp(int(floor(light * 4.0 + d)), 0, 3);
}
vec3 toon(vec3 base, vec3 n, vec3 p, float occlusion, float ditherAmount) {
  float facing = dot(n, uToSun);
  float sun = facing > 0.0 ? sunVisible(p + n * 0.07) : 0.0;
  float light = 0.32 + 0.1 * n.y + 0.05 * dot(n, -CAM_VIEW) + 0.6 * uSunPower * sun * max(facing, 0.0);
  light -= occlusion * 0.3;
  vec3 lit = base * uBands[bandOf(light, ditherAmount)];
  for (int i = 0; i < uLampCount; i++) {
    vec3 to = uLampPos[i].xyz - p;
    float reach = clamp(1.0 - length(to) / uLampPos[i].w, 0.0, 1.0);
    if (reach <= 0.0) continue;
    float glow = reach * reach * (0.35 + 0.65 * max(dot(n, normalize(to)), 0.0)) * 1.5;
    lit += (base * 0.8 + 0.06) * uLampColor[i] * float(bandOf(glow, ditherAmount)) * 0.3;
  }
  return lit;
}
`;
