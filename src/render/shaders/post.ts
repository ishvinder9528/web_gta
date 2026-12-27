import { COMMON } from './common';

export const FULLSCREEN_VERT = /* glsl */ `
in vec3 position;
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

/** Low-res finishing: reflections, selective outlines, mist. Runs once per layer. */
export const RESOLVE_FRAG = /* glsl */ `
${COMMON}
uniform sampler2D tColor;
uniform sampler2D tData;
uniform sampler2D tDepth;
uniform sampler2D tHero;
uniform sampler2D tHeroDepth;
uniform bool uIsWorld;
uniform float uOutline;
uniform float uReflect;
uniform float uMist;
uniform float uVeil;
uniform float uTime;
uniform vec3 uSky;
uniform vec3 uMistColor;
uniform ivec2 uGridOffset;
uniform vec2 uGridTexel;
out vec4 oColor;

float metres(float d) { return d * (FAR - NEAR) + NEAR; }

// A ray that bounces off level ground climbs the screen by sin(2p) and recedes by cos(2p).
const float RECEDE = (COS_P * COS_P - SIN_P * SIN_P) / (2.0 * SIN_P * COS_P) / PPM;

// Each step the ray closes on an upright surface by about 0.15 m, so a deeper overlap than this means
// the ray slipped past behind something rather than striking it.
const float OVERLAP = 0.32;
const int REACH = 64;

vec3 reflection(ivec2 p, float depth, bool water) {
  ivec2 size = textureSize(tColor, 0);
  for (int i = 1; i <= REACH; i++) {
    int climb = i * 2;
    ivec2 q = p + ivec2(0, climb);
    if (water) q.x += int(round(sin(float(p.y + uGridOffset.y) * 0.9 + uTime * 2.2) * (0.6 + float(climb) * 0.02)));
    if (q.y >= size.y) break;
    float ray = depth + float(climb) * RECEDE;
    float hero = metres(texelFetch(tHeroDepth, q, 0).r);
    if (hero < ray && ray - hero < OVERLAP) {
      vec4 h = texelFetch(tHero, q, 0);
      if (h.a > 0.5) return h.rgb;
    }
    float scene = metres(texelFetch(tDepth, q, 0).r);
    if (scene < ray - 0.02 && ray - scene < OVERLAP) {
      return mix(texelFetch(tColor, q, 0).rgb, uSky, smoothstep(0.65, 1.0, float(i) / float(REACH)));
    }
  }
  return uSky;
}

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 c = texelFetch(tColor, p, 0);
  vec4 data = texelFetch(tData, p, 0);
  float raw = texelFetch(tDepth, p, 0).r;
  if (!uIsWorld && raw >= 1.0) { oColor = vec4(0.0); return; }
  float depth = metres(raw);
  vec3 col = c.rgb;

  if (uIsWorld && c.a > 0.01 && uReflect > 0.0) {
    bool water = int(data.a * 255.0 + 0.5) == 3;
    col = mix(col, reflection(p, depth, water) * vec3(0.80, 0.92, 0.95), c.a * uReflect);
  }

  if (data.b > 0.5 && uOutline > 0.0) {
    bool edge = false;
    for (int i = 0; i < 4; i++) {
      ivec2 q = p + (i == 0 ? ivec2(1, 0) : i == 1 ? ivec2(-1, 0) : i == 2 ? ivec2(0, 1) : ivec2(0, -1));
      vec4 other = texelFetch(tData, q, 0);
      if (other.rg == data.rg) continue;
      float away = metres(texelFetch(tDepth, q, 0).r) - depth;
      edge = edge || away > (other.b > 0.5 ? 0.02 : -0.16);
    }
    if (edge) col = mix(col, col * vec3(0.36, 0.40, 0.50), uOutline);
  }

  if (uIsWorld && uMist > 0.0) {
    // Long banks, fixed to the world grid and pushed along by the wind.
    vec2 g = (gl_FragCoord.xy + uGridTexel) * vec2(0.0062, 0.017);
    float bank = 0.6 * noise(g + vec2(uTime * 0.05, 0.0)) + 0.4 * noise(g * 2.3 + vec2(uTime * 0.09, uTime * 0.02));
    float level = smoothstep(0.42, 0.95, bank) * 4.0;
    float band = floor(level + (bayer4(p + uGridOffset) - 0.5) * 0.9 + 0.5);
    col = mix(col, uMistColor, clamp(band, 0.0, 4.0) * 0.13 * uMist);
  }
  if (uIsWorld && uVeil > 0.0) {
    // Rain so thick that the far side of the street is a guess.
    float far = length((gl_FragCoord.xy - vec2(textureSize(tColor, 0)) * 0.5) * vec2(1.0, 1.35)) / 300.0;
    float band = floor(smoothstep(0.28, 1.0, far) * 5.0 + (bayer4(p + uGridOffset) - 0.5) * 0.95 + 0.5) / 5.0;
    col = mix(col, uMistColor, clamp(band, 0.0, 1.0) * uVeil * 0.6);
  }
  oColor = vec4(min(col, 1.0), 1.0);
}
`;

/**
 * Scales the low-res layers to the window. Texels stay square and hard: only the one output pixel
 * that straddles a texel boundary is blended, so a sub-texel offset or odd window size cannot
 * make some texels look wider than others. At a whole-number scale with no offset it is exact
 * nearest-neighbour.
 */
export const COMPOSITE_FRAG = /* glsl */ `
${COMMON}
uniform sampler2D tWorld;
uniform sampler2D tWorldDepth;
uniform sampler2D tHero;
uniform sampler2D tHeroDepth;
uniform vec2 uOutput;
uniform float uScale;
uniform vec2 uWorldRemainder;
uniform vec2 uHeroRemainder;
out vec4 oColor;

