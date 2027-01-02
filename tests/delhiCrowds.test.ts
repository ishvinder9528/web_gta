import './support/inDelhi';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Visitor } from '../src/ai/Visitors';
import { OUTFITS } from '../src/characters/PeopleArt';
import { CITY } from '../src/data/city';
import type { PhysicsWorld } from '../src/physics/PhysicsWorld';
import { MeshBuilder } from '../src/render/MeshBuilder';
import { Kit } from '../src/world/Kit';
import { Rng } from '../src/core/Rng';
import { drawLandmark } from '../src/world/town/Landmarks';
import { TOWN, type Town } from '../src/world/town/Town';
import { LiveTown } from './support/streets';
import { makeTown } from './support/town';

let physics: PhysicsWorld, town: Town;
beforeAll(async () => { ({ physics, town } = await makeTown()); });

function visit<T>(name: string, play: (live: LiveTown, crowd: () => Visitor[]) => T, out = 6): T {
  const s = town.streets!.sights.find((q) => q.name === name)!, live = new LiveTown(physics, town, { x: s.heart[0], y: 0.2, z: s.max[1] + out });
  live.life.traffic.share = 0;
  try {
    live.run(1);
    return play(live, () => live.life.visitors.at(name));
  } finally {
    for (const v of live.vehicles) physics.world.removeRigidBody(v.body);
    live.player.setActive(false);
  }
}

describe('the holy places', () => {
  it('each have a design of their own', () => {
    const holy = TOWN.landmarks.filter((l) => l.holy), shapes = new Map<string, string>();
    expect(new Set(holy.map((l) => l.kind)).size).toBe(holy.length);
    for (const l of holy) {
      // Drawn about the same spot, so that only the design can make a difference.
      const m = new MeshBuilder(), kit = new Kit({ addBox() {}, addCylinder() {}, addHull() {}, addBarrier() {} } as unknown as PhysicsWorld, new Rng(1), () => m);
      drawLandmark(kit, { ...l, at: [0, 0] }, 12);
      const g = m.build().getAttribute('position').array as Float32Array, tops = new Map<string, number>();
      // The outline of the roofs, metre by metre.
      for (let i = 0; i < g.length; i += 3) {
        const key = `${Math.round(g[i]! / 2)},${Math.round(g[i + 2]! / 2)}`;
        tops.set(key, Math.max(tops.get(key) ?? 0, g[i + 1]!));
      }
      const shape = [...tops].map(([k, y]) => `${k}:${Math.round(y)}`).sort().join(' '), twin = [...shapes].find(([, s]) => s === shape);
      expect(twin?.[0], l.name).toBeUndefined();
      shapes.set(l.name!, shape);
      expect(Math.max(...tops.values()), l.name).toBeGreaterThan(l.kind === 'rajGhat' ? 0.9 : 8);
      expect(g.length / 3, `${l.name} corners`).toBeLessThan(40000);
    }
  });
});

describe('the crowds', () => {
  it('are planned for every holy place and every famous sight', () => {
    const names = new Set(town.streets!.sights.map((s) => s.name));
    for (const l of TOWN.landmarks) if (l.holy || ['redFort', 'indiaGate', 'qutubMinar', 'humayun', 'puranaQila', 'lodhi', 'jantarMantar'].includes(l.kind)) expect(names.has(l.name!), l.name).toBe(true);
    for (const list of Object.values(CITY.look!.crowds.wear)) for (const w of list) expect(OUTFITS.some((o) => o.name === w), w).toBe(true);
  });

  it.each(['Gurdwara Sis Ganj Sahib', 'Gurdwara Bangla Sahib', 'Jama Masjid', 'Lotus Temple', 'Akshardham Temple', 'Birla Mandir', 'Uttara Swami Malai Mandir', "St James' Church", 'Raj Ghat', 'India Gate', 'Qutub Minar', "Humayun's Tomb"])('%s is busy, and everyone has solid ground under them', (name) => visit(name, (live, crowd) => {
    const s = town.streets!.sights.find((q) => q.name === name)!, doing = new Set<string>();
    expect(crowd().length).toBeGreaterThan(s.people * 0.6);
    let walked = 0;
    live.run(20, () => {
      for (const v of crowd()) {
        doing.add(v.doing);
        walked += Math.hypot(v.x - v.px, v.z - v.pz);
        expect(live.life.visitors.footingsOf(name).some((f) => f.cellAt(v.x, v.z) !== null) || v.doing === 'walk', `${v.doing} at ${v.x.toFixed(1)}, ${v.z.toFixed(1)}`).toBe(true);
      }
      return false;
    });
    expect(walked).toBeGreaterThan(40);
    for (const d of s.holy ? ['walk', 'talk', 'pray'] : ['walk', 'talk', 'photo']) expect([...doing], name).toContain(d);
    // Nobody is inside a wall, apart from a shoulder brushing a gatepost on the way past.
    const stuck = crowd().filter((v) => v.doing !== 'walk' && physics.capsuleBlocked({ x: v.x, y: v.y + 0.4, z: v.z }, 0.12, 1.1));
    expect(stuck.length, stuck.map((v) => `${v.x.toFixed(1)},${v.y.toFixed(1)},${v.z.toFixed(1)}`).join(' ')).toBe(0);
  }), 30000);

  it('make way for Zoya', () => visit('Gurdwara Bangla Sahib', (live, crowd) => {
    const v = crowd().find((q) => q.y < 0.1 && q.doing !== 'walk')!;
    live.player.teleport({ x: v.x + 0.2, y: 0.1, z: v.z });
    live.run(1.5);
    expect(Math.hypot(v.x - live.here.x, v.z - live.here.z)).toBeGreaterThan(0.6);
  }));

  it('run from a shot, and go home when she is far away', () => visit('India Gate', (live, crowd) => {
    const before = crowd().length, v = crowd()[0]!;
    live.events.emit('shot:fired', { x: v.x + 1, y: 1, z: v.z, by: 'zoya', kind: 'bullet' });
    expect(crowd().filter((q) => q.doing === 'run').length).toBeGreaterThan(before * 0.3);
    live.player.teleport({ x: live.here.x, y: 0.2, z: live.here.z + 200 });
    live.run(0.5);
    expect(crowd()).toHaveLength(0);
  }));

  it('join the people of the street when she comes at them with something in her hand', () => visit('India Gate', (live, crowd) => {
    const v = crowd().find((q) => q.y < 0.1 && q.doing !== 'walk')!, { arsenal } = live.life.combat;
    live.life.people.share = 0;
    live.player.teleport({ x: v.x + 1.5, y: 0.1, z: v.z });
    live.run(0.2);
    expect(crowd()).toContain(v);
    arsenal.add('wrench', 1);
    arsenal.current = 'wrench';
    const before = live.life.people.active;
    live.run(0.3);
    expect(crowd()).not.toContain(v);
    expect(live.life.people.active).toBeGreaterThan(before);
  }));

  it('cost next to nothing', () => visit('Akshardham Temple', (live, crowd) => {
    const { visitors } = live.life, around = { here: live.here, onFoot: true, menacing: false, crowd: 1, rain: 0, vehicles: [] }, from = performance.now();
    expect(crowd().length).toBeGreaterThan(30);
    for (let i = 0; i < 600; i++) visitors.step(1 / 60, around);
    expect((performance.now() - from) / 600).toBeLessThan(0.6);
  }));
});
