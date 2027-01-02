import type { Kit, Pair } from '../Kit';
import { around, chhatri, crest, inset, lathe, onion, round, type Box } from './holy/Parts';
import type { Landmark } from './Landmarks';
import { battlements } from './Monuments';
import { arches, at, bench, DARK_RED, GOLD, MARBLE, SAND, SHADOW, type Style } from './Shapes';

const FORT = '#b04a36', COURSE = '#d9876a', LAWN = '#6f9f62', CREAM = '#ead4a6', FOOT = '#b8654a', DEEP = '#6b4a44', COPPER = '#5d7f78';
const TRICOLOUR = ['#2f7d3b', '#f3f1e6', '#e88a2c'] as const;

/** The flag of India on a pole, from a given height. */
function tricolour(kit: Kit, x: number, y: number, z: number, pole: number, wide: number): void {
  const id = kit.newId(), band = wide * 0.22;
  kit.m.cylinder(at(x, y, z), 0.1, 0.07, pole, 6, { color: '#e9efe2', id, outline: true });
  TRICOLOUR.forEach((color, i) => kit.boxAt(x + 0.08, z - 0.04, x + 0.08 + wide, z + 0.04, y + pole - band * (3 - i), band, { color, id, outline: true }));
  kit.boxAt(x + wide * 0.45, z + 0.04, x + wide * 0.62, z + 0.08, y + pole - band * 1.85, band * 0.7, { color: '#2b3f8f', id });
}

function lawn(kit: Kit, r: Box, y = 0.03): void {
  kit.m.slab(...r, y, { color: LAWN, surface: 'earth' });
}

/** A jet of water in a round stone bowl. */
function fountain(kit: Kit, x: number, z: number, r: number): void {
  const id = kit.newId();
  lathe(kit, x, 0, z, [[r, 0], [r, 0.45], [r - 0.25, 0.45], [r - 0.25, 0.3]], 16, [{ color: COURSE, id, outline: true, surface: 'kerb' }]);
  kit.m.face(Array.from({ length: 16 }, (_, i) => at(x + Math.sin((i / 16) * Math.PI * 2) * (r - 0.2), 0.32, z + Math.cos((i / 16) * Math.PI * 2) * (r - 0.2))), { color: '#4fa3b5', surface: 'water' });
  kit.m.cylinder(at(x, 0.3, z), 0.1, 0.04, 1.6, 6, { color: '#dff3f0', id });
  kit.m.cylinder(at(x, 0.32, z), 0.4, 0.12, 0.4, 8, { color: '#dff3f0', id });
  kit.physics.addCylinder(at(x, 0.5, z), 0.5, r);
}

/** One stretch of the fort's wall: a sloping foot, two pale courses, a row of blind arches and rounded battlements. */
function curtain(kit: Kit, r: Box, high: number): void {
  const alongX = r[2] - r[0] > r[3] - r[1], from = alongX ? r[0] : r[1], to = alongX ? r[2] : r[3], n = Math.max(1, Math.round((to - from) / 13));
  for (let i = 0; i < n; i++) {
    const a = from + ((to - from) * i) / n, b = from + ((to - from) * (i + 1)) / n, q: Box = alongX ? [a, r[1], b, r[3]] : [r[0], a, r[2], b];
    kit.begin((q[0] + q[2]) / 2, (q[1] + q[3]) / 2);
    const id = kit.occluderId(), stone: Style = { color: FORT, surface: 'brick', id, outline: true };
    kit.boxAt(...inset(q, -0.25), 0, 1.1, { ...stone, color: DARK_RED, grounding: 0.45 });
    kit.boxAt(...q, 1.1, high - 1.1, { ...stone, top: { color: DARK_RED, surface: 'paving' } });
    for (const y of [1.1, high * 0.68, high - 0.35]) kit.boxAt(q[0] - 0.07, q[1] - 0.07, q[2] + 0.07, q[3] + 0.07, y, 0.2, { ...stone, color: COURSE, surface: 'plain' });
    arches(kit, ...q, high * 0.3, high * 0.32, 2.2, id, '#8a3529');
    battlements(kit, ...q, high, stone);
    kit.solid(...q, 0, high + 0.6, id);
  }
}

