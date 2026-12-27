import cfg from '../../data/render.json';
import { PUDDLE_COVER } from '../../world/Wetness';
import { COMMON, FADE_PARTS, LIGHTING } from './common';

export const SURFACE_VERT = /* glsl */ `
${COMMON}
uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform vec4 uFade[${cfg.maxFadedOccluders}];
in vec3 position;
in vec3 normal;
in vec4 aColor;
in vec4 aMeta;
#ifdef INSTANCED
in mat4 instanceMatrix;
#endif
out float vOcclusion;
flat out vec3 vNormal;
flat out float vPlane;
flat out vec4 vColor;
flat out vec3 vMeta;
flat out float vOpacity;
void main() {
  mat4 place = modelMatrix;
  float id = aMeta.y + aMeta.z * 256.0;
#ifdef INSTANCED
  place = place * instanceMatrix;
  id += float(gl_InstanceID);
#endif
  vec4 world = place * vec4(position, 1.0);
  vNormal = normalize(mat3(place) * normal);
  vPlane = dot(vNormal, world.xyz);
  vColor = aColor;
  vMeta = vec3(aMeta.x, mod(id, 256.0), floor(id / 256.0));
  vOcclusion = aMeta.w / 255.0;
  vOpacity = 1.0;
  for (int i = 0; i < ${cfg.maxFadedOccluders}; i++) if (uFade[i].x > 0.0 && id >= uFade[i].x && id < uFade[i].x + ${FADE_PARTS}.0) vOpacity = uFade[i].y;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

export const SURFACE_FRAG = /* glsl */ `
${COMMON}
${LIGHTING}
uniform sampler2D tPuddles;
uniform float uPuddleSpan;
uniform float uWet;
uniform float uRain;
uniform float uLamps;
uniform float uWindows;
uniform float uTime;
uniform vec2 uTarget;
uniform vec2 uGridPhase;
in float vOcclusion;
flat in vec3 vNormal;
flat in float vPlane;
flat in vec4 vColor;
flat in vec3 vMeta;
flat in float vOpacity;
layout(location = 0) out vec4 oColor;
layout(location = 1) out vec4 oData;

// World position of this texel, from its whole-number grid coordinate and the plane of the face.
// Interpolating it instead leaves rounding that differs per frame and makes fine patterns flicker.
vec3 surfacePoint(vec3 n) {
  vec2 g = (vec2(ivec2(gl_FragCoord.xy) + uGridOffset - ivec2(uTarget) / 2) + 0.5 + uGridPhase) / PPM;
  vec3 p = CAM_RIGHT * g.x + CAM_UP * g.y;
  return p + CAM_VIEW * ((vPlane - dot(n, p)) / dot(n, CAM_VIEW));
}

float line(float v, float period, float width) { return step(fract(v / period), width / period); }

float ripples(vec2 p, float size) {
  vec2 cell = floor(p / size);
  float phase = fract(uTime * 0.9 + hash21(cell));
  float beat = floor(uTime * 0.9 + hash21(cell));
  vec2 centre = (cell + 0.3 + 0.4 * vec2(hash21(cell + beat * 7.0), hash21(cell - beat * 5.0))) * size;
  if (hash21(cell + beat * 13.0) > uRain) return 0.0;
  float r = length(p - centre) - phase * size * 0.42;
  return step(abs(r), 0.045) * step(phase, 0.75);
}

