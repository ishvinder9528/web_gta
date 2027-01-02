import type { FaceStyle } from '../../render/MeshBuilder';
import type { Vec3 } from '../../core/math';
import type { Kit, Pair } from '../Kit';
import { chhatri, crest, lathe, onion } from './holy/Parts';
import type { Landmark } from './Landmarks';
import { arches, at, bench, bollards, DARK_RED, dome, hall, kiosk, MARBLE, precinct, RED, sanctum, SAND, SHADOW, stairs, WHITE, type Style } from './Shapes';

function battlements(kit: Kit, x0: number, z0: number, x1: number, z1: number, y: number, style: Style): void {
  const alongX = x1 - x0 > z1 - z0, from = alongX ? x0 : z0, to = alongX ? x1 : z1;
  for (let v = from + 0.4; v < to - 0.7; v += 1.9) {
    if (alongX) kit.boxAt(v, z0, v + 0.95, z1, y, 0.7, style);
    else kit.boxAt(x0, v, x1, v + 0.95, y, 0.7, style);
  }
}

/** A tomb in a garden: a plinth, a square hall with a great arch on each side, corner kiosks and a dome. */
function tomb(kit: Kit, x: number, z: number, half: number, wall: string, cap: string): void {
  const id = kit.occluderId(), h = half * 0.72, stone: Style = { color: wall, surface: 'plaster', id, outline: true }, white: Style = { color: cap, surface: 'plaster', id, outline: true };
  const foot = half * 1.45;
  kit.boxAt(x - foot, z - foot, x + foot, z + foot, 0, 1.3, { ...stone, grounding: 0.4, top: { color: SAND, surface: 'paving' } });
  arches(kit, x - foot, z - foot, x + foot, z + foot, 0.1, 1, 2, id, DARK_RED);
  kit.solid(x - foot, z - foot, x + foot, z + foot, 0, 1.3);
  kit.boxAt(x - half, z - half, x + half, z + half, 1.3, h, { ...stone, top: { color: SAND, surface: 'paving' } });
  arches(kit, x - half, z - half, x + half, z + half, 1.5, h * 0.55, half * 0.66, id);
  // The great arch in the middle of each front stands proud of the wall.
  const g = half * 0.34;
  kit.boxAt(x - g, z + half, x + g, z + half + 0.4, 1.3, h * 1.08, white);
  kit.boxAt(x - g * 0.6, z + half + 0.4, x + g * 0.6, z + half + 0.46, 1.3, h * 0.72, { color: SHADOW, id });
  kit.boxAt(x + half, z - g, x + half + 0.4, z + g, 1.3, h * 1.08, white);
  kit.boxAt(x + half + 0.4, z - g * 0.6, x + half + 0.46, z + g * 0.6, 1.3, h * 0.72, { color: SHADOW, id });
  for (const dx of [-1, 1]) for (const dz of [-1, 1]) kiosk(kit, x + dx * half * 0.72, 1.3 + h, z + dz * half * 0.72, half * 0.17, stone, white);
  kit.m.cylinder(at(x, 1.3 + h, z), half * 0.5, half * 0.5, half * 0.28, 12, white);
  dome(kit, x, 1.3 + h * 1 + half * 0.28, z, half * 0.52, white, 1.15);
  kit.solid(x - half, z - half, x + half, z + half, 1.3, 1.3 + h + half * 0.9, id);
}

/** A wall with towers round a rectangle, leaving gaps for the gates. */
function rampart(kit: Kit, [x0, z0]: Pair, [x1, z1]: Pair, height: number, color: string, gates: readonly { side: 'n' | 's' | 'w' | 'e'; at: number; half: number }[]): void {
  const thick = 2;
  const run = (side: 'n' | 's' | 'w' | 'e', from: number, to: number): void => {
    const alongX = side === 'n' || side === 's', holes = gates.filter((g) => g.side === side).sort((a, b) => a.at - b.at);
    let start = from;
    for (const end of [...holes.map((g) => [g.at - g.half, g.at + g.half] as const), [to, to] as const]) {
      if (end[0] - start > 0.5) {
        const a = side === 'e' ? x1 - thick : x0, c = side === 's' ? z1 - thick : z0, r = alongX ? [start, c, end[0], c + thick] as const : [a, start, a + thick, end[0]] as const;
        const id = kit.occluderId(), stone: Style = { color, surface: 'brick', id, outline: true };
        kit.begin((r[0] + r[2]) / 2, (r[1] + r[3]) / 2);
        kit.boxAt(...r, 0, height, { ...stone, grounding: 0.4, top: { color: DARK_RED } });
        battlements(kit, ...r, height, stone);
        kit.solid(...r, 0, height + 0.5, id);
      }
      start = end[1];
    }
  };
  run('n', x0, x1);
  run('s', x0, x1);
  run('w', z0 + thick, z1 - thick);
  run('e', z0 + thick, z1 - thick);
}

/** A gate between two towers, with a walkway over it and kiosks on top. The way through runs along z, or x. */
function gatehouse(kit: Kit, x: number, z: number, half: number, height: number, color: string, through: 'x' | 'z'): void {
  kit.begin(x, z);
  const id = kit.occluderId(), stone: Style = { color, surface: 'brick', id, outline: true }, white: Style = { color: MARBLE, id, outline: true };
  for (const s of [-1, 1]) {
    const [tx, tz] = through === 'z' ? [x + s * half, z] : [x, z + s * half];
    kit.m.cylinder(at(tx, 0, tz), 2, 1.75, height, 8, { ...stone, grounding: 0.4, top: { color: SAND } });
    kiosk(kit, tx, height, tz, 1.1, stone, white);
    kit.physics.addCylinder(at(tx, height / 2, tz), height / 2, 1.8, { occluderId: id });
  }
  const reach = half - 1.5, r = through === 'z' ? [x - reach, z - 1.2, x + reach, z + 1.2] as const : [x - 1.2, z - reach, x + 1.2, z + reach] as const;
  kit.boxAt(...r, height * 0.62, height * 0.3, stone);
  kit.solid(...r, height * 0.62, height * 0.92, id);
  for (let i = -1; i <= 1; i++) dome(kit, x + (through === 'z' ? i * 1.3 : 0), height * 0.92, z + (through === 'x' ? i * 1.3 : 0), 0.5, white, 1.1, null);
}