/** A round tower of the wall, with an open pavilion on top. */
function bastion(kit: Kit, x: number, z: number, r: number, high: number): void {
  kit.begin(x, z);
  const id = kit.occluderId(), stone: Style = { color: FORT, surface: 'brick', id, outline: true }, white: Style = { color: MARBLE, id, outline: true };
  lathe(kit, x, 0, z, [[r + 0.35, 0], [r + 0.1, 1.2], [r, high]], 12, [stone]);
  for (const y of [1.2, high * 0.55, high - 0.3]) lathe(kit, x, y, z, [[r + 0.16, 0], [r + 0.16, 0.24]], 12, [{ ...stone, color: COURSE, surface: 'plain' }]);
  kit.m.cylinder(at(x, high - 0.05, z), r, r, 0.06, 12, { ...stone, top: { color: DARK_RED } });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    lathe(kit, x + Math.sin(a) * (r - 0.25), high, z + Math.cos(a) * (r - 0.25), [[0.34, 0], [0.34, 0.45], [0.02, 0.85]], 5, [stone]);
  }
  chhatri(kit, x, high, z, r * 0.56, stone, white);
  kit.physics.addCylinder(at(x, high / 2, z), high / 2, r, { occluderId: id });
}

/** The gate everyone knows from the first page of the newspaper: two great towers, and seven small domes in a row between them. */
function lahoriGate(kit: Kit, x: number, z: number, half: number, high: number, through: 'x' | 'z', flag: boolean): void {
  kit.begin(x, z);
  const id = kit.occluderId(), stone: Style = { color: FORT, surface: 'brick', id, outline: true }, pale: Style = { ...stone, color: COURSE, surface: 'plain' }, white: Style = { color: MARBLE, id, outline: true };
  const spot = (along: number, across = 0): Pair => (through === 'x' ? [x + across, z + along] : [x + along, z + across]);
  const block = (a: number, b: number, c: number, d: number): Box => (through === 'x' ? [x + c, z + a, x + d, z + b] : [x + a, z + c, x + b, z + d]);
  for (const s of [-1, 1]) {
    const [tx, tz] = spot(s * half);
    lathe(kit, tx, 0, tz, [[2.9, 0], [2.6, 1.2], [2.3, high]], 8, [stone], 0, 0.5);
    for (const t of [0.12, 0.42, 0.7, 0.96]) lathe(kit, tx, high * t, tz, [[2.66 - t * 0.28, 0], [2.66 - t * 0.28, 0.22]], 8, [pale], 0, 0.5);
    for (let i = 0; i < 8; i++) {
      // A tall blind arch on every face of the tower.
      const a = (i / 8) * Math.PI * 2;
      kit.m.box(at(tx + Math.sin(a) * 2.22, high * 0.46, tz + Math.cos(a) * 2.22), 0.8, high * 0.2, 0.2, { color: '#8a3529', id, rotY: a });
    }
    kit.m.cylinder(at(tx, high, tz), 2.35, 2.35, 0.12, 8, { ...pale, top: { color: DARK_RED } });
    chhatri(kit, tx, high + 0.1, tz, 1.5, stone, white, { sides: 12 });
    kit.physics.addCylinder(at(tx, high / 2, tz), high / 2, 2.3, { occluderId: id });
  }
  const reach = half - 1.6, top = high * 0.86, lintel = block(-reach, reach, -1.5, 1.5);
  kit.boxAt(...lintel, high * 0.5, top - high * 0.5, { ...stone, top: { color: DARK_RED } });
  kit.solid(...lintel, high * 0.5, top, id);
  // The pointed arch narrows towards its crown.
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) kit.boxAt(...block(Math.min(s * reach, s * (reach - 0.5 * (i + 1))), Math.max(s * reach, s * (reach - 0.5 * (i + 1))), -1.5, 1.5), high * (0.38 + i * 0.04), high * 0.05, stone);
  kit.boxAt(...inset(lintel, -0.1), high * 0.5, 0.22, pale);
  kit.boxAt(...inset(lintel, -0.1), top - 0.1, 0.22, pale);
  const n = 7, gap = (reach * 2 - 0.5) / n;
  for (let i = 0; i < n; i++) {
    const [dx, dz] = spot((i - 3) * gap);
    kit.boxAt(...around(dx, dz, gap * 0.4, gap * 0.4), top + 0.1, 0.85, { ...stone, seen: true });
    kit.boxAt(...around(dx, dz, gap * 0.22, gap * 0.42), top + 0.15, 0.6, { color: SHADOW, id });
    onion(kit, dx, top + 0.95, dz, gap * 0.42, white, { sides: 10 });
  }
  for (const s of [-1, 1]) {
    const [mx, mz] = spot(s * (reach - 0.1));
    kit.m.cylinder(at(mx, top, mz), 0.24, 0.16, 2.4, 6, pale);
    onion(kit, mx, top + 2.4, mz, 0.26, white, { sides: 8 });
  }
  if (flag) {
    const [fx, fz] = spot(0, 0.9);
    tricolour(kit, fx, top, fz, 5, 2.6);
  }
}

