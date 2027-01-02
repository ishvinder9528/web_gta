import { Color, SRGBColorSpace } from 'three';
import type { Vec3 } from '../core/math';
import { regionIndex, type RegionColors } from '../render/SpriteBatch';
import { ball, limb, SpriteAtlasData, type Blob, type Figure, type Frame } from '../render/SpriteRaster';
import cast from '../data/cast.json';
import { CITY } from '../data/city';
import delhi from '../data/delhi/cast.json';
import delhiOutfits from '../data/delhi/outfits.json';
import kesarOutfits from '../data/outfits.json';
import uniforms from '../data/uniforms.json';
import { REST, Skeleton, stride, type Pose } from './Pose';

/** Frames per clip. */
export const PEOPLE_CLIPS = { idle: 4, walk: 8, run: 8, talk: 4, phone: 1, shove: 1, ride: 1, tumble: 2, down: 1, aim: 1, grab: 1, crouch: 1, reel: 1, pray: 1, sit: 2, dance: 4, bat: 1, throw: 1 } as const;
export type PeopleClip = keyof typeof PEOPLE_CLIPS;

const BODIES = ['slim', 'broad', 'draped', 'shirt', 'kurta', 'kameez'] as const;
const HAIR = ['short', 'long', 'bun', 'curly'] as const;
const HEADWEAR = ['cap', 'wrap', 'straw', 'hood', 'helmet'] as const;
const BAGS = ['satchel', 'backpack', 'basket', 'sidearm'] as const;
/** The right arm is a layer too, because it either swings or holds up an umbrella. */
const HANDS = ['arm', 'bare', 'umbrella'] as const;
const FACE = ['beard'] as const;
type Sheet = (typeof BODIES)[number] | (typeof HAIR)[number] | (typeof HEADWEAR)[number] | (typeof BAGS)[number] | (typeof HANDS)[number] | (typeof FACE)[number];

/** One way of dressing. Everyone in the street is one of these rows. */
export interface Outfit {
  name: string;
  body: (typeof BODIES)[number];
  hair: (typeof HAIR)[number] | null;
  headwear: (typeof HEADWEAR)[number] | null;
  bag: (typeof BAGS)[number] | null;
  umbrella: boolean;
  beard?: boolean;
  colors: Record<keyof typeof SLOTS, string>;
}

/** Names used in the outfit table, and the palette column each one recolours. */
const SLOTS = {
  skin: 'skin', hair: 'hair', top: 'primary', trim: 'secondary', legs: 'legs', shoes: 'boots', drape: 'spare',
  hat: 'accent', band: 'fruit', bag: 'belt', strap: 'bark', umbrella: 'leaf', panel: 'leafDark',
} as const;
const SHARED: RegionColors = { eyes: '#1c1628', metal: '#b9d3d0' };

/** People with a job in a story keep the clothes it describes. */
const staff = new Set(CITY.missions.fleet.flatMap((f) => ('driver' in f && f.driver ? [f.driver as string] : [])));
const outfits = CITY.id === 'delhi' ? [...delhiOutfits, ...kesarOutfits.filter((o) => staff.has(o.name))] : kesarOutfits;
/** How many rows are ordinary clothes. The police's uniforms follow them, then the people with names. */
export const CIVILIANS = outfits.length;
/** Whoever lives in both cities dresses the same in both. */
const visitors = delhi.filter((c) => !cast.some((k) => k.id === c.id));
export const OUTFITS = [...outfits, ...uniforms, ...[...cast, ...visitors].flatMap((c) => c.outfit ?? [])] as unknown as Outfit[];
export const outfitNamed = (name: string): number => OUTFITS.findIndex((o) => o.name === name);
export const UNIFORM = { constable: CIVILIANS, armed: CIVILIANS + 1 } as const;
/** One palette row per outfit. */
export const outfitPalette = (): RegionColors[] =>
  OUTFITS.map(({ colors }) => ({ ...SHARED, ...Object.fromEntries(Object.entries(SLOTS).map(([slot, region]) => [region, colors[slot as keyof typeof SLOTS]])) }));

/** How many ways each outfit is worn: as the table says, and in other colours by other people. */
export const VARIETIES = 4;
const SKINS = ['#8a5434', '#a96a42', '#c98f62', '#b87a4c', '#6f4129', '#d8a27a'], HAIRS = ['#1f1a2b', '#2e1d1c', '#8a8488'], PALE = ['#dfe9f2', '#f2dfd6', '#e6eed6'];
const GREYING = new Set(['broad', 'draped', 'kurta']);
const TURNS = [55, 165, 255];

