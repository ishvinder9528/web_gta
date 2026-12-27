import { COMMON } from './common';

/** Light from headlamps, painted on the road as a widening strip that fades with distance. */
export const BEAM_VERT = /* glsl */ `
${COMMON}
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
in vec2 aCorner;
in mat4 iPlace;
out vec2 vAt;
void main() {
  vAt = aCorner;
  gl_Position = projectionMatrix * viewMatrix * iPlace * vec4(aCorner.x, 0.0, aCorner.y, 1.0);
}
`;
export const BEAM_FRAG = /* glsl */ `
${COMMON}
uniform sampler2D tDepth;
uniform bool uOverHero;
uniform ivec2 uGridOffset;
uniform float uStrength;
in vec2 vAt;
out vec4 oColor;
void main() {
  // Only on the ground itself: not on what stands in front of it, nor on water far below.
  float gap = (texelFetch(tDepth, ivec2(gl_FragCoord.xy), 0).r - gl_FragCoord.z) * (FAR - NEAR);
  if (uOverHero || gap < -0.35 || gap > 0.9) discard;
  float spread = mix(0.42, 1.0, sqrt(vAt.y)), off = abs(vAt.x) / spread;
  float light = max(0.0, 1.0 - off * off) * (1.0 - vAt.y) * smoothstep(0.0, 0.07, vAt.y) * 1.25;
  float band = floor(light * 4.0 + (bayer4(ivec2(gl_FragCoord.xy) + uGridOffset) - 0.5) * 0.9 + 0.5) / 4.0;
  oColor = vec4(vec3(1.0, 0.9, 0.66) * min(band, 1.0) * uStrength, 0.0);
}
`;
