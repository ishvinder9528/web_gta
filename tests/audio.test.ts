import { describe, expect, it } from 'vitest';
import { ENGINES, Revs } from '../src/audio/Engine';
import { EARSHOT, heard, Mixer, SOUNDS } from '../src/audio/Mixer';
import { Places, praying, PRAYERS, type PlaceKind, type Source } from '../src/audio/Places';
import { arrange, pitch, STATIONS } from '../src/audio/Radio';
import { Soundscape, type Scene } from '../src/audio/Soundscape';
import { EventBus } from '../src/core/EventBus';
import { MISSIONS } from '../src/missions/MissionData';
import data from '../src/data/sounds.json';
import { CHANNELS, standardSettings } from '../src/save/Settings';
import { MODELS } from '../src/vehicles/VehicleData';
import type { Vehicle } from '../src/vehicles/Vehicle';
import { fakeSound } from './support/sound';

describe('Revs', () => {
  const drive = (gears: number, seconds: number) => {
    const revs = new Revs(gears), rpm: number[] = [], shifts: number[] = [];
    for (let t = 0, was = 0; t < seconds; t += 1 / 60) {
      revs.step(23 * (1 - Math.exp(-t / 3)), 23, 1, false, 1 / 60);
      rpm.push(revs.rpm);
      if (revs.gear !== was) shifts.push(revs.gear);
      was = revs.gear;
    }
    return { revs, rpm, shifts };
  };
  it('climb, drop at each change up, and end near the top in the last gear', () => {
    const { revs, rpm, shifts } = drive(4, 15);
    expect(shifts).toEqual([1, 2, 3]);
    expect(revs.rpm).toBeGreaterThan(0.85);
    expect(Math.max(...rpm)).toBeLessThanOrEqual(1.05);
    // The pitch never jumps, even through a change.
    expect(Math.max(...rpm.slice(1).map((v, i) => Math.abs(v - (rpm[i] as number))))).toBeLessThan(0.06);
  });
  it('hold one gear at a steady speed', () => {
    for (let speed = 1; speed < 23; speed += 0.5) {
      const revs = new Revs(5);
      for (let i = 0; i < 300; i++) revs.step(speed, 23, 0.5, false, 1 / 60);
      const { gear } = revs;
      for (let i = 0; i < 300; i++) revs.step(speed + Math.sin(i) * 0.15, 23, 0.5, false, 1 / 60);
      expect(Math.abs(revs.gear - gear), `at ${speed} m/s`).toBeLessThanOrEqual(1);
      let changes = 0, was = revs.gear;
      for (let i = 0; i < 300; i++) {
        revs.step(speed, 23, 0.5, false, 1 / 60);
        if (revs.gear !== was) changes++;
        was = revs.gear;
      }
      expect(changes, `at ${speed} m/s`).toBeLessThanOrEqual(1);
    }
  });
  it('follow the pedal alone with the wheels in the air', () => {
    const revs = new Revs(4);
    for (let i = 0; i < 90; i++) revs.step(0, 23, 1, true, 1 / 60);
    expect(revs.rpm).toBeCloseTo(1, 1);
  });
});

describe('Where sounds come from', () => {
  it('nearer is louder, right is right, and far off is silent', () => {
    const ear = { x: 0, z: 0 };
    expect(heard({ x: 5, z: 0 }, ear).gain).toBeGreaterThan(heard({ x: 20, z: 0 }, ear).gain);
    expect(heard({ x: 8, z: -8 }, ear).pan).toBeGreaterThan(0.2);
    expect(heard({ x: -8, z: 8 }, ear).pan).toBeLessThan(-0.2);
    expect(heard({ x: EARSHOT + 1, z: 0 }, ear).gain).toBe(0);
  });
});

