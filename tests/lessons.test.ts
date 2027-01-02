import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Input } from '../src/core/Input';
import { LESSONS } from '../src/missions/Lessons';
import { read, VERSION } from '../src/save/Save';
import { plainRatio } from '../src/render/PixelPipeline';
import { Playground } from './support/story';

describe('What the lessons say', () => {
  it('is short, and names only things that can be pressed', () => {
    const input = new Input();
    for (const l of LESSONS) {
      for (const { text } of l.say) expect(text.split(/\s+/).length, text).toBeLessThan(18);
      for (const device of ['keys', 'pad', 'touch'] as const) {
        input.device = device;
        const said = input.fill(l.text);
        expect(said).not.toMatch(/[{}]|undefined/);
      }
      expect(l.touch).not.toMatch(/[{}]/);
    }
    input.device = 'keys';
    expect(input.fill('{move} to walk, {enter} to ride')).toBe('W A S D to walk, E to ride');
    input.rebind('enter', { keys: ['KeyG'] });
    expect(input.fill('{enter}')).toBe('G');
  });
});

describe('Lessons', () => {
  const play = new Playground();
  beforeAll(() => play.build());
  afterEach(() => play.close());

  it('come one at a time, each until it has been done', () => {
    const bot = play.open([], [{ model: 'coupe', x: -120, z: 303, heading: -1.57 }]), { game, live } = bot, { lessons } = game, now = (): string | undefined => lessons.current?.id, car = live.vehicles[0];
    if (!car) throw new Error('No car');
    bot.wait(2);
    expect(now()).toBeUndefined();
    bot.put(-150, 306);
    lessons.begin();
    bot.wait(1);
    expect(now()).toBe('walk');
    expect(game.talk.current?.who).toBe('biju');
    // Standing about teaches nobody anything.
    bot.wait(3);
    expect(now()).toBe('walk');
    live.intent = { x: 1, z: 0, sprint: false, roll: false };
    bot.wait(10, () => lessons.taught.has('walk'));
    bot.wait(4);
    expect(now()).toBe('run');
    live.intent = { x: -1, z: 0, sprint: true, roll: false };
    bot.wait(8, () => lessons.taught.has('run'));
    live.intent = { x: 0, z: 0, sprint: false, roll: false };
    bot.wait(1);
    expect(now()).toBe('ride');
    bot.take(car);
    bot.wait(1);
    expect(now()).toBe('drive');
    bot.driveTo(-260, 303, { limit: 30, until: () => lessons.taught.has('drive') });
    bot.wait(1);
    expect(now()).toBe('map');
    game.setPin([0, 0]);
    bot.wait(1);
    expect(now()).toBe('work');
    bot.accept('oriel');
    bot.wait(0.2);
    expect([lessons.on, lessons.taught.size]).toEqual([false, LESSONS.length]);
  });

  it('skip what she plainly knows, stay skipped, and can be had again', () => {
    const bot = play.open([], [{ model: 'coupe', x: -120, z: 303, heading: -1.57 }]), { game, live } = bot, { lessons } = game, car = live.vehicles[0];
    if (!car) throw new Error('No car');
    bot.take(car);
    lessons.begin();
    bot.wait(4);
    expect(lessons.current?.id).toBe('drive');
    lessons.skip();
    expect([lessons.current, game.talk.current]).toEqual([null, null]);
    expect(game.snapshot().taught).toHaveLength(LESSONS.length);
    lessons.begin();
    expect(lessons.on).toBe(false);
    lessons.again();
    expect(lessons.on).toBe(true);
  });

  it('keep up with a quick learner, and let other people finish', () => {
    const bot = play.open([], [{ model: 'coupe', x: -120, z: 303, heading: -1.57 }]), { game, live } = bot, { lessons, talk } = game, car = live.vehicles[0];
    if (!car) throw new Error('No car');
    lessons.begin();
    bot.wait(1);
    expect(talk.current).toBe(LESSONS[0]?.say[0]);
    bot.take(car);
    bot.wait(1.5);
    expect(talk.current).toBe(LESSONS.find((l) => l.id === 'drive')?.say[0]);
    lessons.again();
    talk.hush();
    talk.say([{ who: 'dace', text: 'You there. Stop learning.' }]);
    bot.wait(1.5);
    expect(talk.current?.who).toBe('dace');
  });

  it('are spared to anyone whose game is older than they are', () => {
    const { taught, pin, ...rest } = play.open().game.snapshot();
    expect([taught, pin]).toEqual([[], null]);
    expect(read({ ...rest, version: 1 })).toMatchObject({ version: VERSION, pin: null, taught: LESSONS.map((l) => l.id) });
  });
});

describe('Playing with thumbs', () => {
  it('moves, steers and presses like the other controls', () => {
    const input = new Input();
    input.touch.stick = { x: 0.6, y: -0.3 };
    expect(input.move()).toEqual({ x: 0.6, y: -0.3 });
    expect(input.steer()).toBeCloseTo(0.6);
    input.touch.press('roll');
    expect([input.consume('roll'), input.consume('roll')]).toEqual([true, false]);
    input.touch.hold('accelerate', true);
    expect([input.held('accelerate'), input.value('accelerate')]).toEqual([true, 1]);
    input.aim({ x: 1, y: 0 });
    input.pollGamepad([]);
    expect(input.look).toEqual({ x: 1, y: 0 });
    input.releaseAll();
    expect([input.held('accelerate'), input.steer(), input.look]).toEqual([false, 0, null]);
  });
  it('gets a sharp picture without more work than a small one', () => {
    // Phones, a laptop, and a scaled desktop.
    expect([plainRatio(844, 3), plainRatio(667, 2), plainRatio(1440, 2), plainRatio(1920, 1), plainRatio(1536, 1.25)]).toEqual([1.5, 2, 1, 1, 1]);
    for (const [css, dpr] of [[844, 3], [932, 3], [915, 2.625], [667, 2]] as const) expect(css * plainRatio(css, dpr)).toBeLessThanOrEqual(1400);
  });
});