/** Part of a ring seen from above, as blocks that follow the curve. Angles run from +z towards +x. */
function crescent(kit: Kit, cx: number, cz: number, r0: number, r1: number, from: number, to: number, height: number, wall: string): void {
  const n = Math.max(2, Math.round(((to - from) * r1) / 6)), id = kit.occluderId();
  const style: Style = { color: wall, surface: 'plaster', id, outline: true }, roof: FaceStyle = { color: '#cfc9b8', surface: 'paving', id, outline: true }, dark: FaceStyle = { color: '#5c5468', id }, glass: FaceStyle = { color: '#35586f', surface: 'glass', id };
  const p = (r: number, a: number, y: number): Vec3 => at(cx + Math.sin(a) * r, y, cz + Math.cos(a) * r);
  for (let i = 0; i < n; i++) {
    const a = from + ((to - from) * i) / n, b = from + ((to - from) * (i + 1)) / n, mid = p((r0 + r1) / 2, (a + b) / 2, 0);
    kit.begin(mid.x, mid.z);
    const { m } = kit;
    m.face([p(r1, a, 0), p(r1, b, 0), p(r1, b, height), p(r1, a, height)], style);
    m.face([p(r0, b, 0), p(r0, a, 0), p(r0, a, height), p(r0, b, height)], style);
    m.face([p(r1, a, height), p(r1, b, height), p(r0, b, height), p(r0, a, height)], roof);
    if (i === 0) m.face([p(r0, a, 0), p(r1, a, 0), p(r1, a, height), p(r0, a, height)], style);
    if (i === n - 1) m.face([p(r1, b, 0), p(r0, b, 0), p(r0, b, height), p(r1, b, height)], style);
    // White columns with the shaded walk behind them, and windows on the floor above.
    for (const [r, flip] of [[r1 + 0.06, false], [r0 - 0.06, true]] as const) for (let k = 0; k < 3; k++) {
      const mix = (t: number): number => a + ((b - a) * (k + t)) / 3, quad = (t0: number, t1: number, y0: number, y1: number, s: FaceStyle): void => {
        const pts = [p(r, mix(t0), y0), p(r, mix(t1), y0), p(r, mix(t1), y1), p(r, mix(t0), y1)];
        m.face(flip ? pts.reverse() : pts, s);
      };
      quad(0.16, 0.84, 0.1, height * 0.46, dark);
      quad(0.3, 0.7, height * 0.6, height * 0.84, glass);
    }
    kit.physics.addHull([0, height].flatMap((y) => [p(r0, a, y), p(r1, a, y), p(r1, b, y), p(r0, b, y)]), { occluderId: id });
  }
}