describe('The lists of sounds', () => {
  it('put every sound on a channel and give every vehicle an engine', () => {
    for (const [name, s] of Object.entries(SOUNDS)) {
      expect(Object.keys(CHANNELS), name).toContain(s.channel);
      expect(s.layers.length, name).toBeGreaterThan(0);
      // A glide to zero is not allowed by the browser.
      for (const l of s.layers) expect(Math.min(l.from ?? 1, l.to ?? 1, ...(l.filter ? [l.filter[1], l.filter[2]] : [])), name).toBeGreaterThan(0);
    }
    expect(Object.keys(ENGINES).sort()).toEqual(MODELS.map((m) => m.id).sort());
    expect(Object.keys(data.samples).sort()).toEqual(Object.keys(CHANNELS).sort());
  });
  it('give a voice to everyone who speaks', () => {
    const speakers = new Set(JSON.stringify(MISSIONS).match(/"who":"(\w+)"/g)?.map((m) => m.slice(7, -1)));
    for (const who of speakers) expect(Object.keys(data.speech)).toContain(who);
  });
});

describe('Radio', () => {
  it('reads notes', () => {
    expect(pitch('A4')).toBeCloseTo(440, 6);
    expect(pitch('C4')).toBeCloseTo(261.63, 1);
    expect(pitch('F#4')).toBeCloseTo(pitch('Gb4'), 6);
    expect(() => pitch('H2')).toThrow();
  });
  it('has three stations, each a proper loop with something in every bar', () => {
    expect(STATIONS).toHaveLength(3);
    for (const s of STATIONS) {
      const { notes, seconds } = arrange(s), bar = 240 / s.bpm, bars = Math.round(seconds / bar);
      expect(seconds, s.name).toBeGreaterThan(40);
      for (let b = 0; b < bars; b++) expect(notes.some((n) => n.at >= b * bar - 1e-6 && n.at < (b + 1) * bar - 1e-6), `${s.name}, bar ${b + 1}`).toBe(true);
      for (const n of notes) {
        expect(n.at + n.length).toBeLessThanOrEqual(seconds + 1e-6);
        for (const hz of n.hz) expect(hz > 28 && hz < 2200, `${s.name} ${hz}`).toBe(true);
      }
      for (const [name, part] of Object.entries(s.parts)) for (const line of Object.values(part)) if (Array.isArray(line)) for (const text of line) {
        expect([1, 2, 4, 8, 12, 16], `${s.name}, ${name}: ${text}`).toContain(text.split(' ').length);
      }
    }
  });
  it('plays three songs that are not the same song', () => {
    const tunes = STATIONS.map((s) => arrange(s).notes.filter((n) => n.voice === 'lead').slice(0, 12).map((n) => Math.round(12 * Math.log2(n.hz[0] as number))).join());
    expect(new Set(tunes).size).toBe(3);
  });
});

describe('Places', () => {
  const ALL: PlaceKind[] = ['gurdwara', 'mandir', 'masjid', 'church', 'station', 'hawker', 'wedding', 'parade'];
  const listen = (sources: Source[], hour: number, seconds = 20) => {
    const fake = fakeSound(), places = new Places(new Mixer(fake.ctx)), before = fake.made();
    for (let t = 0; t < seconds; t += 0.1) { places.update(sources, hour, false); fake.pass(0.1); }
    return { fake, places, notes: fake.made() - before };
  };
  it.each(ALL)('%s is heard nearby, stays within bounds, and falls silent once it is far off', (kind) => {
    const hour = kind === 'masjid' ? 12.65 : 12, { fake, places, notes } = listen([{ kind, x: 5, z: 5 }], hour);
    expect(places.playing).toEqual([kind]);
    expect(notes).toBeGreaterThan(8);
    expect(fake.most()).toBeLessThan(70);
    expect(listen([{ kind, x: 500, z: 5 }], hour).notes).toBe(0);
    places.update([], hour, false);
    expect(places.playing).toEqual([]);
    fake.pass(10);
    expect(fake.sounding()).toBe(0);
  });
  it('has the call to prayer five times a day, and never in between', () => {
    expect(PRAYERS).toHaveLength(5);
    const hours = Array.from({ length: 240 }, (_, i) => praying(i / 10) ? 1 : 0), starts = hours.filter((on, i) => on && !hours[i - 1]).length;
    expect(starts).toBe(5);
    expect(listen([{ kind: 'masjid', x: 5, z: 5 }], 10).notes).toBe(0);
  });
  it('plays two places at most, and one of each kind', () => {
    expect(listen(ALL.flatMap((kind, i) => [{ kind, x: i, z: 2 }, { kind, x: 9, z: i }]), 12.65, 3).places.playing).toHaveLength(2);
    expect(listen([{ kind: 'mandir', x: 3, z: 2 }, { kind: 'mandir', x: 9, z: 3 }], 12, 3).places.playing).toEqual(['mandir']);
  });
});