/** The same cloth from another bolt: another hue, or for white, another tint. */
function another(color: string, turn: number): string {
  const c = new Color(color), hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl, SRGBColorSpace);
  if (hsl.l > 0.8) return PALE[turn] as string;
  return `#${c.setHSL((hsl.h + (TURNS[turn] as number) / 360) % 1, hsl.s * 0.78, hsl.l, SRGBColorSpace).getHexString(SRGBColorSpace)}`;
}

/** Palette rows for the street: every outfit as it stands, then every outfit in each of its other colours. */
export function streetPalette(): RegionColors[] {
  const plain = outfitPalette(), rows = [...plain];
  for (let turn = 0; turn < VARIETIES - 1; turn++) plain.forEach((row, i) => {
    const o = OUTFITS[i] as Outfit, { primary = '', legs = '', spare = '', accent = '', leaf = '' } = row;
    rows.push({
      ...row, skin: SKINS[(i * 5 + turn * 2 + 1) % SKINS.length] as string, hair: HAIRS[(i + turn) % (GREYING.has(o.body) ? 3 : 2)] as string,
      primary: another(primary, turn), legs: o.body === 'draped' || o.body === 'kameez' ? another(legs, turn) : legs, spare: another(spare, turn), accent: another(accent, turn), leaf: another(leaf, turn),
    });
  });
  return rows;
}

/** The palette row for one person. Uniforms, and people with a name or a job in a story, always look the same. */
export function rowFor(outfit: number, who: number): number {
  if (outfit >= CIVILIANS || staff.has(OUTFITS[outfit]?.name ?? '')) return outfit;
  return outfit + (Math.imul(Math.floor(who) + 7, 2654435761) >>> 30) % VARIETIES * OUTFITS.length;
}

const R = Object.fromEntries(['skin', 'hair', 'primary', 'secondary', 'belt', 'legs', 'boots', 'metal', 'accent', 'eyes', 'leaf', 'leafDark', 'bark', 'fruit', 'spare'].map((n) => [n, regionIndex(n)])) as Record<
  'skin' | 'hair' | 'primary' | 'secondary' | 'belt' | 'legs' | 'boots' | 'metal' | 'accent' | 'eyes' | 'leaf' | 'leafDark' | 'bark' | 'fruit' | 'spare', number>;

const CELL_W = 34, CELL_H = 42, ANCHOR_Y = 9;
const DIRECTIONS = 8;
const COLUMNS = Object.values(PEOPLE_CLIPS).reduce((a, n) => a + n, 0);

const oval = (c: Vec3, x: number, y: number, z: number, region: number, lift = 0): Blob => ({ c, r: { x, y, z }, region, lift });

function arm(bones: Skeleton, i: 0 | 1, short = false, thick = 0.082): Blob[] {
  const { shoulder, elbow, hand } = bones.arm(i, 0.225);
  // Short sleeves end above the elbow, with a watch on the left wrist.
  if (short) return [
    ...limb(elbow, hand, 0.068, 0.058, R.skin), ...limb(shoulder, { x: (shoulder.x + elbow.x * 2) / 3, y: (shoulder.y + elbow.y * 2) / 3, z: (shoulder.z + elbow.z * 2) / 3 }, thick + 0.01, thick + 0.004, R.primary, 0.01),
    ball(hand.x, hand.y, hand.z, 0.068, R.skin, 0.03), ...(i === 0 ? [ball(hand.x + (elbow.x - hand.x) * 0.3, hand.y + (elbow.y - hand.y) * 0.3, hand.z + (elbow.z - hand.z) * 0.3, 0.07, R.metal, 0.02)] : []),
  ];
  return [...limb(shoulder, elbow, thick + 0.01, thick, R.primary), ...limb(elbow, hand, thick - 0.008, thick - 0.016, R.primary), ball(hand.x, hand.y, hand.z, 0.07, R.skin, 0.03)];
}

