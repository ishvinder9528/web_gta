import { CITY } from '../data/city';
import type { FaceStyle } from '../render/MeshBuilder';
import { BodyKit, CHROME, DARK, RUBBER, type VehicleGeometry } from './BodyKit';
import type { ModelId, VehicleSpec } from './VehicleData';

const CREAM = '#e6dcc0', AMBER = '#e98a35', SEAT = '#6b4a3c', CANVAS = '#b9a878', TIMBER = '#a9794a', LEAD = '#7d8791';
const HOOD = CITY.look?.hood ?? CREAM;
/** Vehicles in Delhi are painted, garlanded and written on. */
const DELHI = CITY.look !== undefined;
const TAXI = '#2c2c36', YELLOW = '#f2c22e', MARIGOLD = ['#f2a12e', '#e8602a'];
const PAINTED = ['#f2c22e', '#2f8f4a', '#e0343c', '#2f6fb0', '#f4efe0'];

/** Low-poly model of a vehicle. Origin at ground level under the middle, facing +z. */
export function buildVehicle(spec: VehicleSpec, color: string, id: number): VehicleGeometry {
  const kit = new BodyKit(spec, color, id);
  MODELS[spec.id](kit);
  return kit.build();
}

/** Bumpers at both ends, which are always the first things to come off. */
function bumpers(k: BodyKit, y: number, color = CHROME, height = 0.13): void {
  for (const end of [1, -1]) k.loose(9, () => k.box(0, y, end * (k.L + 0.02), k.W * 1.9, height, 0.12, { color, id: k.id, outline: true }));
}

/** A door skin laid over each flank. */
function doors(k: BodyKit, x: number, low: number, high: number, rear: number, front: number): void {
  for (const side of [1, -1]) k.loose(16, () => {
    k.box(side * x, (low + high) / 2, (rear + front) / 2, 0.05, high - low, front - rear, k.paint);
    k.box(side * (x + 0.03), high - 0.12, rear + 0.16, 0.03, 0.05, 0.16, { color: CHROME, id: k.id });
  });
}

/** Yellow on anything that carries people or goods for money, and white on the rest. */
const FOR_HIRE = new Set<ModelId>(['rickshaw', 'erickshaw', 'van', 'truck', 'minibus', 'bus']);
function plate(k: BodyKit, y: number, z: number): void {
  const hire = FOR_HIRE.has(k.spec.id) || (DELHI && k.color === TAXI), out = z > 0 ? 0.045 : -0.045;
  k.box(0, y, z, 0.48, 0.15, 0.08, { color: hire ? YELLOW : '#f4efe0', id: k.id });
  for (const x of [-0.13, 0.03, 0.15]) k.box(x, y, z + out, x === 0.03 ? 0.14 : 0.08, 0.07, 0.01, { color: DARK, id: k.id });
}

/** A lemon and some chillies on a string under the bumper, against bad luck. */
function charm(k: BodyKit, x: number, y: number, z: number): void {
  if (!DELHI || k.id % 3 === 1) return;
  k.loose(1, () => {
    k.box(x, y, z, 0.1, 0.1, 0.06, { color: '#f2e03c', id: k.id });
    k.box(x, y - 0.13, z, 0.08, 0.16, 0.05, { color: '#3f9a3a', id: k.id });
  });
}

/** Flaps behind the back wheels. */
const mudflaps = (k: BodyKit, x: number, z: number): void => k.pair(x, 0.28, z, 0.3, 0.26, 0.04, { color: RUBBER, id: k.id });
/** A whip of wire on the roof, for a radio that gets one station. */
const aerial = (k: BodyKit, x: number, z: number): void => k.loose(1, () => k.box(x, k.H + 0.13, z, 0.05, 0.3, 0.04, { color: DARK, id: k.id }, -0.5));
const mirrors = (k: BodyKit, x: number, y: number, z: number, style: FaceStyle): void => k.pair(x, y, z, 0.16, 0.14, 0.1, style);

/** A string of marigolds, hung between two points on the front. */
function garland(k: BodyKit, half: number, y: number, z: number, sag: number): void {
  for (let i = 0; i <= 10; i++) {
    const t = i / 5 - 1;
    k.box(t * half, y - sag * (1 - t * t), z, half * 0.2, 0.09, 0.06, { color: MARIGOLD[i % 2] as string, id: k.id });
  }
}

/** Rails round a roof, and what has been tied down on it. */
function carrier(k: BodyKit, half: number, rear: number, front: number, loaded: boolean): void {
  const y = k.H + 0.07, mid = (rear + front) / 2, long = front - rear, steel: FaceStyle = { color: LEAD, id: k.id };
  k.loose(8, () => {
    k.pair(half, y, mid, 0.05, 0.06, long, steel);
    for (const z of [rear, mid, front]) k.box(0, y, z, half * 2, 0.05, 0.05, steel);
    if (!loaded) return;
    k.box(-0.18, y + 0.16, mid - 0.1, half * 1.1, 0.26, long * 0.66, { color: '#8f2f3f', id: k.id, outline: true });
    k.box(half * 0.55, y + 0.12, mid + 0.05, half * 0.6, 0.2, long * 0.5, { color: '#3f6f9f', id: k.id, outline: true });
  });
}

