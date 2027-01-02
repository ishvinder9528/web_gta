import { type Vec3 } from '../core/math';
import { regionIndex } from '../render/SpriteBatch';
import { REST, Skeleton, stride, type Pose } from './Pose';
import { ball, limb, SpriteAtlasData, type Blob, type Figure, type Frame } from '../render/SpriteRaster';

/** She turns in finer steps than anybody else in the street. */
export const DIRECTIONS = 16;
const CELL_W = 40, CELL_H = 42;

/** Frames per clip. */
export const CLIPS = { idle: 4, walk: 12, run: 12, roll: 8, vault: 4, swim: 6, fall: 1, ride: 1, caught: 1, down: 1, aim: 1, aimWalk: 8, punch: 6, swing: 9 } as const;
export type Clip = keyof typeof CLIPS;

const R = {
  skin: regionIndex('skin'), hair: regionIndex('hair'), coat: regionIndex('primary'), trim: regionIndex('secondary'),
  belt: regionIndex('belt'), legs: regionIndex('legs'), boots: regionIndex('boots'), metal: regionIndex('metal'),
  scarf: regionIndex('accent'), eyes: regionIndex('eyes'), shirt: regionIndex('spare'), gold: regionIndex('fruit'), lips: regionIndex('bark'), shine: regionIndex('leafDark'),
};
/** Half-width of the coat from its hem to her shoulders: it flares, nips in at the belt, and squares off. */
const COAT = [0.225, 0.212, 0.19, 0.162, 0.15, 0.162, 0.184, 0.192, 0.165], HEM = 0.6, HEAD = 1.1;

