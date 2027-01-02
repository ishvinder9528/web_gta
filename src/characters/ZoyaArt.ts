import { type Vec3 } from '../core/math';
import { regionIndex } from '../render/SpriteBatch';
import { REST, Skeleton, stride, type Pose } from './Pose';
import { ball, limb, SpriteAtlasData, type Blob, type Figure, type Frame } from '../render/SpriteRaster';

export const DIRECTIONS = 8;
const CELL_W = 40, CELL_H = 42;

/** Frames per clip. */
export const CLIPS = { idle: 2, walk: 8, run: 8, roll: 8, vault: 4, swim: 6, fall: 1, ride: 1, caught: 1, down: 1, aim: 1, aimWalk: 8, punch: 6, swing: 9 } as const;
export type Clip = keyof typeof CLIPS;

const R = {
  skin: regionIndex('skin'), hair: regionIndex('hair'), coat: regionIndex('primary'), trim: regionIndex('secondary'),
  belt: regionIndex('belt'), legs: regionIndex('legs'), boots: regionIndex('boots'), metal: regionIndex('metal'),
  scarf: regionIndex('accent'), eyes: regionIndex('eyes'), shirt: regionIndex('spare'), gold: regionIndex('fruit'), lips: regionIndex('bark'), shine: regionIndex('leafDark'),
};
/** Half-width of the coat from its hem to her shoulders: it flares, nips in at the belt, and squares off. */
const COAT = [0.265, 0.25, 0.225, 0.19, 0.172, 0.185, 0.205, 0.212, 0.185];

function build(pose: Pose, wrench = false): Blob[] {
  const b: Blob[] = [];
  const bones = new Skeleton(pose), up = (x: number, y: number, z: number): Vec3 => bones.up(x, y, z);
  const put = (p: Vec3, r: number, region: number, lift = 0): void => { b.push(ball(p.x, p.y, p.z, r, region, lift)); };
  const oval = (c: Vec3, x: number, y: number, z: number, region: number, lift = 0): void => { b.push({ c, r: { x, y, z }, region, lift }); };

  for (const i of [0, 1] as const) {
    const { hip, knee, foot } = bones.leg(i), shin = { x: knee.x, y: knee.y * 0.55 + foot.y * 0.45, z: knee.z * 0.55 + foot.z * 0.45 };
    b.push(...limb(hip, knee, 0.1, 0.082, R.legs), ...limb(knee, shin, 0.08, 0.075, R.legs));
    b.push(...limb(shin, foot, 0.088, 0.08, R.boots));
    put(shin, 0.095, R.trim, 0.01);
    oval({ x: foot.x, y: foot.y - 0.01, z: foot.z + 0.08 }, 0.078, 0.07, 0.125, R.boots);
  }

  // Raincoat, open at the top over a pale kurta.
  COAT.forEach((w, i) => oval(up(0, 0.5 + (i / 8) * 0.69, 0), w, 0.085, w * 0.76, i === 0 ? R.trim : R.coat));
  for (let i = 0; i < 4; i++) oval(up(0, 0.96 + i * 0.07, 0.125), 0.035 + i * 0.013, 0.05, 0.05, R.shirt, 0.04);
  for (const x of [0.085, -0.085]) oval(up(x, 1.15, 0.1), 0.05, 0.085, 0.06, R.trim, 0.05);
  // The coat falls open below the belt.
  for (let i = 0; i < 3; i++) oval(up(0, 0.54 + i * 0.08, 0.17), 0.02 + 0.008 * (2 - i), 0.05, 0.05, R.trim, 0.04);

  // Tool belt with a wrench on the right hip and pouches on the left.
  oval(up(0, 0.84, 0), 0.196, 0.042, 0.155, R.belt, 0.03);
  put(up(0, 0.84, 0.15), 0.034, R.gold, 0.06);
  put(up(0.19, 0.77, 0.08), 0.07, R.belt, 0.03);
  put(up(0.205, 0.77, -0.05), 0.066, R.belt, 0.03);
  b.push(...limb(up(-0.215, 0.84, 0.02), up(-0.235, 0.63, 0.02), 0.04, 0.04, R.metal, 0.05));

  for (const i of [0, 1] as const) {
    const { shoulder, elbow, hand } = bones.arm(i, 0.212);
    put(shoulder, 0.092, R.coat);
    b.push(...limb(shoulder, elbow, 0.082, 0.07, R.coat));
    b.push(...limb(elbow, hand, 0.07, 0.062, R.coat));
    const cuff = { x: elbow.x + (hand.x - elbow.x) * 0.72, y: elbow.y + (hand.y - elbow.y) * 0.72, z: elbow.z + (hand.z - elbow.z) * 0.72 };
    put(cuff, 0.074, R.trim, 0.01);
    put(hand, 0.063, R.skin, 0.03);
    if (!wrench || i === 0) continue;
    // Carries on from the forearm.
    const d = { x: hand.x - elbow.x, y: hand.y - elbow.y, z: hand.z - elbow.z }, n = Math.hypot(d.x, d.y, d.z) || 1, end = { x: hand.x + (d.x / n) * 0.5, y: hand.y + (d.y / n) * 0.5, z: hand.z + (d.z / n) * 0.5 };
    b.push(...limb(hand, end, 0.05, 0.055, R.metal, 0.08), ball(end.x, end.y, end.z, 0.1, R.metal, 0.08));
  }

  // Dupatta: wound once round the neck, with both ends down her back.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    oval(up(Math.sin(a) * 0.115, 1.235 + 0.02 * Math.cos(a * 2), Math.cos(a) * 0.1), 0.066, 0.056, 0.062, R.scarf, 0.02);
  }
  for (const [x, far] of [[0.1, 5], [-0.07, 4]] as const) for (let i = 0; i < far; i++) {
    const t = i / 4;
    oval(up(x + Math.sin(pose.braid + t * 2) * 0.05 * t, 1.19 - 0.1 * i, -0.15 - 0.035 * i - Math.abs(pose.braid) * 0.07 * t), 0.06, 0.065, 0.035, R.scarf, 0.03);
  }

  // Head: hair is a shell set back from the face, parted to one side.
  oval(up(0, 1.455, 0.05), 0.19, 0.205, 0.185, R.skin);
  oval(up(0, 1.36, 0.075), 0.12, 0.09, 0.12, R.skin);
  oval(up(0, 1.525, -0.055), 0.212, 0.2, 0.195, R.hair);
  oval(up(0.085, 1.64, 0.085), 0.13, 0.07, 0.1, R.hair);
  oval(up(-0.11, 1.62, 0.08), 0.1, 0.075, 0.1, R.hair);
  for (const x of [0.185, -0.185]) oval(up(x, 1.49, 0.06), 0.04, 0.12, 0.07, R.hair, 0.01);
  oval(up(0.06, 1.7, -0.02), 0.1, 0.035, 0.07, R.shine, 0.03);
  for (const x of [0.078, -0.078]) {
    oval(up(x, 1.475, 0.215), 0.036, 0.046, 0.035, R.eyes, 0.12);
    put(up(x * 2.45, 1.385, 0.06), 0.03, R.gold, 0.08);
  }
  oval(up(0, 1.365, 0.205), 0.045, 0.018, 0.03, R.lips, 0.1);

  // One long plait, tied off in red.
  for (let i = 0; i < 7; i++) {
    const t = i / 6;
    put(up(Math.sin(pose.braid) * 0.15 * t - 0.02, 1.43 - 0.58 * t, -0.24 - 0.04 * Math.sin(t * 3) - Math.abs(pose.braid) * 0.08 * t), 0.082 - 0.022 * t, i === 5 ? R.scarf : R.hair, 0.05);
  }
  return b;
}