/** An open hall on rows of scalloped arches, with a pavilion on each corner. It is solid: the guards have stretched a rope across. */
function audience(kit: Kit, r: Box, high: number, color: string, { trim = color, corners = true, floor = 0.5 }: { trim?: string; corners?: boolean; floor?: number } = {}): void {
  const [x0, z0, x1, z1] = r;
  kit.begin((x0 + x1) / 2, (z0 + z1) / 2);
  const id = kit.occluderId(), s: Style = { color, surface: 'plaster', id, outline: true }, white: Style = { color: MARBLE, id, outline: true };
  kit.boxAt(...inset(r, -1), 0, floor, { color: SAND, surface: 'kerb', id, grounding: 0.3 });
  kit.boxAt(...r, floor, high, { ...s, top: { color: SAND, surface: 'paving' } });
  arches(kit, ...r, floor, high * 0.8, 1.9, id);
  // Wide eaves throw a shadow over the arches.
  kit.boxAt(...inset(r, -0.55), floor + high * 0.88, 0.16, { ...s, color: trim });
  kit.boxAt(...inset(r, -0.1), floor + high - 0.05, 0.4, { ...s, color: trim, top: { color: SAND, surface: 'paving' } });
  if (corners) for (const a of [x0 + 0.8, x1 - 0.8]) for (const b of [z0 + 0.8, z1 - 0.8]) chhatri(kit, a, floor + high + 0.35, b, 0.72, s, white);
  kit.solid(...inset(r, -0.9), 0, floor + high + 0.8, id);
}

/** Cream upper floors on a red foot, with a deep shadow under the eaves: the way New Delhi was built. */
function lutyens(kit: Kit, r: Box, high: number, id: number, gap = 2.4): Style {
  const cream: Style = { color: CREAM, surface: 'plaster', id, outline: true };
  kit.boxAt(...inset(r, -0.35), 0, 1.7, { ...cream, color: FOOT, grounding: 0.4 });
  kit.boxAt(...inset(r, -0.45), 1.7, 0.18, { ...cream, color: COURSE });
  kit.boxAt(...r, 1.88, high - 1.88, { ...cream, top: { color: SAND, surface: 'paving' } });
  arches(kit, ...r, 0.25, 1.1, gap, id, DEEP);
  arches(kit, ...r, 2.3, (high - 2.3) * 0.62, gap, id, DEEP);
  kit.boxAt(...inset(r, -0.7), high - 0.85, 0.16, { ...cream, color: FOOT });
  kit.boxAt(...inset(r, -0.05), high, 0.6, { ...cream, top: { color: SAND, surface: 'paving' } });
  return cream;
}