void main() {
  if (vOpacity < 1.0 && bayer4(ivec2(gl_FragCoord.xy) + uGridOffset) > vOpacity) discard;
  int flags = int(vMeta.x + 0.5);
  int kind = flags & 127;
  bool outlined = flags > 127;
  vec3 n = vNormal;
  vec3 vPos = surfacePoint(n);
  // Flat coordinates on whichever face this is.
  vec2 uv = abs(n.y) > 0.5 ? vPos.xz : abs(n.x) > abs(n.z) ? vec2(vPos.z, vPos.y) : vec2(vPos.x, vPos.y);
  vec3 base = vColor.rgb;
  float reflectivity = 0.0;
  float occlusion = vOcclusion;
  float ditherAmount = 1.0;
  float ownLight = vColor.a;

  if (kind == 1) {
    float grain = hash21(floor(uv * 7.0));
    base *= 0.95 + 0.1 * step(0.86, grain) - 0.07 * step(grain, 0.1);
    base *= 1.0 - 0.09 * step(0.58, noise(uv * 0.35));
  } else if (kind == 2) {
    vec2 slab = vec2(uv.x / 1.2 + 0.5 * mod(floor(uv.y / 0.8), 2.0), uv.y / 0.8);
    base *= 0.93 + 0.12 * hash21(floor(slab));
    base *= 1.0 - 0.17 * max(step(fract(slab.x), 0.07), step(fract(slab.y), 0.1));
  } else if (kind == 3) {
    float swell = noise(uv * 0.55 + vec2(uTime * 0.22, uTime * 0.13)) + 0.5 * noise(uv * 1.4 - uTime * 0.3);
    base *= 0.86 + 0.14 * step(0.72, swell);
    float crest = noise(vec2(dot(uv, vec2(0.7, -0.7)) * 0.8, dot(uv, vec2(0.7)) * 3.2) + vec2(uTime * 0.4, 0.0));
    base = mix(base, vec3(0.62, 0.85, 0.80), step(0.86, crest) * 0.55);
    float shore = vOcclusion;
    float lap = 0.86 + 0.05 * sin(uTime * 1.4 + uv.x * 1.3) + 0.05 * noise(uv * 2.0);
    base = mix(base, vec3(0.78, 0.93, 0.87), step(lap, shore) * 0.8);
    base += 0.1 * ripples(uv, 1.7);
    occlusion = 0.0;
    reflectivity = 0.5;
  } else if (kind == 4) {
    float patchy = noise(uv * 0.5) * 0.7 + noise(uv * 1.7) * 0.3;
    base *= patchy > 0.56 ? 1.08 : patchy < 0.36 ? 0.86 : 1.0;
    float tuft = hash21(floor(vec2(uv.x * 5.0, uv.y * 5.0)));
    base *= tuft > 0.94 ? 1.2 : tuft < 0.05 ? 0.82 : 1.0;
  } else if (kind == 5) {
    vec2 board = vec2(uv.y / 0.34, uv.x / 2.3 + hash21(vec2(floor(uv.y / 0.34), 3.0)));
    base *= 0.86 + 0.22 * hash21(floor(board));
    base *= 1.0 - 0.3 * step(fract(board.x), 0.2);
  } else if (kind == 6) {
    float row = floor(uv.y / 0.3);
    vec2 brick = vec2(uv.x / 0.75 + 0.5 * mod(row, 2.0), row);
    float shade = hash21(floor(brick));
    base *= shade > 0.8 ? 1.13 : shade < 0.22 ? 0.86 : 1.0;
    base *= 1.0 - 0.13 * line(uv.y, 0.3, 0.09);
    base *= 1.0 - 0.14 * step(0.62, noise(vec2(uv.x * 0.6, uv.y * 0.25)));
  } else if (kind == 7) {
    base *= 0.86 + 0.18 * step(0.5, fract(uv.x / 0.44));
    base = mix(base, vec3(0.55, 0.29, 0.21), 0.55 * step(0.7, noise(vec2(uv.x * 1.1, uv.y * 0.5))));
  } else if (kind == 8) {
    float row = floor(uv.y / 0.42);
    base *= 0.92 + 0.14 * hash21(vec2(floor(uv.x / 0.6 + 0.5 * mod(row, 2.0)), row));
    base *= 1.0 - 0.2 * line(uv.y, 0.42, 0.12);
  } else if (kind == 9) {
    if (hash21(floor(uv * 6.0)) < 0.16) base *= 0.72;
    reflectivity = 0.1 * uWet;
  } else if (kind == 10) {
    float stain = noise(vec2(uv.x * 1.3, uv.y * 0.22));
    base *= 1.0 - 0.12 * step(0.63, stain) - 0.07 * step(noise(uv * 0.8), 0.3);
  } else if (kind == 13) {
    if (bayer4(ivec2(gl_FragCoord.xy) + uGridOffset) > vOcclusion) discard;
    occlusion = 0.0;
  } else if (kind == 14) {
    ownLight *= uLamps;
  } else if (kind == 12) {
    // A lit window. How bright it is also says how early in the evening somebody turns it on.
    if (ownLight > 0.0) {
      ownLight = uWindows > (ownLight - 0.5) * 2.0 ? 0.9 : 0.0;
      if (ownLight == 0.0) base = vec3(0.21, 0.345, 0.435);
    }
    base = mix(base, base * 1.35, step(0.62, fract((uv.x + uv.y) * 0.6)));
    reflectivity = 0.0;
  }

  if (n.y > 0.9995 && (kind == 1 || kind == 2 || kind == 4 || kind == 5 || kind == 9)) {
    float depth = texture(tPuddles, vPos.xz / uPuddleSpan).r;
    float cut = 1.0 - uWet * (kind == 4 ? 0.2 : kind == 5 ? 0.12 : ${PUDDLE_COVER.toFixed(3)});
    if (depth > cut) {
      base = mix(base, vec3(0.20, 0.38, 0.43), 0.62);
      base += 0.24 * ripples(vPos.xz, 0.95);
      reflectivity = 0.62;
      ditherAmount = 0.5;
    } else if (kind != 4) {
      base *= 1.0 - 0.17 * uWet * step(cut - 0.05, depth) - 0.06 * uWet;
      reflectivity = max(reflectivity, kind == 1 ? 0.26 * uWet : 0.14 * uWet);
    }
  }

  vec3 col = toon(base, n, vPos, occlusion, ditherAmount);
  col = mix(col, vColor.rgb * 1.08, ownLight);
  oColor = vec4(min(col, 1.0), reflectivity);
  oData = vec4(vMeta.y / 255.0, vMeta.z / 255.0, outlined ? 1.0 : 0.0, float(kind) / 255.0);
}
`;

/** Depth-only pass from the sun. */
export const SHADOW_VERT = /* glsl */ `
precision highp float;
uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
in vec3 position;
#ifdef INSTANCED
in mat4 instanceMatrix;
#endif
void main() {
  mat4 place = modelMatrix;
#ifdef INSTANCED
  place = place * instanceMatrix;
#endif
  gl_Position = projectionMatrix * viewMatrix * place * vec4(position, 1.0);
}
`;
export const SHADOW_FRAG = /* glsl */ `
precision mediump float;
out vec4 o;
void main() { o = vec4(1.0); }
`;