function build(pose: Pose, wrench = false): Blob[] {
  const b: Blob[] = [];
  const bones = new Skeleton(pose), up = (x: number, y: number, z: number): Vec3 => bones.up(x, y, z);
  const put = (p: Vec3, r: number, region: number, lift = 0): void => { b.push(ball(p.x, p.y, p.z, r, region, lift)); };
  const oval = (c: Vec3, x: number, y: number, z: number, region: number, lift = 0): void => { b.push({ c, r: { x, y, z }, region, lift }); };

  for (const i of [0, 1] as const) {
    const { hip, knee, foot } = bones.leg(i), shin = { x: knee.x, y: knee.y * 0.5 + foot.y * 0.5, z: knee.z * 0.5 + foot.z * 0.5 };
    b.push(...limb(hip, knee, 0.095, 0.078, R.legs), ...limb(knee, shin, 0.076, 0.07, R.legs));
    b.push(...limb(shin, foot, 0.082, 0.078, R.boots));
    put(shin, 0.088, R.trim, 0.01);
    oval({ x: foot.x, y: foot.y - 0.01, z: foot.z + 0.08 }, 0.076, 0.07, 0.125, R.boots);
  }

  // A short raincoat, nipped in at the waist and open over a pale kurta.
  COAT.forEach((w, i) => oval(up(0, HEM + (i / 8) * (1.19 - HEM), 0), w, 0.075, w * 0.74, i === 0 ? R.trim : R.coat));
  for (let i = 0; i < 5; i++) oval(up(0, 0.87 + i * 0.075, 0.12), 0.05 + i * 0.008, 0.05, 0.05, R.shirt, 0.04);
  // Its tails lift behind her when she moves.
  const blown = Math.abs(pose.braid);
  for (const x of [0.1, -0.1]) for (let i = 0; i < 3; i++) oval(up(x + pose.braid * 0.02 * i, HEM - 0.01 - 0.04 * i, -0.12 - (0.02 + 0.08 * blown) * i), 0.105 - 0.012 * i, 0.055, 0.05, i === 2 ? R.trim : R.coat);

  // Tool belt, with a buckle, a pouch on the left and a wrench on the right.
  oval(up(0, 0.82, 0), 0.172, 0.036, 0.14, R.belt, 0.03);
  put(up(0, 0.82, 0.135), 0.042, R.gold, 0.07);
  oval(up(0.195, 0.73, 0), 0.055, 0.085, 0.09, R.belt, 0.03);
  b.push(...limb(up(-0.2, 0.82, -0.02), up(-0.215, 0.64, -0.02), 0.036, 0.036, R.metal, 0.03));

  // Sleeves rolled to the elbow.
  for (const i of [0, 1] as const) {
    const { shoulder, elbow, hand } = bones.arm(i, 0.2);
    put(shoulder, 0.092, R.coat);
    b.push(...limb(elbow, hand, 0.064, 0.056, R.skin));
    b.push(...limb(shoulder, elbow, 0.084, 0.076, R.coat));
    put(elbow, 0.08, R.trim, 0.012);
    put(hand, 0.066, R.skin, 0.03);
    if (i === 0) put({ x: elbow.x * 0.25 + hand.x * 0.75, y: elbow.y * 0.25 + hand.y * 0.75, z: elbow.z * 0.25 + hand.z * 0.75 }, 0.064, R.gold, 0.02);
    if (!wrench || i === 0) continue;
    // Carries on from the forearm.
    const d = { x: hand.x - elbow.x, y: hand.y - elbow.y, z: hand.z - elbow.z }, n = Math.hypot(d.x, d.y, d.z) || 1, end = { x: hand.x + (d.x / n) * 0.5, y: hand.y + (d.y / n) * 0.5, z: hand.z + (d.z / n) * 0.5 };
    b.push(...limb(hand, end, 0.05, 0.055, R.metal, 0.08), ball(end.x, end.y, end.z, 0.1, R.metal, 0.08));
  }

  // Dupatta: wound once round the neck, with both ends down her back.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    oval(up(Math.sin(a) * 0.12, 1.18 + 0.02 * Math.cos(a * 2), Math.cos(a) * 0.1), 0.066, 0.05, 0.062, R.scarf, 0.02);
  }
  for (const [x, far] of [[0.11, 5], [-0.09, 4]] as const) for (let i = 0; i < far; i++) {
    const t = i / 4;
    oval(up(x + Math.sin(pose.braid + t * 2) * 0.05 * t, 1.17 - 0.09 * i, -0.14 - 0.035 * i - blown * 0.1 * t), 0.06, 0.062, 0.035, R.scarf, 0.03);
  }

  // The head is drawn large, because at this size a face has to be.
  const neck = 1.25, face = (x: number, y: number, z: number): Vec3 => up(x * HEAD, neck + (y - neck) * HEAD, z * HEAD);
  const on = (x: number, y: number, z: number, rx: number, ry: number, rz: number, region: number, lift = 0): void => oval(face(x, y, z), rx * HEAD, ry * HEAD, rz * HEAD, region, lift);
  b.push({ c: face(0, 1.44, 0.08), r: { x: 0.2 * HEAD, y: 0.24 * HEAD, z: 0.185 * HEAD }, region: R.skin, even: true });
  on(0, 1.535, -0.1, 0.215, 0.2, 0.17, R.hair);
  // A fringe swept to one side, locks in front of the ears, and a red band over the top.
  on(0.07, 1.69, 0.06, 0.12, 0.04, 0.09, R.hair, 0.01);
  on(-0.12, 1.66, 0.06, 0.08, 0.055, 0.08, R.hair, 0.01);
  for (const x of [0.2, -0.2]) on(x, 1.47, -0.02, 0.032, 0.14, 0.05, R.hair);
  for (let i = 0; i <= 8; i++) {
    const a = (i / 8 - 0.5) * Math.PI * 0.95;
    on(Math.sin(a) * 0.2, 1.54 + Math.cos(a) * 0.19, -0.03, 0.04, 0.04, 0.04, R.scarf, 0.03);
  }
  on(0.07, 1.68, -0.15, 0.09, 0.05, 0.06, R.shine, 0.03);
  for (const x of [0.09, -0.09]) {
    on(x, 1.51, 0.17, 0.038, 0.068, 0.03, R.eyes, 0.14);
    on(x * 2.15, 1.38, 0.03, 0.03, 0.04, 0.03, R.gold, 0.05);
  }
  on(0, 1.37, 0.22, 0.055, 0.03, 0.03, R.lips, 0.1);

  // One long plait, tied off in red.
  for (let i = 0; i < 8; i++) {
    const t = i / 7;
    put(up(Math.sin(pose.braid) * 0.16 * t - 0.02, 1.45 - 0.62 * t, -0.25 - 0.04 * Math.sin(t * 3) - blown * 0.14 * t), 0.088 - 0.026 * t, i === 6 ? R.scarf : R.hair, 0.05);
  }
  return b;
}

/** Both hands forward on a gun. The weapon itself is a sprite of its own. */
const raised = (pose: Pose): Pose => ({ ...pose, arms: [1.15, 1.35], elbows: [0.35, 0.1], armSpread: 0 });

function gait(...how: Parameters<typeof stride>): Figure {
  const { pose, rise } = stride(...how);
  // The shoulders swing against the hips, and the hands come up when she runs.
  return { blobs: build({ ...pose, armSpread: 0.055 }), offset: { x: 0, y: rise, z: 0 } };
}

const PAINT: Record<Clip, (t: number) => Figure> = {
  idle: (t) => {
    // Breathing out, and the weight going from one foot to the other.
    const a = Math.sin(t * Math.PI * 2), low = (1 - Math.cos(t * Math.PI * 2)) / 2;
    return { blobs: build({ ...REST, sink: 0.035 * low, hips: [0.06 + 0.04 * a, -0.06 + 0.04 * a], knees: [0.06 * low, 0.12 * low], arms: [0.04, 0.08], elbows: [0.25, 0.3 + 0.1 * low], braid: 0.22 * a }) };
  },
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