/** Where the country is run from, and where it was run from before. */
export const CAPITAL: Record<string, Landmark> = {
  redFort: {
    size: [66, 100],
    draw(kit, { at: [x, z] }, { min: [x0, z0], max: [x1, z1] }, limit) {
      const high = 7.2, gate = Math.min(11, limit + 1), t = 2.2, half = 6.4;
      // Long red walls, with the Lahori Gate looking west down Chandni Chowk and the Delhi Gate south.
      curtain(kit, [x0, z0, x1, z0 + t], high);
      curtain(kit, [x0, z1 - t, x - half, z1], high);
      curtain(kit, [x + half, z1 - t, x1, z1], high);
      curtain(kit, [x0, z0 + t, x0 + t, z - half], high);
      curtain(kit, [x0, z + half, x0 + t, z1 - t], high);
      curtain(kit, [x1 - t, z0 + t, x1, z1 - t], high - 1.6);
      for (const [bx, bz] of [[x0 + 1.4, z0 + 1.4], [x1 - 1.4, z0 + 1.4], [x0 + 1.4, z1 - 1.4], [x1 - 1.4, z1 - 1.4], [x0 + 1.1, z - 28], [x0 + 1.1, z + 28], [x - 20, z1 - 1.1], [x + 20, z1 - 1.1]] as Pair[]) bastion(kit, bx, bz, 2.5, high + 1);
      lahoriGate(kit, x0 + 1.1, z, 5, gate, 'x', true);
      lahoriGate(kit, x, z1 - 1.1, 5, gate - 1, 'z', false);
      kit.begin(x, z);
      const path = { color: '#c98f72', surface: 'paving' } as const;
      kit.m.slab(x0 + 2.4, z - 2.2, x1 - 16, z + 2.2, 0.02, path);
      kit.m.slab(x - 2, z + 2.2, x + 2, z1 - 2.4, 0.022, path);
      for (const r of [[x0 + 4, z + 5, x - 4, z1 - 6], [x + 4, z + 9, x1 - 14, z1 - 6], [x0 + 4, z0 + 6, x - 4, z - 12], [x, z0 + 6, x1 - 14, z - 12]] as Box[]) lawn(kit, r);
      // The covered bazaar inside the gate: shops on both sides of the walk, as they have been since Shah Jahan.
      for (const s of [-1, 1]) {
        const r: Box = [x0 + 6, s < 0 ? z - 7.2 : z + 2.6, x0 + 18, s < 0 ? z - 2.6 : z + 7.2];
        kit.begin(x0 + 12, z + s * 5);
        const id = kit.occluderId(), stone: Style = { color: '#c0624a', surface: 'plaster', id, outline: true };
        kit.boxAt(...r, 0, 3.3, { ...stone, grounding: 0.4, top: { color: SAND, surface: 'paving' } });
        arches(kit, ...r, 0.1, 2.4, 2, id);
        crest(kit, r, 3.3, 0.55, stone);
        for (let i = 0; i < 5; i++) kit.boxAt(x0 + 6.7 + i * 2.35, r[3], x0 + 8.3 + i * 2.35, r[3] + 0.5, 2.3, 0.14, { color: ['#e0a94a', '#3f8f90', '#c9503c', '#7a9a6a', '#e6dcc0'][i] as string, id, outline: true });
        kit.solid(...r, 0, 3.8, id);
      }
      // The drum house, the hall of public audience, and by the river the marble rooms.
      audience(kit, [x0 + 24, z - 8.5, x0 + 30, z - 3], 5.2, '#c0624a', { trim: COURSE });
      audience(kit, [x0 + 24, z + 3, x0 + 30, z + 8.5], 5.2, '#c0624a', { trim: COURSE });
      audience(kit, [x + 3, z - 9, x + 11, z + 9], 4.4, FORT, { trim: COURSE });
      audience(kit, [x1 - 12, z - 17, x1 - 5, z - 7], 3.4, MARBLE, { trim: '#e8dcc0' });
      audience(kit, [x1 - 12, z - 2, x1 - 5, z + 12], 3, MARBLE, { trim: '#e8dcc0', corners: false });
      audience(kit, [x1 - 12, z + 20, x1 - 6, z + 28], 3, MARBLE, { trim: '#e8dcc0' });
      // The Pearl Mosque, small and white under three domes. Its door is kept shut.
      kit.begin(x1 - 14, z - 27);
      const id = kit.occluderId(), pearl: Style = { color: '#fbf7ec', surface: 'plaster', id, outline: true }, m: Box = [x1 - 18, z - 31, x1 - 10, z - 24];
      kit.boxAt(...m, 0, 4, { ...pearl, grounding: 0.3 });
      arches(kit, ...m, 0.3, 2.8, 2.4, id, '#9a948c');
      for (const [d, r] of [[-2.4, 1], [0, 1.35], [2.4, 1]] as const) onion(kit, x1 - 14, 4, z - 27.5 + d, r, pearl, { sides: 14 });
      kit.solid(...m, 0, 5.5, id);
      // The stream of paradise runs the length of the garden.
      kit.begin(x + 16, z - 24);
      kit.m.slab(x + 15.4, z0 + 7, x + 16.6, z - 12, 0.05, { color: '#4fa3b5', surface: 'water' });
      kit.m.slab(x + 4, z - 26.6, x1 - 19, z - 25.4, 0.052, { color: '#4fa3b5', surface: 'water' });
      for (const dz of [18, 30]) bench(kit, x - 10, z + dz, 2.4, 0);
      for (const s of [-1, 1]) kit.lamps.push({ position: at(x0 + 6, 3, z + s * 3), radius: 9, color: '#ffc98a', from: 0 });
      kit.halos.push({ position: at(x0 + 3, 8, z), size: 110, color: '#ff9a5a', opacity: 0.3, with: 'lamps' });
    },
  },

  bhavan: {
    size: [34, 64],
    draw(kit, { at: [x, z] }, { min: [x0, z0], max: [x1, z1] }) {
      const id = kit.occluderId(), front = x1 - 12, high = 7.4;
      kit.begin(x, z);
      // Two long wings either side of the middle block, which comes forward.
      const cream = lutyens(kit, [x0 + 1, z0 + 1, front - 3, z1 - 1], high - 0.9, id), red: Style = { ...cream, color: FOOT }, copper: Style = { ...cream, color: COPPER, surface: 'tiles' };
      lutyens(kit, [x0 + 2, z - 13, front, z + 13], high, id, 2.2);
      for (const s of [-1, 1]) lutyens(kit, [x0 + 1, s < 0 ? z0 + 1 : z1 - 9, front - 0.5, s < 0 ? z0 + 9 : z1 - 1], high, id);
      // Twelve columns, a wide flight of steps, and the forecourt.
      kit.boxAt(front, z - 11.5, front + 1.9, z + 11.5, 0, 1.9, red);
      for (let i = 0; i < 7; i++) kit.boxAt(front + 1.9 + i * 0.5, z - 9, front + 2.4 + i * 0.5, z + 9, 0, 1.75 - i * 0.25, { color: i % 2 ? '#d9b88a' : '#c99a74', surface: 'kerb', id });
      for (let i = 0; i < 12; i++) {
        const cz = z - 10.6 + i * (21.2 / 11);
        lathe(kit, front + 1.3, 1.9, cz, [[0.46, 0], [0.34, 0.2], [0.32, 4], [0.5, 4.25], [0.5, 4.45]], 8, [cream]);
      }
      kit.boxAt(front - 0.2, z - 11.5, front + 1.95, z + 11.5, 6.35, 1, cream);
      kit.boxAt(front - 0.5, z - 12, front + 2.5, z + 12, 7.2, 0.18, red);
      kit.solid(x0, z0, front, z1, 0, high + 1, id);
      kit.solid(front, z - 11.5, front + 4.4, z + 11.5, 0, 1.7, id);
      // The great dome on its drum, ringed by a stone railing like the one at Sanchi.
      const cx = x - 6;
      for (const [r, y, h, style] of [[7.6, high, 1, cream], [7, high + 1, 1.9, cream], [7.3, high + 2.9, 0.3, red]] as const) lathe(kit, cx, y, z, [[r, 0], [r, h]], 20, [style]);
      for (let i = 0; i < 20; i++) {
        const a = ((i + 0.5) / 20) * Math.PI * 2;
        kit.m.box(at(cx + Math.sin(a) * 6.9, high + 1.25, z + Math.cos(a) * 6.9), 1.1, 1.3, 0.25, { color: DEEP, id, rotY: a });
      }
      kit.m.cylinder(at(cx, high + 3.2, z), 6.5, 6.5, 0.05, 20, cream);
      round(kit, cx, high + 3.2, z, 6.1, copper, { sides: 24, tall: 1.02, flute: 0.015 });
      tricolour(kit, cx, high + 9.3, z, 3.6, 2.2);
      for (const dz of [-1, 1]) for (const px of [x0 + 5, front - 3]) chhatri(kit, px, high, z + dz * 27, 1.5, cream, red);
      for (const dz of [-16.5, 16.5]) chhatri(kit, front - 5, high - 0.3, z + dz, 1.15, cream, red);
      // Shallow bowls on the roof, which spill over as fountains.
      for (const dz of [-20.5, 20.5]) lathe(kit, front - 6, high - 0.3, z + dz, [[0.5, 0], [0.4, 0.7], [1.5, 1.1], [1.5, 1.2], [0.1, 1]], 12, [{ ...cream, color: COURSE }]);
      // The forecourt: gravel, lawns, and the Jaipur Column with its glass star.
      kit.begin(x1 - 5, z);
      kit.m.slab(front, z0, x1, z1, 0.015, { color: '#cf9a78', surface: 'paving' });
      for (const s of [-1, 1]) lawn(kit, [front + 5.5, s < 0 ? z0 + 2 : z + 6, x1 - 1, s < 0 ? z - 6 : z1 - 2]);
      for (const dz of [-20, 20]) fountain(kit, x1 - 3.6, z + dz, 1.9);
      const col = kit.occluderId(), pillar: Style = { color: '#efe0bc', id: col, outline: true, surface: 'plaster' };
      kit.boxAt(...around(x1 - 3.6, z, 1.2, 1.2), 0, 1.3, { ...pillar, color: FOOT });
      lathe(kit, x1 - 3.6, 1.3, z, [[0.62, 0], [0.5, 0.3], [0.42, 6.6], [0.7, 7], [0.7, 7.2], [0.3, 7.5], [0.5, 8]], 10, [pillar]);
      kit.m.cylinder(at(x1 - 3.6, 9.2, z), 0.02, 0.45, 0.5, 6, { color: '#cfeef0', id: col, emissive: 0.5 });
      kit.m.cylinder(at(x1 - 3.6, 9.7, z), 0.45, 0.02, 0.6, 6, { color: '#cfeef0', id: col, emissive: 0.5 });
      kit.physics.addCylinder(at(x1 - 3.6, 3, z), 3, 1.25, { occluderId: col });
      for (const s of [-1, 1]) kit.lamps.push({ position: at(front + 6, 3, z + s * 6), radius: 10, color: '#ffd9a0', from: 0 });
      kit.halos.push({ position: at(front, 6, z), size: 130, color: '#ffcf8a', opacity: 0.3, with: 'lamps' });
    },
  },

  secretariat: {
    size: [42, 26],
    draw(kit, { at: [x, z] }, { min: [x0, z0], max: [x1, z1] }) {
      kit.begin(x, z);
      const id = kit.occluderId(), cream = lutyens(kit, [x0 + 1, z0 + 1, x1 - 2, z1 - 3], 6.4, id), red: Style = { ...cream, color: FOOT };
      // Porches with tall columns on the two fronts the road sees.
      for (const dx of [-13, 0, 13]) {
        kit.boxAt(x + dx - 3, z1 - 3, x + dx + 3, z1 - 1.4, 5, 1.6, cream);
        for (const c of [-2.5, -0.85, 0.85, 2.5]) lathe(kit, x + dx + c, 0, z1 - 1.9, [[0.42, 0], [0.3, 0.25], [0.28, 4.6], [0.44, 5]], 8, [cream]);
        kit.boxAt(x + dx - 3.4, z1 - 3, x + dx + 3.4, z1 - 1, 6.5, 0.16, red);
      }
      for (const [r, y, h, style] of [[4, 6.4, 0.9, cream], [3.5, 7.3, 1.6, cream], [3.8, 8.9, 0.22, red]] as const) lathe(kit, x, y, z - 1, [[r, 0], [r, h]], 14, [style]);
      for (let i = 0; i < 14; i++) kit.m.box(at(x + Math.sin(((i + 0.5) / 14) * Math.PI * 2) * 3.4, 7.5, z - 1 + Math.cos(((i + 0.5) / 14) * Math.PI * 2) * 3.4), 0.7, 1.15, 0.25, { color: DEEP, id, rotY: ((i + 0.5) / 14) * Math.PI * 2 });
      onion(kit, x, 9, z - 1, 2.9, cream, { sides: 18, tall: 0.86 });
      for (const dx of [-18, -9, 9, 18]) for (const dz of [z0 + 3.5, z1 - 5.5]) chhatri(kit, x + dx, 6.9, dz, 1.05, cream, red);
      // One Dominion column by each block.
      kit.m.cylinder(at(x1 - 0.9, 0, z), 0.55, 0.4, 4.4, 8, { ...cream, color: FOOT });
      lathe(kit, x1 - 0.9, 4.4, z, [[0.6, 0], [0.25, 0.3], [0.45, 0.7], [0.05, 1.2]], 8, [{ ...cream, color: GOLD }]);
      kit.solid(x0, z0, x1 - 1.6, z1 - 1.4, 0, 8, id);
    },
  },

  parliament: {
    size: [34, 34],
    draw(kit, { at: [x, z] }, { min: [x0, z0], max: [x1, z1] }) {
      kit.begin(x, z);
      const id = kit.occluderId(), cream: Style = { color: '#ecd6aa', surface: 'plaster', id, outline: true }, red: Style = { ...cream, color: FOOT }, r = 14.6;
      const ring = (radius: number, y: number, h: number, style: Style, sides = 48): void => lathe(kit, x, y, z, [[radius, 0], [radius, h]], sides, [style]);
      const spots = (n: number, radius: number, put: (px: number, pz: number, a: number) => void): void => { for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * Math.PI * 2; put(x + Math.sin(a) * radius, z + Math.cos(a) * radius, a); } };
      kit.m.slab(x0, z0, x1, z1, 0.02, { color: '#cf9a78', surface: 'paving' });
      // A red foot with little windows, then the open walk behind its ring of pillars, all the way round.
      ring(r + 0.3, 0, 1.6, { ...red, grounding: 0.4 } as Style);
      spots(36, r + 0.28, (px, pz, a) => kit.m.box(at(px, 0.5, pz), 0.7, 0.6, 0.1, { color: DEEP, id, rotY: a }));
      kit.m.cylinder(at(x, 1.6, z), r + 0.4, r + 0.4, 0.16, 48, { ...cream, color: COURSE });
      ring(r - 1.9, 1.7, 4.6, { ...cream, color: '#7a5d50' });
      spots(24, r - 1.86, (px, pz, a) => kit.m.box(at(px, 2, pz), 1.1, 2.9, 0.1, { color: SHADOW, id, rotY: a }));
      spots(60, r - 0.55, (px, pz) => lathe(kit, px, 1.7, pz, [[0.34, 0], [0.24, 0.2], [0.21, 4], [0.36, 4.3]], 6, [cream]));
      ring(r + 0.1, 6, 0.9, cream);
      kit.m.cylinder(at(x, 6.35, z), r + 0.55, r + 0.55, 0.16, 48, red);
      kit.m.cylinder(at(x, 6.9, z), r, r, 0.05, 48, { ...cream, top: { color: SAND, surface: 'paving' } });
      // The attic, set back, with the three chambers round the central hall.
      ring(r - 2.4, 6.9, 1.7, cream);
      spots(36, r - 2.38, (px, pz, a) => kit.m.box(at(px, 7.3, pz), 0.6, 0.8, 0.1, { color: DEEP, id, rotY: a }));
      kit.m.cylinder(at(x, 8.6, z), r - 2.1, r - 2.1, 0.25, 48, { ...red, top: { color: '#d9c094', surface: 'paving' } });
      for (const a of [0.3, 2.4, 4.5]) {
        const px = x + Math.sin(a) * 7.6, pz = z + Math.cos(a) * 7.6;
        lathe(kit, px, 8.85, pz, [[3.2, 0], [3.2, 0.7], [2.4, 1.1], [0.1, 1.3]], 16, [{ ...cream, color: '#d9c094' }]);
      }
      lathe(kit, x, 8.85, z, [[4.5, 0], [4.5, 1.1]], 20, [cream]);
      round(kit, x, 9.9, z, 4.3, { ...cream, color: '#d9c094' }, { sides: 20, tall: 0.55 });
      tricolour(kit, x, 12.2, z, 3.2, 2);
      // Porches where the members go in, out of the rain.
      for (const a of [0.55, 1.05, Math.PI * 0.75, 0] as const) {
        const px = x + Math.sin(a) * (r + 0.9), pz = z + Math.cos(a) * (r + 0.9);
        kit.m.box(at(px, 0, pz), 2.6, 2.7, 1.4, { ...red, rotY: a, top: { color: SAND } });
        kit.m.box(at(px + Math.sin(a) * 0.72, 0, pz + Math.cos(a) * 0.72), 1.4, 2, 0.1, { color: SHADOW, id, rotY: a });
      }
      kit.physics.addCylinder(at(x, 4.5, z), 4.5, r + 0.5, { occluderId: id });
      // A red sandstone fence round the corners of the plot, with lawns inside it.
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
        const cx = sx < 0 ? x0 : x1, cz = sz < 0 ? z0 : z1, pid = kit.newId(), fence: Style = { color: FOOT, surface: 'brick', id: pid, outline: true };
        for (const q of [[Math.min(cx, cx - sx * 7), Math.min(cz, cz - sz * 0.4), Math.max(cx, cx - sx * 7), Math.max(cz, cz - sz * 0.4)], [Math.min(cx, cx - sx * 0.4), Math.min(cz, cz - sz * 7), Math.max(cx, cx - sx * 0.4), Math.max(cz, cz - sz * 7)]] as Box[]) {
          kit.boxAt(...q, 0, 1, { ...fence, top: { color: SAND } });
          kit.solid(...q, 0, 1);
        }
        lathe(kit, cx - sx * 0.5, 1, cz - sz * 0.5, [[0.55, 0], [0.55, 0.5], [0.05, 1]], 8, [{ ...fence, color: SAND }]);
        kit.m.face((sx * sz > 0 ? [[0.5, 0.5], [0.5, 5.5], [5.5, 0.5]] : [[0.5, 0.5], [5.5, 0.5], [0.5, 5.5]]).map(([a, b]) => at(cx - sx * (a as number), 0.035, cz - sz * (b as number))), { color: LAWN, surface: 'earth' });
      }
    },
  },
};