vec2 harden(vec2 t) {
  vec2 seam = floor(t + 0.5);
  return seam + clamp((t - seam) * uScale, -0.5, 0.5);
}
void main() {
  vec2 size = vec2(textureSize(tWorld, 0));
  vec2 t = (gl_FragCoord.xy - uOutput * 0.5) / uScale + size * 0.5;
  vec2 w = t + uWorldRemainder;
  vec2 h = t + uHeroRemainder;
  vec3 col = texture(tWorld, harden(w) / size).rgb;
  vec4 hero = texture(tHero, harden(h) / size);
  if (hero.a > 0.0) {
    // Compare against the nearest covered hero texel, or blended rim pixels would have no depth.
    float hd = texelFetch(tHeroDepth, ivec2(h), 0).r;
    if (hd >= 1.0) {
      vec2 lean = sign(fract(h) - 0.5);
      hd = min(texelFetch(tHeroDepth, ivec2(h + vec2(lean.x, 0.0)), 0).r,
               texelFetch(tHeroDepth, ivec2(h + vec2(0.0, lean.y)), 0).r);
    }
    if (hd <= texelFetch(tWorldDepth, ivec2(w), 0).r) col = hero.rgb + col * (1.0 - hero.a);
  }
  oColor = vec4(col, 1.0);
}
`;

/** Rain and small effect sprites, drawn over the resolved world with a manual depth test. */
export const RAIN_VERT = /* glsl */ `
${COMMON}
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform vec2 uTarget;
uniform vec3 uFocus;
uniform float uTime;
uniform float uRain;
uniform float uWind;
in vec2 aCorner;
in vec4 iSeed;
flat out float vAlpha;
void main() {
  const vec3 span = vec3(52.0, 17.0, 52.0);
  float speed = 21.0 + 7.0 * iSeed.w;
  vec3 p = iSeed.xyz * span;
  // Slanted by how far it still has to fall, so a change of wind tilts the rain and never makes it jump.
  float fall = mod(iSeed.y * span.y - uTime * speed, span.y);
  p.xz += vec2(1.9, -1.1) * uWind * (fall / speed);
  p = mod(p - uFocus + span * 0.5, span) - span * 0.5 + uFocus;
  p.y = fall + min(uFocus.y, 0.0) - 1.0;
  vec4 clip = projectionMatrix * viewMatrix * vec4(p, 1.0);
  vec2 px = floor((clip.xy * 0.5 + 0.5) * uTarget);
  float len = 5.0 + floor(iSeed.w * 5.0);
  px += vec2(aCorner.x + floor(aCorner.y * (0.99 + uWind)), aCorner.y * len);
  vAlpha = iSeed.w * 0.22 + 0.2;
  if (fract(iSeed.x * 91.7 + iSeed.z * 13.1) > uRain) px = vec2(-99.0);
  gl_Position = vec4(px / uTarget * 2.0 - 1.0, clip.z, 1.0);
}
`;
export const RAIN_FRAG = /* glsl */ `
${COMMON}
uniform sampler2D tDepth;
uniform bool uOverHero;
flat in float vAlpha;
out vec4 oColor;
void main() {
  float behind = texelFetch(tDepth, ivec2(gl_FragCoord.xy), 0).r;
  if (behind < gl_FragCoord.z || (uOverHero && behind >= 1.0)) discard;
  oColor = vec4(vec3(0.74, 0.90, 0.90) * vAlpha, vAlpha);
}
`;

export const FX_VERT = /* glsl */ `
${COMMON}
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform vec2 uTarget;
in vec2 aCorner;
in vec4 iPos;    // world position, size in texels
in vec4 iTint;   // colour, opacity
in float iGlow;  // 0 solid block, 1 additive halo, 2 puff of smoke
out vec2 vUv;
flat out vec4 vTint;
flat out float vGlow;
void main() {
  vec4 clip = projectionMatrix * viewMatrix * vec4(iPos.xyz, 1.0);
  vec2 px = floor((clip.xy * 0.5 + 0.5) * uTarget - iPos.w * 0.5 + 0.5) + aCorner * iPos.w;
  vUv = aCorner * 2.0 - 1.0;
  vTint = iTint;
  vGlow = iGlow;
  gl_Position = vec4(px / uTarget * 2.0 - 1.0, clip.z - (iGlow == 1.0 ? 0.6 : 0.0) * 2.0 / (FAR - NEAR), 1.0);
}
`;
export const FX_FRAG = /* glsl */ `
${COMMON}
uniform sampler2D tDepth;
uniform bool uOverHero;
uniform ivec2 uGridOffset;
in vec2 vUv;
flat in vec4 vTint;
flat in float vGlow;
out vec4 oColor;
void main() {
  float behind = texelFetch(tDepth, ivec2(gl_FragCoord.xy), 0).r;
  if (behind < gl_FragCoord.z || (uOverHero && behind >= 1.0)) discard;
  float a = vTint.a;
  if (vGlow > 1.5) {
    // Two-tone ball that fades by shrinking, so its texels stay as crisp as the rest. Large ones are ragged at the edge.
    float loose = smoothstep(8.0, 22.0, 2.0 / fwidth(vUv.x)), grain = (bayer4(ivec2(gl_FragCoord.xy) + uGridOffset) - 0.5) * loose;
    if (length(vUv) + grain * 0.6 + loose * 0.2 > 1.0) discard;
    float tone = vUv.y - vUv.x * 0.5 + grain * 1.3 > -0.2 ? 1.0 : mix(0.82, 0.9, loose);
    oColor = vec4(vTint.rgb * tone * a, a);
    return;
  }
  if (vGlow > 0.5) {
    float fall = max(0.0, 1.0 - length(vUv));
    float d = (bayer4(ivec2(gl_FragCoord.xy) + uGridOffset) - 0.5) * 0.9;
    a *= max(0.0, floor(fall * fall * 5.0 + d + 0.5)) / 5.0;
  }
  // Premultiplied: a halo leaves alpha at zero and so adds, a solid block covers.
  oColor = vec4(vTint.rgb * a, a * (1.0 - vGlow));
}
`;