const MODELS: Record<ModelId, (k: BodyKit) => void> = {
  rickshaw(k) {
    const { L, W, H, paint, shade } = k;
    k.loft([{ z: -L + 0.05, low: 0.24, high: 0.38, wide: W - 0.06, narrow: W - 0.03 }, { z: 0.5, low: 0.24, high: 0.38, wide: W - 0.06, narrow: W - 0.03 }, { z: L - 0.1, low: 0.26, high: 0.38, wide: 0.24, narrow: 0.26 }], shade);
    // Tub at the back, open sides, and a narrow nose over the single front wheel.
    k.loft([{ z: -L, low: 0.38, high: 0.86, wide: W - 0.05, narrow: W - 0.1 }, { z: -L + 0.2, low: 0.38, high: 0.92, wide: W, narrow: W - 0.04 }, { z: -0.35, low: 0.38, high: 0.92, wide: W, narrow: W - 0.04 }], paint);
    k.loft([{ z: 0.42, low: 0.38, high: 0.92, wide: W - 0.06, narrow: W - 0.1 }, { z: 0.72, low: 0.38, high: 0.9, wide: W - 0.14, narrow: W - 0.2 }, { z: L - 0.05, low: 0.4, high: 0.74, wide: 0.24, narrow: 0.2 }], paint);
    k.box(0, 0.62, -0.18, W * 1.7, 0.16, 0.5, { color: SEAT, id: k.id });
    k.box(0, 0.6, 0.24, 0.5, 0.14, 0.3, { color: SEAT, id: k.id });
    k.panel({ x: W - 0.12, y: 0.92, z: 0.62 }, { x: -W + 0.12, y: 0.92, z: 0.62 }, { x: -W + 0.16, y: H - 0.24, z: 0.44 }, { x: W - 0.16, y: H - 0.24, z: 0.44 }, k.glass, { x: 0, y: 1.1, z: -0.4 });
    for (const [x, z] of [[W - 0.09, 0.5], [W - 0.07, -0.42], [W - 0.07, -L + 0.12]] as const) k.pair(x, 1.2, z, 0.06, 0.62, 0.06, { color: DARK, id: k.id });
    k.loose(14, () => {
      k.loft([{ z: -L + 0.02, low: H - 0.28, high: H - 0.08, wide: W, narrow: W - 0.14 }, { z: -L + 0.3, low: H - 0.26, high: H, wide: W + 0.02, narrow: W - 0.12 }, { z: 0.3, low: H - 0.26, high: H, wide: W + 0.02, narrow: W - 0.14 }, { z: 0.62, low: H - 0.26, high: H - 0.12, wide: W - 0.06, narrow: W - 0.2 }], { color: HOOD, id: k.id, outline: true });
      k.box(0, 1.16, -L + 0.06, W * 1.7, 0.5, 0.05, { color: HOOD, id: k.id, outline: true });
    });
    k.loose(5, () => k.box(0, 0.6, L - 0.02, 0.3, 0.24, 0.12, { color: '#fff0b8', id: k.id, emissive: 0.8, outline: true }));
    k.loose(6, () => k.box(0, 0.36, -L - 0.02, W * 1.8, 0.1, 0.1, { color: CHROME, id: k.id, outline: true }));
    k.brake(W - 0.18, 0.6, -L + 0.01, 0.16, 0.14);
    plate(k, 0.52, -L);
    k.arches(W - 0.02, 0.39);
    // A bright band round the tub, a wiper, side lamps, and a rail for holding on to.
    k.pair(W + 0.002, 0.8, -0.72, 0.02, 0.07, 1.1, { color: HOOD, id: k.id });
    k.box(0, 0.8, L - 0.3, 0.42, 0.03, 0.3, k.bright);
    k.pair(W - 0.22, 0.78, 0.74, 0.14, 0.12, 0.08, { color: AMBER, id: k.id });
    k.box(0.1, 1.05, 0.63, 0.03, 0.24, 0.03, { color: DARK, id: k.id });
    k.pair(W - 0.1, 0.99, -0.2, 0.04, 0.04, 0.6, { color: CHROME, id: k.id });
    // The driver, sitting in the middle, and a fare or two behind.
    k.crew((look) => {
      const sit = (n: number, x: number, y: number, z: number): void => {
        const p = look(n);
        k.box(x, y, z, 0.38, 0.4, 0.22, { color: p.shirt, id: k.id });
        k.box(x, y + 0.31, z + 0.02, 0.2, 0.22, 0.2, { color: p.skin, id: k.id });
        k.box(x, y + 0.42, z - 0.02, 0.23, 0.1, 0.23, { color: p.hair, id: k.id });
      };
      sit(0, 0, 0.88, 0.2);
      for (let n = 1; n <= k.id % 3; n++) sit(n, n === 1 ? -0.28 : 0.28, 0.9, -0.3);
    });
    charm(k, 0.16, 0.34, L - 0.02);
    k.pair(W + 0.02, 1.04, 0.52, 0.08, 0.14, 0.05, { color: DARK, id: k.id });
    if (!DELHI) return;
    // The hood is black below and buttoned down, and the meter stands at the driver's left. It is resting.
    k.pair(W + 0.025, H - 0.29, -0.5, 0.02, 0.09, 1.5, { color: DARK, id: k.id });
    k.box(0, 1.02, -L + 0.02, W * 1.6, 0.18, 0.04, { color: DARK, id: k.id });
    k.box(0, 1.28, -L + 0.02, 0.46, 0.2, 0.04, k.glass);
    k.box(0.34, 1.0, 0.46, 0.14, 0.2, 0.12, { color: '#e0343c', id: k.id, emissive: 0.4 });
    garland(k, W - 0.2, H - 0.26, 0.68, 0.1);
  },

  scooter(k) {
    const { L, paint, shade } = k;
    k.box(0, 0.32, -0.02, 0.3, 0.1, 0.72, shade);
    // Engine cowl under the seat.
    k.loft([{ z: -L + 0.06, low: 0.36, high: 0.6, wide: 0.12, narrow: 0.1 }, { z: -0.62, low: 0.32, high: 0.7, wide: 0.21, narrow: 0.15 }, { z: -0.2, low: 0.32, high: 0.7, wide: 0.19, narrow: 0.14 }], paint);
    k.loft([{ z: -0.8, low: 0.7, high: 0.8, wide: 0.13, narrow: 0.1 }, { z: -0.5, low: 0.7, high: 0.82, wide: 0.16, narrow: 0.13 }, { z: -0.08, low: 0.68, high: 0.76, wide: 0.13, narrow: 0.1 }], { color: SEAT, id: k.id, outline: true });
    // Leg shield leaning back over the front wheel.
    k.loose(6, () => k.box(0, 0.6, 0.45, 0.46, 0.66, 0.07, paint, 0.22));
    k.box(0, 0.74, 0.42, 0.09, 0.62, 0.09, { color: CHROME, id: k.id }, 0.24);
    k.loose(4, () => k.box(0, 0.44, 0.66, 0.16, 0.12, 0.44, paint));
    k.box(0, 1.0, 0.33, 0.66, 0.06, 0.07, shade);
    k.loose(3, () => {
      k.box(0, 0.98, 0.42, 0.22, 0.16, 0.14, paint);
      k.box(0, 0.98, 0.5, 0.14, 0.11, 0.04, { color: '#fff0b8', id: k.id, emissive: 0.9 });
    });
    k.pair(0.3, 1.12, 0.3, 0.12, 0.1, 0.04, { color: CHROME, id: k.id });
    plate(k, 0.44, -L + 0.06);
    // Chrome round the leg shield, and a silencer.
    k.pair(0.235, 0.62, 0.45, 0.03, 0.62, 0.08, { color: CHROME, id: k.id });
    k.box(-0.2, 0.26, -0.6, 0.09, 0.09, 0.5, { color: LEAD, id: k.id, outline: true });
    k.brake(0, 0.56, -L + 0.06, 0.14, 0.08);
    // A pale seat edge, side panels, a guard over the wheel, and a shopping bag on the hook.
    k.pair(0.2, 0.52, -0.42, 0.03, 0.16, 0.42, k.bright);
    k.box(0, 0.83, -0.94, 0.3, 0.05, 0.26, { color: CHROME, id: k.id });
    k.pair(0.16, 0.3, -0.5, 0.05, 0.08, 0.5, { color: LEAD, id: k.id });
    if (DELHI) k.loose(2, () => k.box(0, 0.56, 0.3, 0.26, 0.28, 0.12, { color: k.id % 4 === 0 ? '#e0558a' : '#3f8fa0', id: k.id, outline: true }));
  },

  hatch(k) {
    const { L, W, H, paint, shade } = k;
    k.loft([{ z: -L + 0.08, low: 0.24, high: 0.42, wide: W - 0.08, narrow: W - 0.03 }, { z: L - 0.08, low: 0.24, high: 0.42, wide: W - 0.08, narrow: W - 0.03 }], shade);
    k.loft([
      { z: -L, low: 0.42, high: 0.88, wide: W - 0.05, narrow: W - 0.12 }, { z: -L + 0.2, low: 0.42, high: 0.92, wide: W, narrow: W - 0.06 },
      { z: 0.72, low: 0.42, high: 0.92, wide: W, narrow: W - 0.06 }, { z: L - 0.22, low: 0.42, high: 0.8, wide: W, narrow: W - 0.1 }, { z: L, low: 0.42, high: 0.68, wide: W - 0.08, narrow: W - 0.17 },
    ], paint);
    k.cabin({ rear: -L + 0.12, front: 0.74, roofRear: -L + 0.42, roofFront: 0.14, base: 0.91, top: H, belt: W - 0.09, roof: W - 0.24, windows: [[0.08, 0.45], [0.52, 0.92]] });
    doors(k, W - 0.01, 0.46, 0.88, -0.5, 0.6);
    k.loose(13, () => k.box(0, 0.88, 1.22, W * 1.62, 0.05, 0.8, k.bright, 0.12));
    bumpers(k, 0.4, DARK, 0.16);
    k.headlamps(W - 0.28, 0.56, L - 0.03, 0.24, 0.2);
    k.pair(W - 0.1, 0.52, L - 0.12, 0.1, 0.1, 0.12, { color: AMBER, id: k.id });
    k.brake(W - 0.2, 0.64, -L + 0.02, 0.18, 0.26);
    plate(k, 0.56, -L + 0.01);
    mirrors(k, W + 0.05, 0.94, 0.58, paint);
    k.arches(W, 0.43);
    k.pair(W + 0.004, 0.66, 0, 0.02, 0.07, L * 1.5, k.dull);
    k.pair(W + 0.006, 0.66, 0.04, 0.02, 0.42, 0.035, k.dull);
    k.box(0, 0.55, L - 0.02, W * 0.8, 0.12, 0.08, { color: DARK, id: k.id });
    plate(k, 0.34, L + 0.06);
    charm(k, W - 0.35, 0.3, L + 0.08);
    aerial(k, 0.3, 0.05);
    // A washer jet pair, a crease along the door and a wiper on the back.
    k.pair(W + 0.008, 0.54, -0.02, 0.02, 0.03, L * 1.1, k.bright);
    k.box(0.1, 1.04, -L + 0.2, 0.3, 0.03, 0.03, { color: DARK, id: k.id });
    if (DELHI && k.id % 3 === 0) carrier(k, W - 0.3, -L + 0.5, 0.1, k.id % 2 === 0);
  },

  saloon(k) {
    const { L, W, H, paint, shade } = k, taxi = DELHI && k.color === TAXI;
    k.loft([{ z: -L + 0.08, low: 0.24, high: 0.42, wide: W - 0.08, narrow: W - 0.03 }, { z: L - 0.08, low: 0.24, high: 0.42, wide: W - 0.08, narrow: W - 0.03 }], shade);
    k.loft([
      { z: -L, low: 0.42, high: 0.84, wide: W - 0.06, narrow: W - 0.14 }, { z: -L + 0.22, low: 0.42, high: 0.91, wide: W, narrow: W - 0.07 },
      { z: -0.95, low: 0.42, high: 0.93, wide: W, narrow: W - 0.06 }, { z: 0.8, low: 0.42, high: 0.91, wide: W, narrow: W - 0.06 },
      { z: L - 0.25, low: 0.42, high: 0.8, wide: W, narrow: W - 0.08 }, { z: L, low: 0.42, high: 0.7, wide: W - 0.07, narrow: W - 0.15 },
    ], paint);
    k.cabin({ rear: -1.32, front: 0.82, roofRear: -0.95, roofFront: 0.2, base: 0.9, top: H, belt: W - 0.1, roof: W - 0.27, windows: [[0.09, 0.47], [0.53, 0.93]], ...(taxi ? { roofStyle: { color: YELLOW, id: k.id, outline: true } } : {}) });
    doors(k, W - 0.01, 0.46, 0.88, -0.2, 0.7);
    k.loose(15, () => k.box(0, 0.88, 1.36, W * 1.68, 0.05, 0.96, k.bright, 0.09));
    k.loose(12, () => k.box(0, 0.94, -1.66, W * 1.64, 0.05, 0.62, k.bright, -0.05));
    bumpers(k, 0.4);
    k.box(0, 0.53, L - 0.03, W * 0.95, 0.13, 0.08, { color: DARK, id: k.id });
    k.headlamps(W - 0.32, 0.55, L - 0.03);
    k.pair(W - 0.12, 0.54, L - 0.1, 0.1, 0.12, 0.12, { color: AMBER, id: k.id });
    k.brake(W - 0.26, 0.64, -L + 0.02, 0.32, 0.15);
    plate(k, 0.6, -L + 0.01);
    mirrors(k, W + 0.05, 0.94, 0.66, paint);
    k.arches(W, 0.43);
    // A bright line along the waist, chrome on the nose, and seams between the panels.
    k.pair(W + 0.004, 0.78, -0.1, 0.02, 0.04, L * 1.6, { color: taxi ? YELLOW : CHROME, id: k.id });
    for (const z of [-0.24, 0.72]) k.pair(W + 0.006, 0.66, z, 0.02, 0.4, 0.035, k.dull);
    for (const y of [0.49, 0.57]) k.box(0, y, L + 0.02, W * 0.9, 0.03, 0.04, { color: CHROME, id: k.id });
    plate(k, 0.34, L + 0.06);
    charm(k, W - 0.4, 0.3, L + 0.1);
    if (!taxi) aerial(k, 0.34, -0.8);
    // Two creases down the bonnet, and a bright sill.
    k.pair(0.34, 0.9, 1.36, 0.04, 0.05, 0.8, k.dull);
    k.pair(W + 0.008, 0.45, 0, 0.02, 0.04, L * 1.1, { color: CHROME, id: k.id });
    if (taxi) {
      carrier(k, W - 0.34, -0.85, 0.1, k.id % 4 === 0);
      k.loose(2, () => k.box(0, H + 0.12, 0.26, 0.5, 0.16, 0.16, { color: YELLOW, id: k.id, emissive: 0.7, outline: true }));
    }
  },

  van(k) {
    const { L, W, H, paint, shade } = k;
    k.loft([{ z: -L + 0.06, low: 0.28, high: 0.5, wide: W - 0.08, narrow: W - 0.03 }, { z: L - 0.06, low: 0.28, high: 0.5, wide: W - 0.08, narrow: W - 0.03 }], shade);
    k.loft([{ z: -L, low: 0.5, high: 1.12, wide: W, narrow: W - 0.02 }, { z: 1.4, low: 0.5, high: 1.12, wide: W, narrow: W - 0.03 }, { z: L - 0.12, low: 0.5, high: 0.98, wide: W, narrow: W - 0.09 }, { z: L, low: 0.5, high: 0.86, wide: W - 0.05, narrow: W - 0.14 }], paint);
    k.cabin({ rear: -L + 0.01, front: L - 0.4, roofRear: -L + 0.06, roofFront: L - 1.12, base: 1.11, top: H, belt: W - 0.03, roof: W - 0.12, windows: [[0.72, 0.95]], solidRear: true });
    // A painted band and roof bars.
    k.pair(W + 0.005, 0.84, -0.5, 0.02, 0.18, 3.3, { color: DELHI ? '#2f8f4a' : k.color === '#c98a5a' ? CREAM : '#c9503c', id: k.id });
    for (const side of [1, -1]) k.loose(22, () => {
      k.box(side * (W / 2 - 0.02), 1.32, -L - 0.03, W - 0.1, 1.4, 0.06, paint);
      k.box(side * (W / 2 - 0.02), 1.6, -L - 0.07, W - 0.36, 0.44, 0.03, k.glass);
    });
    k.loose(14, () => {
      for (const z of [-1.7, -0.9, -0.1]) k.box(0, H + 0.07, z, W * 1.7, 0.06, 0.08, { color: LEAD, id: k.id, outline: true });
      k.pair(W - 0.16, H + 0.07, -0.9, 0.06, 0.06, 1.8, { color: LEAD, id: k.id, outline: true });
    });
    bumpers(k, 0.44, DARK, 0.18);
    k.headlamps(W - 0.26, 0.7, L - 0.02, 0.26, 0.22);
    k.box(0, 0.7, L - 0.02, W * 0.9, 0.18, 0.08, { color: DARK, id: k.id });
    k.brake(W - 0.1, 0.76, -L - 0.04, 0.14, 0.34);
    mirrors(k, W + 0.1, 1.32, 1.42, shade);
    k.arches(W, 0.51);
    for (const z of [-0.5, 0.9]) k.pair(W + 0.008, 1.0, z, 0.02, 0.9, 0.035, k.dull);
    plate(k, 0.42, L + 0.07);
    charm(k, 0.5, 0.36, L + 0.09);
    mudflaps(k, W - 0.2, -L + 0.4);
    // Ribs pressed into the sides, and a badge on the nose.
    for (const z of [-1.9, -1.45, -0.95]) k.pair(W - 0.04, 1.58, z, 0.04, 0.62, 0.05, k.dull);
    k.box(0, 0.9, L - 0.02, 0.16, 0.1, 0.06, { color: CHROME, id: k.id });
    if (DELHI) garland(k, W - 0.3, 1.04, L + 0.03, 0.14);
  },

  truck(k) {
    const { L, W, H, paint, shade } = k;
    const nose = L - 1.75;
    k.box(0, 0.62, -0.1, W * 1.1, 0.26, L * 2 - 0.3, shade);
    // Cab.
    k.loft([{ z: nose, low: 0.5, high: 1.42, wide: W - 0.04, narrow: W - 0.06 }, { z: L - 0.2, low: 0.5, high: 1.4, wide: W - 0.04, narrow: W - 0.08 }, { z: L, low: 0.5, high: 1.24, wide: W - 0.08, narrow: W - 0.16 }], paint);
    k.cabin({ rear: nose + 0.02, front: L - 0.12, roofRear: nose + 0.06, roofFront: L - 0.5, base: 1.4, top: H, belt: W - 0.09, roof: W - 0.2, windows: [[0.24, 0.9]] });
    k.box(0, 0.92, L, W * 1.2, 0.44, 0.08, { color: DARK, id: k.id });
    for (const y of [0.8, 0.94, 1.08]) k.box(0, y, L + 0.04, W * 1.1, 0.05, 0.04, { color: CHROME, id: k.id });
    // Open bed: timber floor, slatted sides and a tailgate.
    const back = -L + 0.05, front = nose - 0.12, mid = (back + front) / 2, long = front - back;
    k.box(0, 0.92, mid, W * 1.96, 0.1, long, { color: TIMBER, id: k.id, outline: true });
    k.box(0, 1.42, front, W * 1.96, 0.94, 0.08, paint);
    for (const side of [1, -1]) k.loose(30, () => {
      k.box(side * (W - 0.05), 1.2, mid, 0.08, 0.46, long, paint);
      for (let i = 0; i <= 4; i++) k.box(side * W, 1.2, back + 0.12 + (i * (long - 0.24)) / 4, 0.08, 0.5, 0.1, { color: DARK, id: k.id });
    });
    k.loose(26, () => k.box(0, 1.2, back, W * 1.9, 0.46, 0.08, paint));
    k.loose(20, () => k.box(0, 0.56, L + 0.06, W * 1.96, 0.24, 0.14, { color: LEAD, id: k.id, outline: true }));
    k.headlamps(W - 0.24, 0.8, L + 0.01, 0.26, 0.24);
    k.pair(W - 0.2, 1.14, L, 0.18, 0.12, 0.1, { color: AMBER, id: k.id });
    k.brake(W - 0.22, 0.72, back - 0.03, 0.3, 0.16);
    mirrors(k, W + 0.08, 1.72, L - 0.42, shade);
    mudflaps(k, W - 0.22, -L + 0.25);
    charm(k, 0, 0.42, L + 0.16);
    // A fuel tank and a step under the cab.
    k.pair(W - 0.16, 0.46, -0.2, 0.3, 0.26, 0.8, { color: LEAD, id: k.id, outline: true });
    k.pair(W - 0.04, 0.44, L - 0.9, 0.16, 0.06, 0.5, { color: CHROME, id: k.id });
    k.arches(W - 0.04, 0.52);
    if (!DELHI) return;
    // Nobody in this city has ever left a truck the colour it came in.
    const crown = L - 0.55, each = (long - 0.2) / 7;
    for (const side of [1, -1]) for (let i = 0; i < 7; i++) {
      k.box(side * (W + 0.045), 1.2, back + 0.1 + each * (i + 0.5), 0.02, 0.3, each * 0.8, { color: PAINTED[i % PAINTED.length] as string, id: k.id });
      k.box(side * (W + 0.06), 1.2, back + 0.1 + each * (i + 0.5), 0.02, 0.13, each * 0.34, { color: PAINTED[(i + 2) % PAINTED.length] as string, id: k.id });
    }
    k.pair(W - 0.02, 0.98, nose + 0.8, 0.03, 0.12, 1.3, { color: '#2f8f4a', id: k.id });
    k.pair(W - 0.02, 1.14, nose + 0.8, 0.03, 0.08, 1.3, { color: '#f4efe0', id: k.id });
    k.loose(14, () => {
      k.box(0, H + 0.34, crown, W * 1.9, 0.66, 0.12, { color: '#e0343c', id: k.id, outline: true });
      k.box(0, H + 0.72, crown, W * 1.2, 0.14, 0.12, { color: YELLOW, id: k.id, outline: true });
      k.pair(W * 0.95, H + 0.36, crown, 0.14, 0.86, 0.14, { color: '#2f8f4a', id: k.id, outline: true });
      k.word('shubh', H + 0.35, crown + 0.075, 0.045, '#ffe08a');
    });
    garland(k, W - 0.2, 1.36, L + 0.05, 0.2);
    // Black tassels keep off the evil eye, and most of the spray.
    for (const side of [1, -1]) for (let i = 0; i < 3; i++) k.box(side * (W - 0.18 - i * 0.17), 0.36, L + 0.08, 0.06, 0.24, 0.04, { color: '#1c1a26', id: k.id });
    k.box(0, 0.74, back - 0.06, W * 1.2, 0.34, 0.05, { color: YELLOW, id: k.id, outline: true });
    k.word('HORN OK', 0.74, back - 0.095, 0.05, '#c9302c');
    // Sacks under a tarpaulin.
    if (k.id % 3 === 0) return;
    k.loose(40, () => k.loft([{ z: back + 0.25, low: 0.97, high: 1.7, wide: W - 0.14, narrow: W - 0.5 }, { z: mid, low: 0.97, high: 2.05, wide: W - 0.12, narrow: W - 0.45 }, { z: front - 0.25, low: 0.97, high: 1.8, wide: W - 0.14, narrow: W - 0.5 }], { color: k.id % 2 === 0 ? '#3f6fa0' : '#a8875a', id: k.id, outline: true }));
  },

  minibus(k) {
    const { L, W, H, paint, shade } = k;
    const roof = DELHI ? '#f4efe0' : k.color === CREAM ? '#3f8f90' : CREAM;
    k.loft([{ z: -L + 0.06, low: 0.32, high: 0.54, wide: W - 0.08, narrow: W - 0.03 }, { z: L - 0.06, low: 0.32, high: 0.54, wide: W - 0.08, narrow: W - 0.03 }], shade);
    k.loft([{ z: -L, low: 0.54, high: 1.24, wide: W - 0.02, narrow: W - 0.05 }, { z: L - 0.14, low: 0.54, high: 1.22, wide: W, narrow: W - 0.05 }, { z: L, low: 0.54, high: 1.06, wide: W - 0.05, narrow: W - 0.12 }], paint);
    k.cabin({ rear: -L + 0.02, front: L - 0.08, roofRear: -L + 0.14, roofFront: L - 0.62, base: 1.22, top: H - 0.08, belt: W - 0.06, roof: W - 0.14, windows: [[0.03, 0.19], [0.22, 0.38], [0.41, 0.57], [0.6, 0.75], [0.79, 0.95]], roofStyle: { color: roof, id: k.id, outline: true } });
    k.pair(W + 0.005, 0.96, -0.1, 0.02, 0.14, L * 1.85, { color: roof, id: k.id });
    // Folding door on the kerb side, a hatch, and the roof rack.
    k.loose(20, () => {
      k.box(W + 0.01, 1.2, 1.5, 0.05, 1.3, 0.72, paint);
      k.box(W + 0.04, 1.5, 1.5, 0.03, 0.54, 0.52, k.glass);
    });
    k.loose(18, () => k.box(0, 0.94, -L - 0.03, W * 1.6, 0.66, 0.06, paint));
    k.loose(16, () => {
      k.box(0, H - 0.01, -0.6, W * 1.5, 0.07, 2.4, { color: LEAD, id: k.id, outline: true });
      k.box(0.3, H + 0.16, -1.1, 0.8, 0.28, 0.6, { color: SEAT, id: k.id, outline: true });
      k.box(-0.35, H + 0.13, -0.3, 0.6, 0.22, 0.5, { color: '#5b63a0', id: k.id, outline: true });
    });
    bumpers(k, 0.46, CHROME, 0.18);
    k.headlamps(W - 0.3, 0.78, L - 0.01, 0.28, 0.24);
    k.box(0, 0.8, L - 0.01, W * 0.8, 0.16, 0.08, { color: DARK, id: k.id });
    k.brake(W - 0.14, 0.92, -L - 0.01, 0.16, 0.36);
    mirrors(k, W + 0.1, 1.5, L - 0.5, shade);
    k.arches(W, 0.55);
    k.pair(W + 0.004, 0.68, -0.1, 0.02, 0.09, L * 1.85, k.dull);
    plate(k, 0.5, L + 0.08);
    charm(k, 0.6, 0.42, L + 0.1);
    mudflaps(k, W - 0.2, -L + 0.5);
    // A ladder up the back.
    for (const y of [0.8, 1.15, 1.5, 1.85]) k.box(-W + 0.34, y, -L - 0.07, 0.34, 0.04, 0.04, { color: LEAD, id: k.id });
    k.box(-W + 0.16, 1.35, -L - 0.07, 0.04, 1.3, 0.04, { color: LEAD, id: k.id });
    k.box(-W + 0.52, 1.35, -L - 0.07, 0.04, 1.3, 0.04, { color: LEAD, id: k.id });
    if (!DELHI) return;
    // Where it goes, more or less.
    k.loose(6, () => {
      k.box(0, H + 0.2, L - 0.66, W * 1.5, 0.66, 0.1, { color: '#1c1a26', id: k.id, outline: true });
      k.word(['saket', 'dilli', 'metro'][k.id % 3] as string, H + 0.2, L - 0.6, 0.05, '#ffb43c', 0.9);
    });
    garland(k, W - 0.25, 1.16, L + 0.03, 0.14);
  },

  bus(k) {
    const { L, W, H, paint, shade } = k, pale = '#f4efe0', steel: FaceStyle = { color: LEAD, id: k.id };
    k.loft([{ z: -L + 0.06, low: 0.34, high: 0.56, wide: W - 0.08, narrow: W - 0.03 }, { z: L - 0.06, low: 0.34, high: 0.56, wide: W - 0.08, narrow: W - 0.03 }], shade);
    k.loft([{ z: -L, low: 0.56, high: 1.36, wide: W - 0.02, narrow: W - 0.04 }, { z: L - 0.1, low: 0.56, high: 1.36, wide: W, narrow: W - 0.04 }, { z: L, low: 0.56, high: 1.2, wide: W - 0.05, narrow: W - 0.07 }], paint);
    k.cabin({ rear: -L + 0.02, front: L - 0.02, roofRear: -L + 0.08, roofFront: L - 0.26, base: 1.34, top: H - 0.1, belt: W - 0.05, roof: W - 0.1, windows: [[0.03, 0.15], [0.17, 0.29], [0.31, 0.43], [0.45, 0.57], [0.59, 0.71], [0.85, 0.97]], roofStyle: { color: pale, id: k.id, outline: true } });
    k.pair(W + 0.005, 0.98, 0, 0.02, 0.16, L * 1.92, { color: pale, id: k.id });
    // Two doors on the kerb side, which here is the left.
    for (const z of [1.95, -0.9]) k.loose(22, () => {
      k.box(W + 0.01, 1.36, z, 0.05, 1.54, 0.86, { color: '#e9e4d4', id: k.id, outline: true });
      for (const d of [-0.21, 0.21]) k.box(W + 0.04, 1.56, z + d, 0.03, 0.86, 0.3, k.glass);
    });
    // Two boxes of cold air on the roof, and a hatch that leaks.
    for (const z of [-1.9, 0.7]) k.loose(20, () => k.box(0, H + 0.04, z, W * 1.2, 0.24, 1.3, { color: '#dfe3df', id: k.id, outline: true }));
    k.box(0, H - 0.06, -0.55, 0.6, 0.08, 0.6, steel);
    bumpers(k, 0.48, DARK, 0.22);
    k.headlamps(W - 0.3, 0.8, L - 0.01, 0.34, 0.2);
    k.box(0, 0.8, L, W * 0.9, 0.16, 0.06, { color: DARK, id: k.id });
    k.brake(W - 0.14, 0.94, -L - 0.01, 0.16, 0.42);
    k.box(0, 1.0, -L - 0.02, W * 1.1, 0.5, 0.05, k.dull);
    mirrors(k, W + 0.12, 1.9, L - 0.06, shade);
    k.arches(W, 0.6);
    plate(k, 0.5, L + 0.1);
    charm(k, 0.7, 0.42, L + 0.1);
    mudflaps(k, W - 0.2, -L + 0.6);
    // An advertisement along the side, for something nobody needs.
    for (const [z, long, color] of [[-2.5, 0.5, '#e0343c'], [-1.95, 0.5, YELLOW], [0.35, 1.1, YELLOW], [0.35, 0.5, '#2f6fb0']] as const) k.pair(W + (long === 0.5 && z > 0 ? 0.03 : 0.02), 0.78, z, 0.02, long === 0.5 && z > 0 ? 0.14 : 0.24, long, { color, id: k.id });
    k.pair(W - 0.34, 1.02, L + 0.01, 0.24, 0.07, 0.06, { color: AMBER, id: k.id });
    k.box(0, H - 0.28, L - 0.12, W * 1.5, 0.34, 0.1, { color: '#1c1a26', id: k.id, outline: true });
    k.word(['saket', 'okhla', 'rajghat', 'dilli'][k.id % 4] as string, H - 0.28, L - 0.05, 0.045, '#ffb43c', 0.9);
  },

  erickshaw(k) {
    const { L, W, H, paint, shade } = k, steel: FaceStyle = { color: CHROME, id: k.id };
    k.loft([{ z: -L + 0.04, low: 0.24, high: 0.4, wide: W - 0.04, narrow: W - 0.02 }, { z: 0.5, low: 0.24, high: 0.4, wide: W - 0.04, narrow: W - 0.02 }, { z: L - 0.2, low: 0.28, high: 0.4, wide: 0.24, narrow: 0.24 }], shade);
    // Two benches that face each other, over the batteries.
    k.box(0, 0.58, -L + 0.34, W * 1.8, 0.34, 0.42, { color: SEAT, id: k.id, outline: true });
    k.box(0, 0.92, -L + 0.12, W * 1.8, 0.4, 0.1, { color: SEAT, id: k.id });
    k.box(0, 0.58, -0.1, W * 1.8, 0.34, 0.34, { color: SEAT, id: k.id, outline: true });
    k.pair(W - 0.01, 0.58, -0.56, 0.04, 0.3, 1.3, paint);
    k.loft([{ z: 0.62, low: 0.4, high: 1.0, wide: W - 0.1, narrow: W - 0.14 }, { z: L - 0.16, low: 0.42, high: 0.92, wide: 0.3, narrow: 0.24 }], paint);
    for (const z of [-L + 0.1, -0.02, 0.66]) k.pair(W - 0.05, 1.12, z, 0.05, H - 0.72, 0.05, steel);
    k.loose(9, () => {
      k.loft([{ z: -L + 0.02, low: H - 0.14, high: H - 0.04, wide: W, narrow: W - 0.08 }, { z: 0, low: H - 0.12, high: H, wide: W + 0.02, narrow: W - 0.06 }, { z: 0.86, low: H - 0.14, high: H - 0.05, wide: W - 0.02, narrow: W - 0.1 }], paint);
      k.pair(W + 0.02, H - 0.2, -0.3, 0.02, 0.1, 1.9, { color: YELLOW, id: k.id });
    });
    k.box(0, 1.04, 0.84, 0.62, 0.05, 0.06, shade);
    k.loose(4, () => k.box(0, 0.68, L - 0.14, 0.24, 0.2, 0.1, { color: '#fff0b8', id: k.id, emissive: 0.8, outline: true }));
    k.brake(W - 0.14, 0.5, -L + 0.02, 0.14, 0.12);
    k.box(0, 0.62, -L - 0.01, W * 1.4, 0.16, 0.04, { color: YELLOW, id: k.id });
    plate(k, 0.44, -L);
    garland(k, W - 0.18, H - 0.2, 0.84, 0.08);
  },

  cyclerickshaw(k) {
    const { L, W, H, paint } = k, steel: FaceStyle = { color: CHROME, id: k.id }, dark: FaceStyle = { color: DARK, id: k.id, outline: true };
    // A bicycle in front.
    k.box(0, 0.62, 0.5, 0.06, 0.06, 0.72, paint, 0);
    k.box(0, 0.5, 0.34, 0.05, 0.34, 0.05, paint, 0.3);
    k.box(0, 0.66, 0.84, 0.06, 0.62, 0.06, paint, 0.16);
    k.box(0, 0.99, 0.74, 0.56, 0.05, 0.06, steel);
    k.box(0, 0.84, 0.2, 0.2, 0.08, 0.26, { color: SEAT, id: k.id, outline: true });
    k.box(0, 0.36, 0.3, 0.3, 0.06, 0.06, dark);
    // The bench behind, painted like a wedding invitation.
    k.box(0, 0.46, -0.5, W * 1.7, 0.08, 0.86, dark);
    k.box(0, 0.66, -0.74, W * 1.72, 0.3, 0.46, paint);
    k.box(0, 0.84, -0.7, W * 1.6, 0.1, 0.5, { color: '#c9405a', id: k.id, outline: true });
    k.box(0, 1.08, -0.96, W * 1.6, 0.44, 0.1, { color: '#c9405a', id: k.id, outline: true });
    k.pair(W - 0.06, 0.94, -0.72, 0.05, 0.26, 0.5, paint);
    for (let i = 0; i < 5; i++) k.box((i - 2) * 0.16, 0.66, -0.5, 0.08, 0.14, 0.03, { color: PAINTED[i] as string, id: k.id });
    k.loose(5, () => {
      k.loft([{ z: -L + 0.1, low: 1.16, high: 1.3, wide: W - 0.04, narrow: W - 0.08 }, { z: -L + 0.3, low: H - 0.2, high: H - 0.02, wide: W - 0.02, narrow: W - 0.12 }, { z: -0.44, low: H - 0.16, high: H, wide: W - 0.02, narrow: W - 0.1 }], { color: HOOD, id: k.id, outline: true });
    });
    k.pair(W - 0.08, 1.18, -0.5, 0.04, 0.6, 0.04, steel);
    k.brake(0, 0.5, -L + 0.14, 0.3, 0.08);
    k.pair(0.2, 1.08, 0.72, 0.06, 0.06, 0.06, steel);
  },

  coupe(k) {
    const { L, W, H, paint, shade } = k;
    k.loft([{ z: -L + 0.06, low: 0.18, high: 0.34, wide: W - 0.06, narrow: W - 0.02 }, { z: L - 0.04, low: 0.16, high: 0.32, wide: W - 0.1, narrow: W - 0.05 }], shade);
    // A wedge: high tail, long low nose, wide hips.
    k.loft([
      { z: -L, low: 0.34, high: 0.82, wide: W - 0.07, narrow: W - 0.16 }, { z: -L + 0.3, low: 0.34, high: 0.86, wide: W, narrow: W - 0.1 },
      { z: -0.6, low: 0.34, high: 0.82, wide: W, narrow: W - 0.09 }, { z: 0.6, low: 0.34, high: 0.77, wide: W - 0.04, narrow: W - 0.11 },
      { z: L - 0.4, low: 0.34, high: 0.62, wide: W, narrow: W - 0.12 }, { z: L, low: 0.3, high: 0.46, wide: W - 0.12, narrow: W - 0.24 },
    ], paint);
    k.cabin({ rear: -1.55, front: 0.72, roofRear: -0.72, roofFront: -0.08, base: 0.78, top: H, belt: W - 0.17, roof: W - 0.36, windows: [[0.34, 0.92]] });
    // Twin stripes, side vents and the tail wing.
    k.pair(0.16, 0.735, 0.98, 0.14, 0.03, 0.74, { color: k.color === '#e9efe2' ? '#d8563a' : '#e9efe2', id: k.id });
    k.pair(W - 0.01, 0.56, -0.72, 0.05, 0.2, 0.34, { color: DARK, id: k.id });
    k.loose(8, () => {
      k.box(0, 1.06, -L + 0.18, W * 1.8, 0.05, 0.3, paint, -0.1);
      k.pair(W - 0.36, 0.95, -L + 0.2, 0.06, 0.2, 0.16, shade);
    });
    doors(k, W - 0.02, 0.38, 0.74, -0.42, 0.62);
    k.loose(13, () => k.box(0, 0.7, 1.16, W * 1.5, 0.04, 0.78, k.bright, 0.17));
    k.loose(8, () => k.box(0, 0.28, L, W * 1.75, 0.16, 0.16, shade));
    k.loose(8, () => k.box(0, 0.42, -L - 0.01, W * 1.8, 0.18, 0.12, shade));
    k.headlamps(W - 0.4, 0.47, L - 0.1, 0.3, 0.09);
    k.brake(W - 0.36, 0.68, -L + 0.02, 0.46, 0.1);
    mirrors(k, W + 0.02, 0.84, 0.46, paint);
    k.arches(W, 0.35);
    k.pair(0.34, 0.3, -L - 0.06, 0.14, 0.09, 0.08, { color: CHROME, id: k.id });
    plate(k, 0.52, -L - 0.04);
    k.box(0, 0.38, L - 0.02, W * 1.1, 0.07, 0.1, { color: DARK, id: k.id });
    k.pair(W + 0.004, 0.66, 0, 0.02, 0.035, L * 1.7, { color: CHROME, id: k.id });
  },

  jeep(k) {
    const { L, W, H, paint, shade } = k;
    k.loft([{ z: -L + 0.05, low: 0.32, high: 0.52, wide: W - 0.12, narrow: W - 0.05 }, { z: L - 0.05, low: 0.32, high: 0.52, wide: W - 0.12, narrow: W - 0.05 }], shade);
    k.loft([{ z: -L, low: 0.52, high: 1.06, wide: W - 0.03, narrow: W - 0.05 }, { z: 0.58, low: 0.52, high: 1.06, wide: W - 0.03, narrow: W - 0.05 }], paint);
    // Square bonnet between flat wings.
    k.loft([{ z: 0.56, low: 0.52, high: 1.08, wide: W - 0.24, narrow: W - 0.28 }, { z: L - 0.04, low: 0.52, high: 1.0, wide: W - 0.3, narrow: W - 0.34 }], paint);
    for (const side of [1, -1]) k.loose(9, () => k.box(side * (W - 0.13), 0.84, 1.3, 0.3, 0.07, 1.16, paint));
    k.cabin({ rear: -L + 0.04, front: 0.6, roofRear: -L + 0.08, roofFront: 0.36, base: 1.05, top: H, belt: W - 0.07, roof: W - 0.13, windows: [[0.06, 0.36], [0.42, 0.66], [0.72, 0.96]], roofStyle: { color: CANVAS, id: k.id, outline: true } });
    // Patrol markings: a pale band and a two-colour lamp bar.
    k.pair(W - 0.01, 0.82, -0.7, 0.03, 0.16, 2.4, { color: '#e9efe2', id: k.id });
    k.loose(6, () => {
      k.box(0, H + 0.05, -0.05, 1.1, 0.06, 0.2, shade);
      k.box(0.3, H + 0.13, -0.05, 0.4, 0.13, 0.2, { color: '#d8563a', id: k.id, emissive: 0.5, outline: true });
      k.box(-0.3, H + 0.13, -0.05, 0.4, 0.13, 0.2, { color: '#4f7fd0', id: k.id, emissive: 0.5, outline: true });
    });
    k.loose(18, () => k.box(0.1, 1.0, -L - 0.12, 0.7, 0.7, 0.2, { color: RUBBER, id: k.id, outline: true }));
    k.box(0, 0.78, L - 0.02, W * 0.9, 0.36, 0.06, { color: DARK, id: k.id });
    k.loose(16, () => k.box(0, 0.5, L + 0.08, W * 1.8, 0.2, 0.14, { color: LEAD, id: k.id, outline: true }));
    k.headlamps(W - 0.42, 0.8, L, 0.2, 0.2);
    k.brake(W - 0.16, 0.76, -L, 0.16, 0.18);
    mirrors(k, W + 0.06, 1.16, 0.5, shade);
    k.arches(W - 0.02, 0.53);
    plate(k, 0.5, L + 0.15);
    aerial(k, 0.6, -1.2);
    k.pair(W - 0.05, 0.42, -0.1, 0.14, 0.05, 1.3, { color: LEAD, id: k.id });
    for (let i = -2; i <= 2; i++) k.box(i * 0.2, 0.78, L + 0.02, 0.05, 0.32, 0.04, { color: LEAD, id: k.id });
    k.pair(W + 0.004, 0.84, -0.1, 0.02, 0.5, 0.035, k.dull);
  },

  speedboat(k) {
    const { L, W, H, paint, shade } = k;
    const hull = (low: number, high: number, grow: number): Parameters<BodyKit['loft']>[0] => [
      { z: -L + 0.1, low, high, wide: W - 0.24 + grow, narrow: W - 0.04 }, { z: 0.6, low, high, wide: W - 0.24 + grow, narrow: W - 0.02 },
      { z: 1.7, low: low + 0.06, high: high + 0.05, wide: W * 0.46 + grow, narrow: W * 0.72 }, { z: L, low: low + 0.3, high: high + 0.12, wide: 0.05, narrow: 0.12 },
    ];
    k.loft(hull(0, 0.5, 0), { color: CREAM, id: k.id, outline: true });
    k.loft(hull(0.5, 0.76, 0.16), paint, { color: CREAM, id: k.id, outline: true });
    // Cockpit: a dark well with a wheel, two seats and a raked screen.
    k.box(0, 0.765, -0.5, W * 1.45, 0.02, 1.9, { color: SEAT, id: k.id });
    k.pair(0.4, 0.88, -0.75, 0.5, 0.18, 0.5, { color: '#e9efe2', id: k.id, outline: true });
    k.pair(0.4, 1.02, -1.02, 0.5, 0.34, 0.12, { color: '#e9efe2', id: k.id, outline: true });
    k.box(0, 0.88, 0.42, W * 1.4, 0.22, 0.3, paint);
    k.loose(7, () => k.panel({ x: W * 0.72, y: 0.98, z: 0.6 }, { x: -W * 0.72, y: 0.98, z: 0.6 }, { x: -W * 0.62, y: H, z: 0.3 }, { x: W * 0.62, y: H, z: 0.3 }, k.glass, { x: 0, y: 0.8, z: -1 }));
    k.loose(26, () => {
      k.box(0, 0.98, -L + 0.02, 0.42, 0.42, 0.44, shade);
      k.box(0, 0.8, -L + 0.02, 0.44, 0.07, 0.46, { color: '#d8563a', id: k.id });
      k.box(0, 0.4, -L - 0.04, 0.16, 0.8, 0.2, { color: LEAD, id: k.id, outline: true });
    });
    k.loose(5, () => k.pair(0.34, 0.92, 1.9, 0.04, 0.05, 0.9, { color: CHROME, id: k.id, outline: true }));
    k.box(0, 0.93, L - 0.3, 0.12, 0.08, 0.1, { color: '#fff0b8', id: k.id, emissive: 0.9 });
  },
};
