import type { Vec3 } from '../core/math';
import cfg from '../data/render.json';

/**
 * Fixed camera basis plus the snapping maths.
 *
 * The camera may only sit on whole texels of a grid fixed in the world, so every static surface is
 * sampled at the same points on every frame. What snapping removed is returned as `remainder` and
 * put back when the image is scaled up, which keeps motion smooth.
 */
const pitch = (cfg.pitchDegrees * Math.PI) / 180;
const S = Math.sin(pitch);
const C = Math.cos(pitch);
const H = Math.SQRT1_2;

export const SIN_PITCH = S;
export const COS_PITCH = C;
export const PPM = cfg.pixelsPerMetre;

/** Horizontal direction that points up the screen. */
export const FORWARD: Readonly<Vec3> = { x: -H, y: 0, z: -H };
export const RIGHT: Readonly<Vec3> = { x: H, y: 0, z: -H };
export const UP: Readonly<Vec3> = { x: -H * S, y: C, z: -H * S };
export const VIEW: Readonly<Vec3> = { x: -H * C, y: -S, z: -H * C };

export const dot = (a: Readonly<Vec3>, b: Readonly<Vec3>): number => a.x * b.x + a.y * b.y + a.z * b.z;

/**
 * Tiny constant offset, so that authored edges at round coordinates never fall exactly on a sample
 * point, where rounding noise could flip them from frame to frame.
 */
const TIE_BREAK_X = 0.0137;
const TIE_BREAK_Y = 0.0211;

export interface SnappedView {
  /** World position of the camera. */
  position: Vec3;
  /** Whole-texel grid coordinates of the image centre. */
  texelX: number;
  texelY: number;
  /** Where the image centre really sits relative to that texel. Constant for the world grid. */
  phaseX: number;
  phaseY: number;
  /** Sub-texel offset to add back at upscale, each in [-0.5, 0.5]. */
  remainderX: number;
  remainderY: number;
}

const place = (target: Readonly<Vec3>, moveX: number, moveY: number): Vec3 => {
  const mx = moveX / PPM;
  const my = moveY / PPM;
  const D = cfg.cameraDistance;
  return {
    x: target.x + RIGHT.x * mx + UP.x * my - VIEW.x * D,
    y: target.y + RIGHT.y * mx + UP.y * my - VIEW.y * D,
    z: target.z + RIGHT.z * mx + UP.z * my - VIEW.z * D,
  };
};

/** Snaps to the world grid. */
export function snapToWorld(target: Readonly<Vec3>): SnappedView {
  const a = dot(target, RIGHT) * PPM;
  const b = dot(target, UP) * PPM;
  const texelX = Math.round(a);
  const texelY = Math.round(b);
  return {
    position: place(target, texelX + TIE_BREAK_X - a, texelY + TIE_BREAK_Y - b),
    texelX,
    texelY,
    phaseX: TIE_BREAK_X,
    phaseY: TIE_BREAK_Y,
    remainderX: a - texelX,
    remainderY: b - texelY,
  };
}

/**
 * Snaps to a grid that travels with a moving subject. The subject is drawn in its own layer with
 * this view, so it neither jitters against the scrolling world nor changes shape between texels.
 */
export function snapToSubject(target: Readonly<Vec3>, subject: Readonly<Vec3>): SnappedView {
  const a = dot(target, RIGHT) * PPM;
  const b = dot(target, UP) * PPM;
  const sa = dot(subject, RIGHT) * PPM;
  const sb = dot(subject, UP) * PPM;
  const gridX = sa - Math.round(sa - a);
  const gridY = sb - Math.round(sb - b);
  return {
    position: place(target, gridX - a, gridY - b),
    texelX: Math.round(gridX),
    texelY: Math.round(gridY),
    phaseX: gridX - Math.round(gridX),
    phaseY: gridY - Math.round(gridY),
    remainderX: a - gridX,
    remainderY: b - gridY,
  };
}

/** No snapping at all: kept so the debug panel can show what the grid is fixing. */
export function unsnapped(target: Readonly<Vec3>): SnappedView {
  const a = dot(target, RIGHT) * PPM;
  const b = dot(target, UP) * PPM;
  return {
    position: place(target, 0, 0),
    texelX: Math.round(a),
    texelY: Math.round(b),
    phaseX: a - Math.round(a),
    phaseY: b - Math.round(b),
    remainderX: 0,
    remainderY: 0,
  };
}

/** Largest texel window (at most 480x270) that fills a window of this shape, and its scale. */
export function fitWindow(width: number, height: number): { scale: number; viewWidth: number; viewHeight: number } {
  const scale = Math.max(width / cfg.baseWidth, height / cfg.baseHeight);
  return { scale, viewWidth: width / scale, viewHeight: height / scale };
}