describe('Soundscape', () => {
  const wheel = { grounded: true, slide: 0 };
  const vehicle = (id: number, x: number, more: object = {}): Vehicle => ({
    id, wrecked: false, forwardSpeed: 8, speed: 8, reversing: false, braking: false, spec: { id: 'saloon', wheels: {}, seat: null }, tuning: { topSpeed: 23 }, wheels: [wheel, wheel], current: { position: { x, y: 0, z: 0 } }, ...more,
  }) as unknown as Vehicle;
  const scene = (more: Partial<Scene> = {}): Scene => ({ dt: 1 / 60, here: { x: 0, y: 0, z: 0 }, driven: null, throttle: 0, handbrake: false, others: [], sirens: [], rain: 0, wind: 0.5, wet: 0, tool: null, sick: 0, ...more });
  const setUp = () => {
    const events = new EventBus(), fake = fakeSound(), sound = new Soundscape(events, () => fake.ctx);
    sound.apply(standardSettings());
    return { events, fake, sound };
  };

  it('makes nothing before the player has touched something', () => {
    const { events, fake, sound } = setUp();
    events.emit('vehicle:exploded', { id: 1, x: 0, y: 0, z: 0 });
    sound.update(scene());
    expect(fake.made()).toBe(0);
    sound.wake();
    expect(fake.made()).toBeGreaterThan(0);
  });
  it('keeps to a limit however much happens, and lets go afterwards', () => {
    const { events, fake, sound } = setUp();
    sound.wake();
    sound.update(scene());
    const before = fake.sounding();
    for (let i = 0; i < 400; i++) {
      fake.pass(0.01);
      events.emit('shot:landed', { x: 2, y: 0, z: 0, on: i % 2 ? 'wall' : 'vehicle', by: 'zoya' });
      events.emit('vehicle:impact', { id: i, x: 3, y: 0, z: 0, wayX: 1, wayZ: 0, force: 9 });
      events.emit('smoke:burst', { x: 1, y: 0, z: 1 });
    }
    expect(fake.most() - before).toBeLessThan(110);
    fake.pass(6);
    expect(fake.sounding()).toBe(before);
  });
  it('lets thunder arrive after the lightning', () => {
    const { events, fake, sound } = setUp();
    sound.wake();
    sound.update(scene());
    const before = fake.made();
    events.emit('sky:lightning', { delay: 1 });
    for (let i = 0; i < 50; i++) sound.update(scene());
    expect(fake.made()).toBe(before);
    for (let i = 0; i < 20; i++) sound.update(scene());
    expect(fake.made()).toBeGreaterThan(before);
  });
  it('plays the radio only at the wheel', () => {
    const { fake, sound } = setUp();
    sound.wake();
    for (let i = 0; i < 60; i++) { fake.pass(1 / 60); sound.update(scene()); }
    const quiet = fake.made();
    for (let i = 0; i < 120; i++) { fake.pass(1 / 60); sound.update(scene({ driven: vehicle(5, 0) })); }
    expect(fake.made()).toBeGreaterThan(quiet + 10);
    const loud = fake.made();
    for (let i = 0; i < 60; i++) { fake.pass(1 / 60); sound.update(scene()); }
    expect(fake.made()).toBe(loud);
  });
  it('copes with a street full of engines and sirens without making more of them', () => {
    const { fake, sound } = setUp();
    sound.wake();
    const before = fake.made(), crowd = Array.from({ length: 30 }, (_, i) => vehicle(100 + i, i));
    for (let i = 0; i < 100; i++) sound.update(scene({ others: crowd, sirens: crowd.slice(0, 8), here: { x: i / 3, y: 0, z: 0 } }));
    expect(fake.made()).toBe(before);
  });
});