/** Both hands forward on a gun. The weapon itself is a sprite of its own. */
const raised = (pose: Pose): Pose => ({ ...pose, arms: [1.15, 1.35], elbows: [0.35, 0.1], armSpread: 0 });

function gait(...how: Parameters<typeof stride>): Figure {
  const { pose, rise } = stride(...how);
  return { blobs: build(pose), offset: { x: 0, y: rise, z: 0 } };
}

const PAINT: Record<Clip, (t: number) => Figure> = {
  idle: (t) => ({ blobs: build({ ...REST, sink: t < 0.5 ? 0 : 0.035, arms: [0.05, 0.05], braid: t < 0.5 ? 0 : 0.2 }) }),
  walk: (t) => gait(t, 0.55, 0.7, 0.55, 0.3, 0.05),
  run: (t) => gait(t, 0.95, 1.35, 1.0, 1.25, 0.24),
  roll: (t) => ({
    blobs: build({ ...REST, hips: [1.7, 1.5], knees: [2.2, 2.0], arms: [1.0, 1.0], elbows: [1.4, 1.4], lean: 0.75, sink: 0.05 }),
    pitch: t * Math.PI * 2,
    pivotY: 0.74,
    offset: { x: 0, y: -0.2, z: -0.1 },
  }),
  vault: (t) => ({
    blobs: build({ ...REST, hips: [1.45 - t * 0.7, 0.9 - t], knees: [1.3 - t * 0.9, 1.5 - t], arms: [0.9 - t * 1.4, 0.9 - t * 1.4], elbows: [0.2, 0.2], armSpread: 0.13, lean: 0.55 - t * 0.35, braid: 0.9 }),
  }),
  swim: (t) => {
    const a = t * Math.PI * 2;
    return {
      blobs: build({ ...REST, hips: [Math.sin(a) * 0.4, -Math.sin(a) * 0.4], arms: [1.5 + Math.sin(a) * 0.85, 1.5 - Math.sin(a) * 0.85], elbows: [0.35, 0.35], armSpread: 0.12, lean: 0.3, braid: Math.sin(a) }),
    };
  },
  // Seated, hands forward on the bars or the wheel.
  ride: () => ({ blobs: build({ ...REST, hips: [1.3, 1.3], knees: [1.35, 1.35], arms: [1.05, 1.05], elbows: [0.25, 0.25], armSpread: 0.03, lean: 0.12, braid: 0.5 }) }),
  aim: () => ({ blobs: build(raised({ ...REST, hips: [0.2, -0.2], knees: [0.15, 0.1], lean: 0.05 })) }),
  aimWalk: (t) => {
    const { pose, rise } = stride(t, 0.5, 0.65, 0, 0, 0.06);
    return { blobs: build(raised(pose)), offset: { x: 0, y: rise, z: 0 } };
  },
  // Left, right, then a big right. Two frames each: drawn back, and out.
  punch: (t) => {
    const n = Math.round(t * CLIPS.punch), blow = Math.floor(n / 2), out = n % 2 === 1, right = blow !== 0, far = blow === 2 ? 1.75 : 1.5;
    const jab: [number, number] = out ? [far, 0.05] : [-0.5, 1.9], guard: [number, number] = [0.8, 1.7];
    return { blobs: build({ ...REST, arms: right ? [guard[0], jab[0]] : [jab[0], guard[0]], elbows: right ? [guard[1], jab[1]] : [jab[1], guard[1]], armSpread: 0.03, lean: out ? 0.28 : 0.02, hips: out ? [0.5, -0.45] : [0.2, -0.2], knees: [0.4, 0.15], braid: out ? 0.9 : 0 }) };
  },
  // Across, back, then over the top. Three frames each.
  swing: (t) => {
    const n = Math.round(t * CLIPS.swing), blow = Math.floor(n / 3), k = n % 3, over = blow === 2;
    const from = over ? 2.9 : blow === 0 ? 2.3 : 0.4, to = over ? 0.7 : blow === 0 ? 0.9 : 1.9, swing = from + (to - from) * (k / 2);
    return { blobs: build({ ...REST, arms: [0.5, swing], elbows: [1.2, 0.15], armSpread: over ? 0.03 : 0.12, lean: over ? 0.1 + k * 0.17 : 0.12 + k * 0.05, hips: [0.45, -0.4], knees: [0.4, 0.15], braid: k * 0.5 }, true) };
  },
  // Hands up.
  caught: () => ({ blobs: build({ ...REST, arms: [2.7, 2.7], elbows: [0.5, 0.5], armSpread: 0.1, sink: 0.03 }) }),
  down: () => ({
    blobs: build({ ...REST, hips: [0.25, -0.05], knees: [0.5, 0.1], arms: [0.5, -0.3], armSpread: 0.2 }), pitch: -Math.PI / 2, pivotY: 0.75, offset: { x: 0, y: -0.58, z: 0.3 },
  }),
  fall: () => ({ blobs: build({ ...REST, hips: [0.5, -0.3], knees: [0.7, 0.5], arms: [1.5, -1.0], elbows: [0.4, 0.4], armSpread: 0.16, braid: 1 }) }),
};

