import { COMMON, LIGHTING } from './common';

const INSTANCE = /* glsl */ `
in vec2 aCorner;
in vec3 iPos;
in vec4 iRect;   // atlas x, y, width, height in texels
in vec4 iInfo;   // anchor x, anchor y (from the bottom), palette row, object id
`;

/**
 * Camera-facing sprite. Laid out in whole screen texels so art maps 1:1 to the grid. Depth follows
 * an upright plane above the anchor and the ground below it, so feet never sink into the floor.
 */
export const SPRITE_VERT = /* glsl */ `
${COMMON}
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform vec2 uTarget;
${INSTANCE}
out vec2 vTexel;
out float vHeight;
flat out vec3 vAnchor;
flat out vec2 vInfo;
flat out vec4 vRect;
void main() {
  vec4 clip = projectionMatrix * viewMatrix * vec4(iPos, 1.0);
  vec2 anchor = floor((clip.xy * 0.5 + 0.5) * uTarget + 0.5);
  // Three rows of corners: bottom, anchor line, top.
  float row = aCorner.y == 0.0 ? 0.0 : aCorner.y == 1.0 ? iInfo.y : iRect.w;
  vec2 local = vec2(aCorner.x * iRect.z, row);
  vTexel = iRect.xy + local;
  float up = (local.y - iInfo.y) / PPM;
  vHeight = up / COS_P;
  float nearer = up >= 0.0 ? up * SIN_P / COS_P : -up * COS_P / SIN_P;
  vec2 px = anchor + vec2(local.x - iInfo.x, local.y - iInfo.y);
  gl_Position = vec4(px / uTarget * 2.0 - 1.0, clip.z - (nearer + 0.06) * 2.0 / (FAR - NEAR), 1.0);
  vAnchor = iPos;
  vInfo = iInfo.zw;
  vRect = iRect;
}
`;

export const SPRITE_FRAG = /* glsl */ `
${COMMON}
${LIGHTING}
uniform sampler2D tAtlas;
uniform sampler2D tPalette;
uniform float uSunBias;
uniform float uGlow;   // pale line round the outside, so that one figure stands out from any street
uniform vec4 uHero;    // screen texel x, y, depth in metres, size (0 turns this off)
in vec2 vTexel;
in float vHeight;
flat in vec3 vAnchor;
flat in vec2 vInfo;
flat in vec4 vRect;
layout(location = 0) out vec4 oColor;
layout(location = 1) out vec4 oData;
void main() {
  vec4 s = texelFetch(tAtlas, ivec2(floor(vTexel)), 0);
  if (s.a < 0.25) {
    if (uGlow <= 0.0) discard;
    bool beside = false;
    for (int i = 0; i < 4; i++) {
      vec2 q = floor(vTexel) + vec2(i < 2 ? i * 2 - 1 : 0, i < 2 ? 0 : i * 2 - 5);
      if (q.x >= vRect.x && q.y >= vRect.y && q.x < vRect.x + vRect.z && q.y < vRect.y + vRect.w && texelFetch(tAtlas, ivec2(q), 0).a >= 0.25) beside = true;
    }
    if (!beside) discard;
    oColor = vec4(vec3(1.0, 0.95, 0.78) * uGlow, 0.0);
    oData = vec4(0.0);
    return;
  }
  if (uHero.w > 0.0) {
    float depth = gl_FragCoord.z * (FAR - NEAR) + NEAR;
    float reach = length((gl_FragCoord.xy - uHero.xy) * vec2(1.0, 0.85)) / uHero.w;
    if (depth < uHero.z - 0.4 && reach < 26.0) {
      float keep = 0.12 + 0.88 * smoothstep(13.0, 26.0, reach);
      if (bayer4(ivec2(gl_FragCoord.xy) + uGridOffset) > keep) discard;
    }
  }
  vec2 nn = s.gb * 2.0 - 1.0;
  vec3 n = normalize(CAM_RIGHT * nn.x + CAM_UP * nn.y - CAM_VIEW * sqrt(max(0.05, 1.0 - dot(nn, nn))));
  vec3 base = texelFetch(tPalette, ivec2(int(s.r * 255.0 + 0.5), int(vInfo.x + 0.5)), 0).rgb;
  // Shadow is sampled just sunward of the sprite plane, so a sprite does not shade itself.
  vec3 p = vAnchor + vec3(0.0, max(vHeight, 0.05), 0.0) + uToSun * uSunBias;
  vec3 col = toon(base, n, p - n * 0.07, s.a < 0.75 ? 0.75 : 0.0, 0.35);
  oColor = vec4(min(col, 1.0), 0.0);
  oData = vec4(mod(vInfo.y, 256.0) / 255.0, floor(vInfo.y / 256.0) / 255.0, 1.0, 0.0);
}
`;

/** The same instances turned towards the sun, so sprites throw a shadow of their own shape. */
export const SPRITE_SHADOW_VERT = /* glsl */ `
${COMMON}
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform vec3 uToSun;
${INSTANCE}
out vec2 vTexel;
void main() {
  float row = aCorner.y == 0.0 ? 0.0 : aCorner.y == 1.0 ? iInfo.y : iRect.w;
  vec2 local = vec2(aCorner.x * iRect.z, row);
  vTexel = iRect.xy + local;
  vec3 across = normalize(vec3(uToSun.z, 0.0, -uToSun.x));
  vec3 world = iPos + across * (local.x - iInfo.x) / PPM + vec3(0.0, (local.y - iInfo.y) / (PPM * COS_P), 0.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`;
export const SPRITE_SHADOW_FRAG = /* glsl */ `
${COMMON}
uniform sampler2D tAtlas;
in vec2 vTexel;
out vec4 o;
void main() {
  if (texelFetch(tAtlas, ivec2(floor(vTexel)), 0).a < 0.25) discard;
  o = vec4(1.0);
}
`;