/** Heads are drawn large and brought down to size about the neck, with everything worn on them. */
const HEAD = 0.87;
function head(k: Skeleton, blobs: Blob[]): Blob[] {
  const n = k.up(0, 1.27, 0), to = (a: number, b: number): number => a + (b - a) * HEAD;
  return blobs.map((b) => ({ ...b, c: { x: to(n.x, b.c.x), y: to(n.y, b.c.y), z: to(n.z, b.c.z) }, r: { x: b.r.x * HEAD, y: b.r.y * HEAD, z: b.r.z * HEAD } }));
}
const ON_HEAD = new Set<string>([...HAIR, ...HEADWEAR, 'beard', 'basket']);

/** Body, face and left arm. Everything else is a layer. */
function body(kind: (typeof BODIES)[number], bones: Skeleton): Blob[] {
  const b: Blob[] = [], up = (x: number, y: number, z: number): Vec3 => bones.up(x, y, z), wide = kind === 'broad' ? 1.18 : 1, gown = kind === 'kurta' || kind === 'kameez';
  for (const i of [0, 1] as const) {
    const { hip, knee, foot } = bones.leg(i), bare = kind === 'broad';
    b.push(...limb(hip, knee, (gown ? 0.095 : 0.105) * wide, gown ? 0.08 : 0.09, R.legs), ...limb(knee, foot, bare ? 0.07 : 0.085, bare ? 0.06 : 0.075, bare ? R.skin : R.legs));
    b.push(ball(foot.x, foot.y, foot.z, 0.08, R.boots), ball(foot.x, foot.y - 0.02, foot.z + 0.09, 0.08, R.boots));
    if (kind !== 'draped') continue;
    // Cloth hangs from the hips and follows each knee, so the skirt sways as they walk.
    for (let k = 0; k <= 5; k++) {
      const t = k / 5, follow = 0.6 * t;
      b.push(oval({ x: hip.x * (0.7 + 0.25 * t), y: hip.y - 0.44 * t, z: (foot.z * 0.55 + knee.z * 0.45) * follow }, 0.15 + 0.035 * t, 0.07, 0.15 + 0.03 * t, k === 5 ? R.secondary : R.legs, 0.04));
    }
  }
  const low = { slim: 0.5, broad: 0.62, draped: 0.66, shirt: 0.64, kurta: 0.4, kameez: 0.38 }[kind];
  for (let i = 0; i <= 7; i++) {
    const t = i / 7, w = kind === 'kameez' ? 0.255 - 0.1 * Math.sin(Math.min(1, t * 1.25) * 1.75) + 0.05 * t : (kind === 'slim' || kind === 'kurta' ? 0.235 - 0.045 * t : kind === 'shirt' ? 0.175 + 0.045 * t : 0.215 - 0.012 * Math.abs(t - 0.6)) * wide;
    b.push(oval(up(0, low + t * (1.17 - low), 0), w, 0.09, w * 0.78, i === 0 && (kind === 'slim' || gown) ? R.secondary : R.primary));
  }
  b.push(oval(up(0, 1.2, -0.02), 0.12, 0.06, 0.11, R.secondary));
  // Tucked in, with a belt and a pocket.
  if (kind === 'shirt') b.push(oval(up(0, 0.665, 0), 0.186, 0.035, 0.15, R.belt, 0.03), ball(up(0, 0.665, 0.14).x, up(0, 0.665, 0.14).y, up(0, 0.665, 0.14).z, 0.03, R.metal, 0.06), oval(up(0.09, 1.02, 0.15), 0.045, 0.04, 0.03, R.secondary, 0.03));
  // A dupatta across the front, with both ends down her back.
  if (kind === 'kameez') {
    for (let i = 0; i <= 8; i++) { const a = (i / 8 - 0.5) * Math.PI; b.push(oval(up(Math.sin(a) * 0.17, 1.19 - 0.13 * Math.cos(a), 0.06 + 0.12 * Math.cos(a)), 0.055, 0.055, 0.05, R.spare, 0.05)); }
    for (const x of [0.14, -0.14]) for (let i = 0; i < 6; i++) b.push(oval(up(x + Math.sin(bones.pose.braid) * 0.012 * i, 1.16 - 0.1 * i, -0.15 - 0.012 * i), 0.06, 0.07, 0.04, R.spare, 0.05));
  }
  if (kind === 'draped') for (let i = 0; i <= 8; i++) {
    // Over the left shoulder, across the front, and down the back.
    const t = i / 8;
    b.push(oval(up(0.17 - 0.32 * t, 1.17 - 0.42 * t, 0.12 + 0.07 * Math.sin(t * Math.PI)), 0.085, 0.07, 0.07, R.spare, 0.05));
    if (i < 6) b.push(oval(up(0.15 - 0.03 * i, 1.14 - 0.1 * i, -0.17), 0.1, 0.07, 0.05, R.spare, 0.05));
  }
  b.push(...arm(bones, 0, kind === 'shirt'));
  // A placket down the front of whatever they wear on top.
  if (kind !== 'draped' && kind !== 'kameez') for (let i = 0; i < 4; i++) b.push(oval(up(0, 0.9 + i * 0.085, 0.155), 0.026, 0.05, 0.04, R.secondary, 0.03));
  b.push(...head(bones, [
    { ...oval(up(0, 1.47, 0.05), 0.215, 0.235, 0.215, R.skin), even: true },
    ...[0.115, -0.115].map((x) => oval(up(x, 1.575, 0.18), 0.042, 0.075, 0.035, R.eyes, 0.15)),
    // A moustache on the broad ones, a mouth on the rest.
    kind === 'broad' ? oval(up(0, 1.425, 0.245), 0.105, 0.028, 0.04, R.hair, 0.1) : oval(up(0, 1.4, 0.24), 0.045, 0.02, 0.03, R.fruit, 0.08),
  ]));
  return b;
}