export interface ActorArt {
  atlas: SpriteAtlasData;
  frame(clip: Clip, index: number, direction: number): Frame;
}

export function drawZoya(): ActorArt {
  const total = Object.values(CLIPS).reduce((a, n) => a + n, 0);
  const atlas = new SpriteAtlasData(total * CELL_W, DIRECTIONS * CELL_H);
  const frames = new Map<Clip, Frame[][]>();
  let column = 0;
  for (const clip of Object.keys(CLIPS) as Clip[]) {
    const list: Frame[][] = [];
    for (let i = 0; i < CLIPS[clip]; i++, column++) {
      const figure = PAINT[clip](i / CLIPS[clip]);
      list.push(Array.from({ length: DIRECTIONS }, (_, d) => {
        const frame: Frame = { x: column * CELL_W, y: d * CELL_H, width: CELL_W, height: CELL_H, anchorX: CELL_W / 2, anchorY: 9 };
        atlas.draw(figure, (d / DIRECTIONS) * Math.PI * 2, frame);
        return frame;
      }));
    }
    frames.set(clip, list);
  }
  return {
    atlas,
    frame(clip, index, direction) {
      const list = frames.get(clip) as Frame[][];
      const row = list[((index % list.length) + list.length) % list.length] as Frame[];
      return row[((direction % DIRECTIONS) + DIRECTIONS) % DIRECTIONS] as Frame;
    },
  };
}