/** The sights of Delhi, each simplified to the shape people know it by. */
export const MONUMENTS: Record<string, Landmark> = {
  redFort: {
    size: [66, 100],
    draw(kit, { at: [x, z] }, { min, max }) {
      // The Lahori Gate looks west down Chandni Chowk, the Delhi Gate south.
      rampart(kit, min, max, 6.2, RED, [{ side: 'w', at: z, half: 5 }, { side: 's', at: x, half: 5 }]);
      gatehouse(kit, min[0] + 1, z, 5, 9.4, RED, 'x');
      gatehouse(kit, x, max[1] - 1, 5, 9, RED, 'z');
      for (const [tx, tz] of [[min[0] + 1, min[1] + 1], [max[0] - 1, min[1] + 1], [min[0] + 1, max[1] - 1], [max[0] - 1, max[1] - 1]] as Pair[]) {
        kit.begin(tx, tz);
        const id = kit.occluderId(), stone: Style = { color: RED, surface: 'brick', id, outline: true };
        kit.m.cylinder(at(tx, 0, tz), 2.6, 2.3, 7.4, 8, { ...stone, grounding: 0.4, top: { color: SAND } });
        kiosk(kit, tx, 7.4, tz, 1.4, stone, { color: MARBLE, id, outline: true });
        kit.physics.addCylinder(at(tx, 3.7, tz), 3.7, 2.4, { occluderId: id });
      }
      // The halls of audience: red at the front, marble by the river.
      for (const [hx, hz, w, d, color] of [[x + 2, z, 16, 9, RED], [max[0] - 11, z - 14, 9, 12, MARBLE], [max[0] - 11, z + 10, 9, 9, MARBLE]] as const) {
        kit.begin(hx, hz);
        const id = kit.occluderId(), s: Style = { color, surface: 'plaster', id, outline: true };
        kit.boxAt(hx - w / 2 - 1, hz - d / 2 - 1, hx + w / 2 + 1, hz + d / 2 + 1, 0, 0.3, { color: SAND, surface: 'kerb', id });
        kit.boxAt(hx - w / 2, hz - d / 2, hx + w / 2, hz + d / 2, 0.3, 4, { ...s, top: { color: SAND, surface: 'paving' } });
        arches(kit, hx - w / 2, hz - d / 2, hx + w / 2, hz + d / 2, 0.3, 3.1, 2.2, id);
        for (const a of [-1, 1]) for (const b of [-1, 1]) kiosk(kit, hx + a * (w / 2 - 0.9), 4.3, hz + b * (d / 2 - 0.9), 0.8, s, { color: MARBLE, id, outline: true });
        kit.solid(hx - w / 2, hz - d / 2, hx + w / 2, hz + d / 2, 0, 5.4, id);
      }
      kit.m.slab(min[0] + 3, z - 2, x - 7, z + 2, 0.02, { color: '#b98f72', surface: 'paving' });
    },
  },
  jamaMasjid: {
    size: [32, 32],
    draw(kit, { at: [x, z] }, { min: [x0, z0], max: [x1, z1] }) {
      const id = kit.occluderId(), red: Style = { color: RED, surface: 'plaster', id, outline: true };
      // Steps up to the courtyard on the three sides with gates.
      for (let i = 0; i < 5; i++) {
        const g = i * 0.5, r = [x0 + 2 + g, z0 + 2 + g, x1 - 0.5 - g, z1 - 0.5 - g] as const;
        kit.boxAt(...r, 0, 0.26 * (i + 1), { color: i % 2 ? '#c08a72' : '#a96a56', surface: 'kerb', id });
        kit.solid(...r, 0, 0.26 * (i + 1));
      }
      const y = 1.3, a0 = x0 + 4.5, a1 = x1 - 3, c0 = z0 + 4.5, c1 = z1 - 3;
      kit.boxAt(a0, c0, a1, c1, y - 0.01, 0.06, { color: '#c98a74', surface: 'paving', id });
      // Low cloisters with a gate in the middle of each.
      for (const r of [[a0, c1 - 1.4, x - 2.5, c1], [x + 2.5, c1 - 1.4, a1, c1], [a1 - 1.4, c0, a1, z - 2.5], [a1 - 1.4, z + 2.5, a1, c1 - 1.4], [a0 + 6, c0, x - 2.5, c0 + 1.4], [x + 2.5, c0, a1 - 1.4, c0 + 1.4]] as const) {
        kit.boxAt(...r, y, 2, red);
        arches(kit, ...r, y, 1.5, 1.5, id);
        kit.solid(...r, y, y + 2, id);
      }
      for (const [gx, gz] of [[x, c1 - 0.7], [a1 - 0.7, z]] as Pair[]) {
        const wide = gx === x, r = wide ? [gx - 2.5, gz - 1, gx + 2.5, gz + 1] as const : [gx - 1, gz - 2.5, gx + 1, gz + 2.5] as const;
        kit.boxAt(...r, y + 2.4, 1.1, red);
        for (const s of [-1, 1]) {
          const q = wide ? [gx + s * 2.2 - 0.5, gz - 1, gx + s * 2.2 + 0.5, gz + 1] as const : [gx - 1, gz + s * 2.2 - 0.5, gx + 1, gz + s * 2.2 + 0.5] as const;
          kit.boxAt(...q, y, 2.4, red);
          kit.solid(...q, y, y + 3.4, id);
        }
      }
      // The prayer hall on the west side, open to the court, under three domes and between two minarets.
      const inner = hall(kit, [a0, c0 + 2, a0 + 6, c1 - 2], y, 4, RED, { trim: MARBLE, floor: '#8f3f4a' });
      for (const s of [-1, 1]) kit.boxAt(a0 + 6, z + s * 1.75 - 0.3, a0 + 6.4, z + s * 1.75 + 0.3, y, 5.2, { ...inner, color: MARBLE });
      kit.boxAt(a0 + 6, z - 2.05, a0 + 6.4, z + 2.05, y + 3.9, 1.3, { ...inner, color: MARBLE });
      const white: Style = { ...inner, color: MARBLE };
      for (const [gx, gz, dx, dz] of [[x, c1 - 0.7, 1, 0], [a1 - 0.7, z, 0, 1], [x, c0 + 0.7, 1, 0]] as const) bollards(kit, gx, gz, dx, dz, 2.4, y);
      for (const [dz, r] of [[-6.4, 2], [0, 2.5], [6.4, 2]] as const) {
        kit.m.cylinder(at(a0 + 2.8, y + 4.3, z + dz), r * 0.92, r * 0.92, 0.7, 12, white);
        onion(kit, a0 + 2.8, y + 5, z + dz, r, white, { stripe: '#4a4654', sides: 32 });
      }
      for (const s of [c0 + 1.2, c1 - 1.2]) {
        for (let i = 0; i < 6; i++) kit.m.cylinder(at(a0 + 5, y + i * 1.7, s), 0.72 - i * 0.05, 0.67 - i * 0.05, 1.7, 8, i % 2 ? white : red);
        kiosk(kit, a0 + 5, y + 10.2, s, 0.62, red, white);
        kit.physics.addCylinder(at(a0 + 5, y + 5, s), 5, 0.75, { occluderId: id });
      }
    },
  },
  connaught: {
    size: [106, 106],
    draw(kit, { at: [x, z] }) {
      // White crescents between the spokes, two floors high, with a walk of columns all round.
      for (let q = 0; q < 4; q++) crescent(kit, x, z, 37, 52, (q * Math.PI) / 2 + 0.23, ((q + 1) * Math.PI) / 2 - 0.23, 5.4, WHITE);
      kit.begin(x, z);
      const grass: FaceStyle = { color: '#6f9f62', surface: 'earth' }, ring = Array.from({ length: 24 }, (_, i) => at(x + Math.sin((i / 24) * Math.PI * 2) * 17, 0.03, z + Math.cos((i / 24) * Math.PI * 2) * 17));
      kit.m.face(ring, grass);
      for (const r of [[x - 1.2, z - 17, x + 1.2, z + 17], [x - 17, z - 1.2, x + 17, z + 1.2]] as const) kit.m.slab(...r, 0.045, { color: '#c9b79a', surface: 'paving' });
      // The great flag of Central Park, kept low enough for the rain.
      const id = kit.newId(), pole: FaceStyle = { color: '#e9efe2', id, outline: true };
      kit.m.cylinder(at(x, 0, z), 1.8, 1.6, 0.5, 12, { color: SAND, id, outline: true });
      kit.m.cylinder(at(x, 0.5, z), 0.16, 0.1, 15, 6, pole);
      for (const [i, color] of ['#2f7d3b', '#f3f1e6', '#e88a2c'].entries()) kit.boxAt(x + 0.1, z - 0.05, x + 4.6, z + 0.05, 12.4 + i, 1, { color, id, outline: true });
      kit.boxAt(x + 2.1, z + 0.05, x + 2.7, z + 0.09, 13.6, 0.6, { color: '#2b3f8f', id });
      kit.physics.addCylinder(at(x, 1, z), 1, 1.7);
    },
  },
  indiaGate: {
    size: [30, 30],
    draw(kit, { at: [x, z] }, { min: [x0, z0], max: [x1, z1] }) {
      kit.begin(x, z);
      const id = kit.occluderId(), stone: Style = { color: '#dcb98a', surface: 'plaster', id, outline: true }, pale: Style = { ...stone, color: '#ead2a8' };
      kit.m.slab(x0, z0, x1, z1, 0.02, { color: '#b9a888', surface: 'paving' });
      // The great arch faces east and west, along Kartavya Path.
      for (const s of [-1, 1]) {
        const [a, b] = s < 0 ? [z - 7.5, z - 3] : [z + 3, z + 7.5];
        kit.boxAt(x - 3.2, a, x + 3.2, b, 0, 1.2, { ...pale, grounding: 0.4 });
        kit.boxAt(x - 2.8, a + 0.3, x + 2.8, b - (s < 0 ? 0 : 0.3), 1.2, 10.8, stone);
        kit.boxAt(x - 1.1, s > 0 ? b - 0.3 : a + 0.28, x + 1.1, s > 0 ? b - 0.24 : a + 0.3, 1.4, 5.4, { color: SHADOW, id });
        kit.solid(x - 3.2, a, x + 3.2, b, 0, 12, id);
        // The shoulders of the arch.
        for (let i = 0; i < 3; i++) kit.boxAt(x - 2.8, s < 0 ? z - 3 : z + 3 - 0.55 * (i + 1), x + 2.8, s < 0 ? z - 3 + 0.55 * (i + 1) : z + 3, 9.2 + i * 0.9, 0.9, stone);
      }
      kit.boxAt(x - 2.8, z - 7.2, x + 2.8, z + 7.2, 11.9, 1.5, stone);
      kit.boxAt(x - 3.3, z - 7.7, x + 3.3, z + 7.7, 13.4, 0.5, pale);
      kit.boxAt(x - 2.5, z - 6.4, x + 2.5, z + 6.4, 13.9, 1.7, stone);
      kit.boxAt(x + 2.5, z - 3.6, x + 2.56, z + 3.6, 14.3, 0.9, { color: '#8a6a48', id });
      kit.boxAt(x - 1.8, z - 3, x + 1.8, z + 3, 15.6, 0.8, pale);
      kit.m.cylinder(at(x, 16.4, z), 1.3, 1.6, 0.6, 12, pale);
      kit.solid(x - 2.8, z - 7.2, x + 2.8, z + 7.2, 11.9, 16.4, id);
      for (const s of [-1, 1]) {
        kit.lamps.push({ position: at(x + 5, 2.5, z + s * 5.5), radius: 8, color: '#ffd9a0', from: 0 });
        kit.halos.push({ position: at(x + 3.4, 4, z + s * 5.2), size: 70, color: '#ffcf8a', opacity: 0.35, with: 'lamps' });
      }
    },
  },
  bhavan: {
    size: [34, 64],
    draw(kit, { at: [x, z] }, { min: [x0, z0], max: [x1, z1] }) {
      kit.begin(x, z);
      const id = kit.occluderId(), cream: Style = { color: '#e6cfa2', surface: 'plaster', id, outline: true }, red: Style = { color: '#b5634a', surface: 'plaster', id, outline: true };
      kit.boxAt(x0, z0, x1 - 8, z1, 0, 2, { ...red, grounding: 0.4 });
      kit.boxAt(x0 + 1, z0 + 1, x1 - 9, z1 - 1, 2, 5.6, { ...cream, top: { color: SAND, surface: 'paving' } });
      arches(kit, x0 + 1, z0 + 1, x1 - 9, z1 - 1, 2.3, 4, 2.8, id, '#5f5a66');
      kit.solid(x0, z0, x1 - 8, z1, 0, 8, id);
      // Columns and wide steps in the middle, towards Kartavya Path.
      for (let i = 0; i < 7; i++) kit.boxAt(x1 - 8 + i * 0.7, z - 10, x1 - 7.3 + i * 0.7, z + 10, 0, 1.75 - i * 0.25, { color: i % 2 ? '#d9c49a' : '#c9b184', surface: 'kerb', id });
      for (let dz = -9; dz <= 9; dz += 2) kit.m.cylinder(at(x1 - 8.3, 1.9, z + dz), 0.42, 0.36, 5.4, 8, cream);
      kit.boxAt(x1 - 9.4, z - 10, x1 - 7.6, z + 10, 7.3, 0.8, cream);
      kit.solid(x1 - 8, z - 10, x1 - 6, z + 10, 0, 1.6);
      kit.m.cylinder(at(x - 3, 7.6, z), 6, 6, 2.4, 16, cream);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        kit.m.cylinder(at(x - 3 + Math.sin(a) * 5.9, 7.9, z + Math.cos(a) * 5.9), 0.3, 0.3, 1.8, 5, { color: '#7d6a5a', id });
      }
      dome(kit, x - 3, 10, z, 5.4, { color: '#4f7f78', surface: 'tiles', id, outline: true }, 1, null);
      for (const dz of [-24, 24]) kiosk(kit, x - 3, 7.6, z + dz, 1.9, cream, { color: '#4f7f78', id, outline: true });
    },
  },
  secretariat: {
    size: [42, 26],
    draw(kit, { at: [x, z] }, { min: [x0, z0], max: [x1, z1] }) {
      kit.begin(x, z);
      const id = kit.occluderId(), cream: Style = { color: '#dfc396', surface: 'plaster', id, outline: true }, red: Style = { color: '#b5634a', surface: 'plaster', id, outline: true };
      kit.boxAt(x0, z0, x1, z1, 0, 1.8, { ...red, grounding: 0.4 });
      kit.boxAt(x0 + 0.5, z0 + 0.5, x1 - 0.5, z1 - 0.5, 1.8, 5, { ...cream, top: { color: SAND, surface: 'paving' } });
      arches(kit, x0 + 0.5, z0 + 0.5, x1 - 0.5, z1 - 0.5, 2.1, 3.6, 2.7, id, '#5f5a66');
      kit.m.cylinder(at(x, 6.8, z), 3, 3, 1.4, 12, cream);
      dome(kit, x, 8.2, z, 2.8, cream);
      for (const dx of [-16, 16]) kiosk(kit, x + dx, 6.8, z, 1.5, cream, red);
      kit.solid(x0, z0, x1, z1, 0, 8, id);
    },
  },
  parliament: {
    size: [34, 34],
    draw(kit, { at: [x, z] }) {
      kit.begin(x, z);
      const id = kit.occluderId(), cream: Style = { color: '#e2c79a', surface: 'plaster', id, outline: true }, red: Style = { color: '#b5634a', surface: 'plaster', id, outline: true }, r = 16;
      kit.m.cylinder(at(x, 0, z), r, r, 1.5, 32, { ...red, grounding: 0.4, top: { color: SAND } });
      kit.m.cylinder(at(x, 1.5, z), r - 1.6, r - 1.6, 4.3, 32, { color: '#8d7860', id });
      // The ring of columns everyone knows.
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        kit.m.cylinder(at(x + Math.sin(a) * (r - 0.7), 1.5, z + Math.cos(a) * (r - 0.7)), 0.34, 0.3, 4.3, 6, cream);
      }
      kit.m.cylinder(at(x, 5.8, z), r - 0.1, r - 0.1, 0.9, 32, { ...cream, top: { color: SAND } });
      kit.m.cylinder(at(x, 6.7, z), r - 4, r - 4, 1.3, 32, { ...cream, top: { color: '#c9b184' } });
      dome(kit, x, 8, z, 4.2, cream, 0.55, null);
      kit.physics.addCylinder(at(x, 4, z), 4, r, { occluderId: id });
    },
  },
  humayun: { size: [44, 44], draw: (kit, { at: [x, z] }) => garden(kit, x, z, 22, () => tomb(kit, x, z, 9, RED, MARBLE)) },
  safdarjung: { size: [32, 32], draw: (kit, { at: [x, z] }) => garden(kit, x, z, 16, () => tomb(kit, x, z, 6, '#c9805e', '#f0dcc0')) },
  lodhi: {
    size: [30, 26],
    draw(kit, { at: [x, z] }) {
      kit.begin(x, z);
      for (const [dx, dz, r] of [[-7, 0, 4.6], [8, 3, 3.6]] as const) {
        const id = kit.occluderId(), stone: Style = { color: '#a8917a', surface: 'plaster', id, outline: true };
        kit.m.cylinder(at(x + dx, 0, z + dz), r, r * 0.97, 4, 8, { ...stone, grounding: 0.4 });
        kit.m.cylinder(at(x + dx, 4, z + dz), r * 1.05, r * 1.05, 0.5, 8, stone);
        for (let i = 0; i < 8; i++) {
          const a = ((i + 0.5) / 8) * Math.PI * 2, out = r * 0.93;
          kit.m.box(at(x + dx + Math.sin(a) * out, 0.1, z + dz + Math.cos(a) * out), r * 0.36, 2.7, 0.3, { color: SHADOW, id, rotY: a });
          kiosk(kit, x + dx + Math.sin(a) * r * 0.8, 4.5, z + dz + Math.cos(a) * r * 0.8, 0.5, stone, stone);
        }
        dome(kit, x + dx, 4.5, z + dz, r * 0.72, stone, 1.05);
        kit.physics.addCylinder(at(x + dx, 3, z + dz), 3, r, { occluderId: id });
      }
    },
  },
  puranaQila: {
    size: [70, 66],
    draw(kit, { at: [x, z] }, { min, max }) {
      const stone = '#a9735a';
      rampart(kit, min, max, 5, stone, [{ side: 'w', at: z, half: 5 }, { side: 's', at: x, half: 5 }]);
      gatehouse(kit, min[0] + 1, z, 5, 8.6, stone, 'x');
      gatehouse(kit, x, max[1] - 1, 5, 8.2, stone, 'z');
      // Sher Mandal, the small tower an emperor fell down.
      kit.begin(x + 8, z - 4);
      const id = kit.occluderId(), red: Style = { color: RED, surface: 'plaster', id, outline: true };
      kit.m.cylinder(at(x + 8, 0, z - 4), 4, 4, 3.4, 8, { ...red, grounding: 0.4, top: { color: SAND } });
      kit.m.cylinder(at(x + 8, 3.4, z - 4), 3.6, 3.6, 3, 8, { ...red, top: { color: SAND } });
      kiosk(kit, x + 8, 6.4, z - 4, 1.5, red, red);
      kit.physics.addCylinder(at(x + 8, 3.2, z - 4), 3.2, 4, { occluderId: id });
      kit.begin(x - 10, z - 16);
      const hall = kit.occluderId(), sand: Style = { color: '#b9805e', surface: 'plaster', id: hall, outline: true };
      kit.boxAt(x - 22, z - 21, x + 2, z - 12, 0, 5, { ...sand, grounding: 0.4, top: { color: SAND } });
      arches(kit, x - 22, z - 21, x + 2, z - 12, 0, 3.8, 4.6, hall);
      dome(kit, x - 10, 5, z - 16.5, 3, sand);
      kit.solid(x - 22, z - 21, x + 2, z - 12, 0, 6, hall);
    },
  },
  kotla: {
    size: [22, 20],
    draw(kit, { at: [x, z] }) {
      kit.begin(x, z);
      const id = kit.occluderId(), rubble: Style = { color: '#9a8468', surface: 'brick', id, outline: true };
      // Three ruined steps with the old polished pillar on top.
      for (const [half, y] of [[7, 0], [5, 2], [3.2, 4]] as const) {
        kit.boxAt(x - half, z - half, x + half, z + half, y, 2, { ...rubble, grounding: y ? 0 : 0.4, top: { color: '#a8a07e', surface: 'earth' } });
        arches(kit, x - half, z - half, x + half, z + half, y, 1.5, 2.2, id);
        kit.solid(x - half, z - half, x + half, z + half, y, y + 2, id);
      }
      kit.m.cylinder(at(x, 6, z), 0.55, 0.36, 7, 8, { color: '#c9a27a', id, outline: true });
    },
  },
  rajGhat: {
    size: [28, 28],
    draw(kit, { at: [x, z] }, { min: [x0, z0], max: [x1, z1] }) {
      kit.begin(x, z);
      const id = kit.newId(), stone: FaceStyle = { color: '#cfc4a8', surface: 'plaster', id, outline: true };
      kit.m.slab(x0, z0, x1, z1, 0.02, { color: '#6f9f62', surface: 'earth' });
      for (const r of [[x0, z0, x - 1.3, z0 + 0.6], [x + 1.3, z0, x1, z0 + 0.6], [x0, z1 - 0.6, x - 1.3, z1], [x + 1.3, z1 - 0.6, x1, z1], [x0, z0, x0 + 0.6, z - 1.3], [x0, z + 1.3, x0 + 0.6, z1], [x1 - 0.6, z0, x1, z1]] as const) {
        kit.boxAt(...r, 0, 1, stone);
        kit.solid(...r, 0, 1);
      }
      for (const r of [[x - 1.3, z0, x + 1.3, z1], [x0, z - 1.3, x1, z + 1.3]] as const) kit.m.slab(...r, 0.035, { color: '#d8ccb0', surface: 'paving' });
      for (const [gx, gz, dx, dz] of [[x, z0 + 0.3, 1, 0], [x, z1 - 0.3, 1, 0], [x0 + 0.3, z, 0, 1]] as const) bollards(kit, gx, gz, dx, dz, 1.3);
      // Black marble, and a flame that the rain has never put out. Nobody walks on it.
      kit.boxAt(x - 2.2, z - 2.2, x + 2.2, z + 2.2, 0, 0.5, { color: '#23222e', id, outline: true, top: { color: '#343444' } });
      kit.solid(x - 2.5, z - 2.5, x + 2.5, z + 2.5, 0, 3);
      // Fresh garlands every morning: a ring of marigolds, with roses inside it.
      for (const [n, r, colors] of [[18, 1.15, ['#f2a13a', '#e8772e']], [10, 0.6, ['#c9405a', '#f6f2e6']]] as const) for (let i = 0; i < n; i++) kit.m.cylinder(at(x + Math.sin((i / n) * Math.PI * 2) * r, 0.5, z + 0.3 + Math.cos((i / n) * Math.PI * 2) * r), 0.16, 0.12, 0.1, 5, { color: colors[i % 2] as string, id });
      kit.m.cylinder(at(x, 0.5, z - 1.5), 0.22, 0.05, 0.7, 6, { color: '#ffb04a', emissive: 1, id: kit.newId() });
      kit.halos.push({ position: at(x, 1, z - 1.4), size: 40, color: '#ffa04a', opacity: 0.6 });
    },
  },
  jantarMantar: {
    size: [22, 18],
    draw(kit, { at: [x, z] }) {
      kit.begin(x, z);
      const id = kit.occluderId(), red: Style = { color: '#c9533c', surface: 'plaster', id, outline: true }, top: FaceStyle = { color: '#e8d6b0', id, outline: true };
      // A staircase to nowhere that tells the time, and two round companions.
      const w = 1, x0 = x - 9, x1 = x + 3, h = 8, z0 = z - 3 - w, z1 = z - 3 + w;
      kit.m.face([at(x0, 0, z1), at(x1, 0, z1), at(x1, h, z1)], red);
      kit.m.face([at(x1, 0, z0), at(x0, 0, z0), at(x1, h, z0)], red);
      kit.m.face([at(x1, 0, z1), at(x1, 0, z0), at(x1, h, z0), at(x1, h, z1)], red);
      kit.m.face([at(x0, 0, z0), at(x0, 0, z1), at(x1, h, z1), at(x1, h, z0)], top);
      kit.physics.addHull([at(x0, 0, z0), at(x0, 0, z1), at(x1, 0, z0), at(x1, 0, z1), at(x1, h, z0), at(x1, h, z1)], { occluderId: id });
      for (const dx of [-5, 3.5]) {
        kit.m.cylinder(at(x + dx, 0, z + 4.5), 3, 3, 2.6, 12, { ...red, grounding: 0.4, top: { color: '#8f3f34' } });
        kit.m.cylinder(at(x + dx, 2.6, z + 4.5), 0.25, 0.2, 1.6, 6, top);
        kit.physics.addCylinder(at(x + dx, 1.3, z + 4.5), 1.3, 3);
      }
    },
  },
  qutubMinar: {
    size: [40, 34],
    draw(kit, { at: [x, z] }) {
      kit.begin(x, z);
      const id = kit.occluderId();
      // Five tapering storeys, fluted below and banded above, with a balcony between each.
      let y = 0, r = 2.5;
      for (const [h, color] of [[8.2, '#b9654a'], [5.6, '#c47252'], [4.6, '#b9654a'], [3.4, '#e2cdaa'], [2.8, '#c98a68']] as const) {
        const next = r - h * 0.07;
        kit.m.cylinder(at(x, y, z), r, next, h, 12, { color, surface: 'brick', id, outline: true, grounding: y ? 0 : 0.4 });
        for (const t of [0.35, 0.7]) kit.m.cylinder(at(x, y + h * t, z), r - (r - next) * t + 0.07, r - (r - next) * t + 0.07, 0.35, 12, { color: '#e2cdaa', id });
        kit.m.cylinder(at(x, y + h, z), next + 0.15, next + 0.6, 0.5, 12, { color: '#9c5a44', id, outline: true, top: { color: SAND } });
        y += h + 0.5;
        r = next;
      }
      kit.m.cylinder(at(x, y, z), r, 0.1, 0.9, 12, { color: '#d9b98a', id, outline: true });
      kit.physics.addCylinder(at(x, 12, z), 12, 2.4, { occluderId: id });
      // What is left of the mosque beside it, and the iron pillar that does not rust.
      const ruin = kit.occluderId(), stone: Style = { color: '#b08a68', surface: 'brick', id: ruin, outline: true };
      for (let i = 0; i < 4; i++) {
        const a = x - 17 + i * 4.4;
        kit.boxAt(a, z - 13, a + 1.5, z - 11.6, 0, 4.6 + (i % 2) * 1.6, { ...stone, grounding: 0.4 });
        kit.solid(a, z - 13, a + 1.5, z - 11.6, 0, 5, ruin);
        if (i < 3) kit.boxAt(a + 1.5, z - 13, a + 4.4, z - 11.6, 3.6, 1, stone);
      }
      kit.m.cylinder(at(x - 9, 0, z - 5), 0.24, 0.18, 4.6, 8, { color: '#2c2c3a', id: kit.newId(), outline: true });
      kit.physics.addCylinder(at(x - 9, 2.3, z - 5), 2.3, 0.26);
    },
  },
  lotus: {
    size: [44, 44],
    draw(kit, { at: [x, z] }, { min, max }) {
      precinct(kit, ...min, ...max, x, z, '#e6dfcc', '#cfc4a8');
      const id = kit.occluderId(), white: Style = { color: MARBLE, id, outline: true }, shade: Style = { ...white, color: '#dfe3e0' }, turn = (Math.PI * 2) / 9;
      kit.m.cylinder(at(x, 0, z), 20, 19.6, 0.1, 27, { color: '#c9b79a', surface: 'paving', id: kit.newId(), top: { color: '#d8ccb0', surface: 'paving' } });
      // Nine pools, with a way in between each two.
      for (let i = 0; i < 9; i++) {
        const a = (i + 0.5) * turn, p = (r: number, off: number): Vec3 => at(x + Math.sin(a + off) * r, 0.13, z + Math.cos(a + off) * r);
        kit.m.face([p(12.6, -0.2), p(18, -0.24), p(18, 0.24), p(12.6, 0.2)], { color: '#4fb3c0', surface: 'water' });
        kit.physics.addHull([0, 0.5].flatMap((y) => [p(12.6, -0.2), p(18, -0.24), p(18, 0.24), p(12.6, 0.2)].map((q) => ({ ...q, y }))));
      }
      // Three rings of nine marble petals: the outer ones lean out over the pools, the inner ones close like a bud.
      const petal = (a: number, foot: number, tip: number, wide: number, low: number, high: number, style: Style): void => {
        const s = (r: number, off: number, y: number): Vec3 => at(x + Math.sin(a) * r + Math.cos(a) * off, y, z + Math.cos(a) * r - Math.sin(a) * off);
        const belly = Math.max(foot, tip) + 1.1, mid = (low + high) * 0.5;
        const l0 = s(foot, -wide, low), l1 = s(belly, -wide * 0.8, mid), r0 = s(foot, wide, low), r1 = s(belly, wide * 0.8, mid), ridge = s(belly + 0.9, 0, mid), root = s(foot + 1, 0, low), top = s(tip, 0, high);
        kit.m.face([l0, root, ridge, l1], shade);
        kit.m.face([root, r0, r1, ridge], style);
        kit.m.face([l1, ridge, top], shade);
        kit.m.face([ridge, r1, top], style);
        // The back of a petal shows over its neighbours.
        kit.m.face([r0, l0, l1, r1], shade);
        kit.m.face([r1, l1, top], shade);
      };
      for (let i = 0; i < 9; i++) {
        const a = (i + 0.5) * turn;
        petal(i * turn, 5.6, 1.6, 2.3, 4.6, 12.5, white);
        petal(a, 8.2, 7.4, 2, 0.1, 8.6, white);
        petal(a, 9.9, 12.2, 1.9, 0.1, 3.4, white);
        kit.physics.addBox(at(x + Math.sin(a) * 9.3, 2.2, z + Math.cos(a) * 9.3), at(1.85, 2.1, 1), a, { occluderId: id });
      }
      // One quiet round hall, open to everybody, with benches and nothing else.
      kit.m.cylinder(at(x, 0.1, z), 8.6, 8.6, 0.05, 24, { color: '#b9a888', surface: 'plaster', id: kit.newId() });
      dome(kit, x, 3.1, z, 8.2, shade, 0.5, null);
      kit.m.cylinder(at(x, 6.4, z), 3.4, 1.2, 5, 9, shade);
      kit.physics.addCylinder(at(x, 6, z), 2.4, 7.8, { occluderId: id });
      for (const side of [-1, 1]) for (const dz of [-3.6, -1.2, 1.2, 3.6]) bench(kit, x + side * 3.4, z + dz, 3, 0.15);
      kit.lamps.push({ position: at(x, 3.4, z), radius: 10, color: '#ffedc8', from: 0 });
      kit.halos.push({ position: at(x, 3, z + 11), size: 90, color: '#fff0d0', opacity: 0.25, with: 'lamps' });
    },
  },
  akshardham: {
    size: [56, 52],
    draw(kit, { at: [x, z] }, { min, max }) {
      precinct(kit, ...min, ...max, x, z, '#d99a80', '#c9a48a');
      const base = kit.newId(), y = 1.56;
      kit.boxAt(x - 15, z - 12, x + 15, z + 12, 0, y, { color: '#ecc9b0', surface: 'plaster', id: base, outline: true, grounding: 0.4, top: { color: SAND, surface: 'paving' } });
      arches(kit, x - 15, z - 12, x + 15, z + 12, 0.15, 1.1, 1.7, base, '#b5735f');
      kit.solid(x - 15, z - 12, x + 15, z + 12, 0, y);
      for (const [sx, sz, dx, dz] of [[x, z + 12, 0, 1], [x, z - 12, 0, -1], [x + 15, z, 1, 0], [x - 15, z, -1, 0]] as const) stairs(kit, sx, sz, dx, dz, 6, y, '#ecc9b0');
      const pink = hall(kit, [x - 12, z - 9, x + 12, z + 9], y, 5.2, '#cf8f78', { trim: '#ecc9b0', roof: '#e2b79c', floor: '#c9785f' }), pale: Style = { ...pink, color: '#ecc9b0' }, top = y + 5.5;
      for (const [dx, dz, r] of [[0, 0, 3.7], [-8, -5, 2], [8, -5, 2], [-8, 5, 2], [8, 5, 2], [0, 6.2, 1.5], [0, -6.2, 1.5]] as const) {
        // Each dome climbs in rings of carving, and small pavilions stand round the biggest.
        const n = r > 3 ? 5 : 3, k = r * 1.1;
        for (let i = 0; i < n; i++) {
          const w = k * (1 - i * 0.1), y0 = top + i * r * 0.2;
          lathe(kit, x + dx, y0, z + dz, [[w, 0], [w, r * 0.13], [w * 1.07, r * 0.13], [w * 1.07, r * 0.2], [w * 0.85, r * 0.2]], 16, [i % 2 ? pale : pink], 0.05);
        }
        onion(kit, x + dx, top + n * r * 0.2, z + dz, k * (1 - n * 0.1) + 0.25, pink, { stripe: '#ecc9b0', flute: 0.08, sides: 20, cap: '#ecc9b0' });
      }
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.4;
        chhatri(kit, x + Math.sin(a) * 4.9, top, z + Math.cos(a) * 4.5, 0.55, pale, pink);
      }
      for (const dx of [-11, -4, 4, 11]) chhatri(kit, x + dx, top, z + 8.3, 0.8, pale, pink);
      for (const dz of [-8.3, -2.8, 2.8]) chhatri(kit, x + 11.2, top, z + dz, 0.8, pale, pink);
      crest(kit, [x - 12, z - 9, x + 12, z + 9], top, 0.5, pale);
      sanctum(kit, x - 7.5, z, y, '#e9b49a');
    },
  },
  exhibition: {
    size: [64, 40],
    draw(kit, { at: [x, z], size = [64, 40] }) {
      kit.begin(x, z);
      const id = kit.occluderId(), n = 28, [w, d] = size, style: Style = { color: '#d9d4c6', surface: 'plaster', id, outline: true };
      const p = (i: number, y: number, k: number): Vec3 => at(x + Math.sin((i / n) * Math.PI * 2) * (w / 2) * k, y, z + Math.cos((i / n) * Math.PI * 2) * (d / 2) * k);
      // A great shallow dish, glazed all the way round.
      for (let i = 0; i < n; i++) {
        kit.m.face([p(i, 0, 0.86), p(i + 1, 0, 0.86), p(i + 1, 1.2, 0.86), p(i, 1.2, 0.86)], style);
        kit.m.face([p(i, 1.2, 0.86), p(i + 1, 1.2, 0.86), p(i + 1, 5.2, 0.95), p(i, 5.2, 0.95)], { color: i % 2 ? '#3f6f86' : '#4d8296', surface: 'glass', id });
        kit.m.face([p(i, 5.2, 0.98), p(i + 1, 5.2, 0.98), p(i + 1, 6.6, 1), p(i, 6.6, 1)], style);
      }
      kit.m.face(Array.from({ length: n }, (_, i) => p(i, 6.6, 1)), { color: '#c9cfc9', surface: 'paving', id, outline: true });
      kit.m.cylinder(at(x, 6.6, z), d * 0.24, d * 0.2, 0.8, 20, style);
      kit.physics.addHull([0, 7].flatMap((y) => Array.from({ length: n / 2 }, (_, i) => p(i * 2, y, 0.97))), { occluderId: id });
    },
  },
  railway: {
    size: [50, 14],
    draw(kit, { color = '#d8c9a8' }, { min: [x0, z0], max: [x1, z1] }) {
      const x = (x0 + x1) / 2, id = kit.occluderId(), front = z1 - 2;
      kit.building({
        min: [x0, z0], max: [x1, front], id, height: 6, storeys: 2, wall: 'plaster', color, roof: 'flat', roofColor: '#a89c8c', rise: 0.7,
        door: 'shop', doorColor: '#26304e', windows: Math.round((x1 - x0) / 3), lit: true, awning: '#c9503c', tank: false,
      });
      const stone: Style = { color: RED, surface: 'plaster', id, outline: true };
      for (const dx of [-7, 7]) {
        kit.boxAt(x + dx - 1.6, front - 3, x + dx + 1.6, front + 0.4, 0, 8.4, stone);
        kiosk(kit, x + dx, 8.4, front - 1.3, 1.3, stone, { color: WHITE, id, outline: true });
      }
      kit.boxAt(x - 1.3, front + 0.1, x + 1.3, front + 0.26, 5.1, 1.7, { color: '#fff0c0', surface: 'lamp', emissive: 0.8, id });
      kit.boxAt(x - 0.06, front + 0.26, x + 0.06, front + 0.3, 5.9, 0.7, { color: '#2c3350', id });
      kit.boxAt(x - 0.06, front + 0.26, x + 0.5, front + 0.3, 5.9, 0.1, { color: '#2c3350', id });
    },
  },
  /** Offices: a tall slab in bands of concrete and glass. */
  tower: {
    size: [20, 18],
    draw(kit, { color = '#b9b3a6' }, { min: [x0, z0], max: [x1, z1] }, limit) {
      const id = kit.occluderId(), floors = Math.max(2, Math.min(6, Math.floor((limit - 1) / 3))), h = floors * 3, wall: Style = { color, surface: 'plaster', id, outline: true };
      kit.boxAt(x0, z0, x1, z1, 0, h, { ...wall, grounding: 0.45, top: { color: '#94908c', surface: 'paving' } });
      for (let f = 0; f < floors; f++) {
        kit.boxAt(x0 + 0.8, z1, x1 - 0.8, z1 + 0.06, f * 3 + 1, 1.3, { color: f % 2 ? '#3f6a80' : '#35586f', surface: 'glass', id });
        kit.boxAt(x1, z0 + 0.8, x1 + 0.06, z1 - 0.8, f * 3 + 1, 1.3, { color: f % 2 ? '#3f6a80' : '#35586f', surface: 'glass', id });
      }
      for (let x = x0 + 2.4; x < x1 - 1; x += 3.4) kit.boxAt(x, z1, x + 0.5, z1 + 0.3, 0, h, wall);
      kit.boxAt(x0 + 3, z0 + 3, x0 + 9, z0 + 8, h, 2, { color: '#a89c8c', id, outline: true });
      kit.boxAt(x1 - 7, z1 - 0.3, x1 - 1, z1 + 0.45, h * 0.5, 1.3, { color: kit.rng.pick(['#c9503c', '#2f7f86', '#3f4d86']), id: id + 1, outline: true });
      kit.solid(x0, z0, x1, z1, 0, h, id);
    },
  },
};

/** Lawns in four quarters with paths between, as the Mughals laid them out. */
function garden(kit: Kit, x: number, z: number, half: number, building: () => void): void {
  kit.begin(x, z);
  kit.m.slab(x - half, z - half, x + half, z + half, 0.02, { color: '#6f9f62', surface: 'earth' });
  for (const r of [[x - 1.3, z - half, x + 1.3, z + half], [x - half, z - 1.3, x + half, z + 1.3]] as const) kit.m.slab(...r, 0.035, { color: '#d0b48e', surface: 'paving' });
  building();
}