type Layer = Exclude<Sheet, (typeof BODIES)[number]>;
const LAYERS: Record<Layer, (bones: Skeleton) => Blob[]> = {
  arm: (k) => arm(k, 1),
  bare: (k) => arm(k, 1, true),
  umbrella: (k) => {
    const up = (x: number, y: number, z: number): Vec3 => k.up(x, y, z), hand = up(-0.2, 1.08, 0.24), top = up(-0.08, 2.1, 0);
    const b = [...limb(up(-0.225, 1.1, 0), up(-0.29, 0.94, 0.12), 0.09, 0.08, R.primary), ...limb(up(-0.29, 0.94, 0.12), hand, 0.076, 0.07, R.primary), ball(hand.x, hand.y, hand.z, 0.072, R.skin, 0.03)];
    b.push(...limb(hand, top, 0.022, 0.022, R.metal));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      for (const [out, drop, r] of [[0.2, 0.05, 0.19], [0.4, 0.16, 0.17]] as const) {
        b.push(oval({ x: top.x + Math.cos(a) * out, y: top.y - drop, z: top.z + Math.sin(a) * out }, r, 0.075, r, i % 2 ? R.leaf : R.leafDark));
      }
    }
    b.push(ball(top.x, top.y + 0.07, top.z, 0.04, R.metal, 0.05));
    return b;
  },
  beard: (k) => [oval(k.up(0, 1.34, 0.12), 0.17, 0.11, 0.14, R.hair, 0.02), oval(k.up(0, 1.24, 0.15), 0.1, 0.08, 0.08, R.hair, 0.03), oval(k.up(0, 1.425, 0.25), 0.11, 0.026, 0.04, R.hair, 0.1)],
  short: (k) => [oval(k.up(0, 1.58, -0.045), 0.245, 0.2, 0.225, R.hair), oval(k.up(0.04, 1.7, 0.09), 0.17, 0.07, 0.11, R.hair)],
  long: (k) => {
    const sway = Math.sin(k.pose.braid) * 0.05;
    return [oval(k.up(0, 1.57, -0.07), 0.262, 0.23, 0.225, R.hair), oval(k.up(0.05, 1.71, 0.07), 0.18, 0.07, 0.12, R.hair),
      oval(k.up(sway * 0.5, 1.33, -0.17), 0.22, 0.17, 0.1, R.hair), oval(k.up(sway, 1.14, -0.19), 0.17, 0.14, 0.07, R.hair)];
  },
  bun: (k) => [oval(k.up(0, 1.57, -0.06), 0.25, 0.215, 0.225, R.hair), oval(k.up(0, 1.7, 0.06), 0.18, 0.06, 0.12, R.hair), ball(0, k.up(0, 1.62, -0.33).y, k.up(0, 1.62, -0.33).z, 0.12, R.hair)],
  curly: (k) => [[0, 1.74, 0], [0.17, 1.66, 0.03], [-0.17, 1.66, 0.03], [0.2, 1.52, -0.1], [-0.2, 1.52, -0.1], [0, 1.62, -0.2], [0.1, 1.44, -0.2], [-0.1, 1.44, -0.2]].map(([x, y, z]) => {
    const p = k.up(x as number, y as number, z as number);
    return ball(p.x, p.y, p.z, 0.13, R.hair);
  }),
  cap: (k) => [oval(k.up(0, 1.66, -0.01), 0.262, 0.15, 0.25, R.accent, 0.02), oval(k.up(0, 1.69, 0.24), 0.17, 0.03, 0.12, R.fruit)],
  wrap: (k) => [oval(k.up(0, 1.67, -0.01), 0.29, 0.125, 0.275, R.accent, 0.03), oval(k.up(0, 1.77, -0.02), 0.22, 0.1, 0.21, R.accent, 0.03), oval(k.up(0.06, 1.7, 0.17), 0.14, 0.06, 0.12, R.fruit, 0.05)],
  straw: (k) => [oval(k.up(0, 1.67, 0), 0.43, 0.045, 0.41, R.accent, 0.02), oval(k.up(0, 1.73, 0), 0.3, 0.07, 0.29, R.accent, 0.02), oval(k.up(0, 1.8, 0), 0.17, 0.08, 0.16, R.accent, 0.02), oval(k.up(0, 1.75, 0), 0.235, 0.03, 0.225, R.fruit, 0.06)],
  hood: (k) => [oval(k.up(0, 1.55, -0.08), 0.29, 0.29, 0.25, R.accent), oval(k.up(0, 1.74, 0.07), 0.22, 0.09, 0.17, R.accent), oval(k.up(0, 1.26, -0.07), 0.24, 0.09, 0.2, R.fruit)],
  helmet: (k) => [oval(k.up(0, 1.66, 0), 0.285, 0.18, 0.275, R.accent, 0.02), oval(k.up(0, 1.62, 0.08), 0.29, 0.035, 0.29, R.accent, 0.04), oval(k.up(0, 1.82, 0), 0.05, 0.04, 0.24, R.fruit, 0.03)],
  satchel: (k) => {
    const b = [oval(k.up(0.3, 0.72, -0.03), 0.08, 0.13, 0.16, R.belt, 0.02), oval(k.up(0.33, 0.79, -0.03), 0.06, 0.05, 0.16, R.bark, 0.03)];
    for (let i = 0; i <= 8; i++) b.push(ball(-0.17 + 0.43 * (i / 8), k.up(0, 1.17 - 0.37 * (i / 8), 0).y, k.up(0, 1.17 - 0.37 * (i / 8), 0.19).z, 0.035, R.bark, 0.05));
    return b;
  },
  backpack: (k) => [oval(k.up(0, 0.98, -0.27), 0.18, 0.21, 0.12, R.belt), oval(k.up(0, 0.89, -0.36), 0.12, 0.09, 0.05, R.bark, 0.02), ...[0.13, -0.13].flatMap((x) => limb(k.up(x, 1.18, 0.1), k.up(x, 0.94, 0.19), 0.032, 0.032, R.bark, 0.05))],
  // In the hand when the arm is up, otherwise on the hip.
  sidearm: (k) => {
    if (k.pose.arms[1] < 1.2) return [oval(k.up(-0.27, 0.74, 0.02), 0.05, 0.11, 0.08, R.belt, 0.05)];
    const { elbow, hand } = k.arm(1, 0.225), d = { x: hand.x - elbow.x, y: hand.y - elbow.y, z: hand.z - elbow.z }, n = Math.hypot(d.x, d.y, d.z) || 1;
    const ahead = (m: number, rise: number): Vec3 => ({ x: hand.x + (d.x / n) * m, y: hand.y + (d.y / n) * m + rise, z: hand.z + (d.z / n) * m });
    return [...limb(ahead(0.02, 0.05), ahead(0.3, 0.06), 0.05, 0.042, R.belt, 0.1), ball(ahead(0.31, 0.06).x, ahead(0.31, 0.06).y, ahead(0.31, 0.06).z, 0.04, R.bark, 0.12)];
  },
  // Carried on the head, the way market porters do.
  basket: (k) => [oval(k.up(0, 1.83, 0), 0.26, 0.09, 0.25, R.belt, 0.04), oval(k.up(0, 1.91, 0), 0.3, 0.05, 0.29, R.bark, 0.04), ...[[0.1, 0.05], [-0.1, 0.02], [0, -0.12], [0.02, 0.14]].map(([x, z]) => { const p = k.up(x as number, 1.97, z as number); return ball(p.x, p.y, p.z, 0.09, R.fruit, 0.04); })],
};

interface Stance extends Omit<Figure, 'blobs'> {
  pose: Pose;
}

const STANCES: Record<PeopleClip, (t: number) => Stance> = {
  idle: (t) => {
    const a = Math.sin(t * Math.PI * 2), low = (1 - Math.cos(t * Math.PI * 2)) / 2;
    return { pose: { ...REST, sink: 0.03 * low, hips: [0.07 + 0.04 * a, -0.05 + 0.04 * a], knees: [0.05, 0.14 * low], arms: [0.05 + 0.04 * a, 0.05], elbows: [0.25, 0.35] } };
  },
  walk: (t) => moving(t, 0.5, 0.65, 0.45, 0.25, 0.04),
  run: (t) => moving(t, 0.95, 1.3, 1.0, 1.25, 0.24),
  talk: (t) => {
    // One hand, then both, then the other: nobody here talks with their hands still.
    const k = Math.floor(t * 4), arms = ([[0.1, 0.75], [0.35, 1.05], [0.6, 0.35], [0.8, 0.8]] as const)[k] ?? [0, 0], elbows = ([[0.3, 1.3], [0.9, 1.5], [1.2, 0.9], [1.1, 1.1]] as const)[k] ?? [0, 0];
    return { pose: { ...REST, arms: [...arms], elbows: [...elbows], armSpread: k === 3 ? 0.13 : 0.07, lean: k % 2 ? 0.04 : 0 } };
  },
  phone: () => ({ pose: { ...REST, arms: [0.05, 0.9], elbows: [0.2, 2.1], armSpread: 0.05 } }),
  shove: () => ({ pose: { ...REST, arms: [1.45, 1.45], elbows: [0.05, 0.05], lean: 0.25, hips: [0.45, -0.35], knees: [0.4, 0.1] } }),
  aim: () => ({ pose: { ...REST, arms: [1.25, 1.5], elbows: [0.25, 0.05], armSpread: 0.02, lean: 0.05, hips: [0.25, -0.2], knees: [0.15, 0.1] } }),
  grab: () => ({ pose: { ...REST, arms: [1.2, 1.35], elbows: [0.35, 0.25], armSpread: 0.03, lean: 0.2, hips: [0.35, -0.3], knees: [0.3, 0.1] } }),
  crouch: () => ({ pose: { ...REST, sink: 0.3, hips: [1.3, 0.5], knees: [1.9, 1.8], arms: [0.9, 1.0], elbows: [1.1, 1.0], lean: 0.35 } }),
  reel: () => ({ pose: { ...REST, hips: [0.5, -0.25], knees: [0.4, 0.3], arms: [1.0, -0.7], elbows: [0.7, 0.4], armSpread: 0.15, lean: -0.4 } }),
  pray: () => ({ pose: { ...REST, arms: [0.7, 0.7], elbows: [1.5, 1.5], armSpread: -0.11, lean: 0.1 } }),
  // Cross-legged on the floor, hands in the lap.
  sit: (t) => ({ pose: { ...REST, sink: t < 0.5 ? 0.54 : 0.55, hips: [1.45, 1.45], knees: [2.85, 2.85], arms: [0.35, 0.35], elbows: [0.95, 0.95], armSpread: -0.05 } }),
  // Both arms up, one knee after the other.
  dance: (t) => ({ pose: { ...REST, sink: t % 0.5 < 0.25 ? 0 : 0.05, arms: t % 0.5 < 0.25 ? [2.5, 2.2] : [2.1, 2.6], elbows: [0.5, 0.5], armSpread: 0.14, hips: t < 0.5 ? [0.7, -0.05] : [-0.05, 0.7], knees: t < 0.5 ? [1, 0.05] : [0.05, 1], lean: 0.02 } }),
  bat: () => ({ pose: { ...REST, arms: [1.7, 1.5], elbows: [0.3, 0.5], armSpread: -0.05, lean: 0.12, hips: [0.45, -0.3], knees: [0.5, 0.1] } }),
  throw: () => ({ pose: { ...REST, arms: [0.3, 2.9], elbows: [0.5, 0.1], armSpread: 0.05, lean: 0.14, hips: [0.6, -0.5], knees: [0.3, 0.2] } }),
  ride: () => ({ pose: { ...REST, hips: [1.3, 1.3], knees: [1.35, 1.35], arms: [1.05, 1.05], elbows: [0.25, 0.25], armSpread: 0.03, lean: 0.12 } }),
  tumble: (t) => ({ pose: { ...REST, hips: [0.9, 0.3], knees: [1, 0.6], arms: [2, -1.2], elbows: [0.5, 0.5], armSpread: 0.16 }, pitch: t < 0.5 ? -0.7 : -1.9, pivotY: 0.7, offset: { x: 0, y: -0.15, z: 0 } }),
  down: () => ({ pose: { ...REST, hips: [0.25, -0.05], knees: [0.5, 0.1], arms: [0.5, -0.3], armSpread: 0.2 }, pitch: -Math.PI / 2, pivotY: 0.75, offset: { x: 0, y: -0.58, z: 0.3 } }),
};

function moving(...how: Parameters<typeof stride>): Stance {
  const { pose, rise } = stride(...how);
  return { pose, offset: { x: 0, y: rise, z: 0 } };
}

export interface PeopleArt {
  atlas: SpriteAtlasData;
  frame(sheet: Sheet, clip: PeopleClip, index: number, direction: number): Frame;
}

/** Draws every body and every layer once, in grey areas that the outfit table colours in. */
export function drawPeople(): PeopleArt {
  const sheets: Sheet[] = [...BODIES, ...HANDS, ...FACE, ...HAIR, ...HEADWEAR, ...BAGS], half = Math.ceil(sheets.length / 2);
  const atlas = new SpriteAtlasData(COLUMNS * CELL_W * 2, half * DIRECTIONS * CELL_H);
  const cell = (sheet: Sheet, column: number, d: number): Frame => {
    const n = sheets.indexOf(sheet);
    return { x: (column + (n >= half ? COLUMNS : 0)) * CELL_W, y: ((n % half) * DIRECTIONS + d) * CELL_H, width: CELL_W, height: CELL_H, anchorX: CELL_W / 2, anchorY: ANCHOR_Y };
  };
  const first = {} as Record<PeopleClip, number>;
  let column = 0;
  for (const clip of Object.keys(PEOPLE_CLIPS) as PeopleClip[]) {
    first[clip] = column;
    for (let i = 0; i < PEOPLE_CLIPS[clip]; i++, column++) {
      const { pose, ...how } = STANCES[clip](i / PEOPLE_CLIPS[clip]), bones = new Skeleton(pose);
      const shapes = sheets.map((sheet) => ({ sheet, blobs: sheet in LAYERS ? (ON_HEAD.has(sheet) ? head(bones, LAYERS[sheet as Layer](bones)) : LAYERS[sheet as Layer](bones)) : body(sheet as (typeof BODIES)[number], bones) }));
      // The right-hand views are the left-hand ones mirrored, which saves drawing three of the eight.
      for (let d = 0; d <= DIRECTIONS / 2; d++) {
        let worn: Float32Array | undefined;
        for (const { sheet, blobs } of shapes) {
          const frame = cell(sheet, column, d), layer = sheet in LAYERS;
          const depth = atlas.draw({ blobs, ...how }, (d / DIRECTIONS) * Math.PI * 2, frame, layer ? worn : undefined);
          if (!layer) worn ??= depth;
          if (d > 0 && d < DIRECTIONS / 2) atlas.mirror(frame, cell(sheet, column, DIRECTIONS - d));
        }
      }
    }
  }
  return {
    atlas,
    frame: (sheet, clip, index, direction) => cell(sheet, first[clip] + (((index % PEOPLE_CLIPS[clip]) + PEOPLE_CLIPS[clip]) % PEOPLE_CLIPS[clip]), ((direction % DIRECTIONS) + DIRECTIONS) % DIRECTIONS),
  };
}

/** The sheets one person is drawn from, back to front. */
export function wornSheets(o: Outfit, raining: boolean): Sheet[] {
  const list: Sheet[] = [o.body, raining && o.umbrella ? 'umbrella' : o.body === 'shirt' ? 'bare' : 'arm'];
  if (o.hair) list.splice(1, 0, o.hair);
  if (o.beard) list.splice(1, 0, 'beard');
  if (o.headwear) list.splice(-1, 0, o.headwear);
  if (o.bag) list.splice(-1, 0, o.bag);
  return list;
}
