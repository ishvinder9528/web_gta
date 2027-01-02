import { afterEach, describe, expect, it } from 'vitest';
import { speak, tr, type Tongue } from '../src/core/Tongue';
import slang from '../src/data/delhi/slang.json';
import missions from '../src/data/delhi/missions.json';
import hindi from '../src/data/tongues/hindi.json';
import punjabi from '../src/data/tongues/punjabi.json';

const slots = (t: string): number => t.split('{}').length - 1;
afterEach(() => speak('en'));

describe('Languages', () => {
  it('have the same entries, each in its own letters, with every gap kept', () => {
    expect(Object.keys(punjabi)).toEqual(Object.keys(hindi));
    for (const [book, letters] of [[hindi, /[\u0900-\u097f]/], [punjabi, /[\u0a00-\u0a7f]/]] as const) for (const [en, says] of Object.entries(book)) {
      expect(slots(says), en).toBe(slots(en));
      if (/[a-z]{2}/.test(en.replace('of', ''))) expect(says, en).toMatch(letters);
    }
  });
  it('leave English alone, and anything they do not know', () => {
    expect(tr('Settings')).toBe('Settings');
    speak('hi');
    expect(tr('Settings')).toBe('सेटिंग');
    expect(tr('A word nobody has translated')).toBe('A word nobody has translated');
    speak('en');
    expect(tr('Settings')).toBe('Settings');
  });
  it('fill the gaps, and translate what goes into them', () => {
    speak('pa');
    expect(tr('Talk to Nimmo Chachi')).toBe('ਨਿੰਮੋ ਚਾਚੀ ਨਾਲ ਗੱਲ ਕਰੋ');
    expect(tr('E  Sit for langar')).toBe('E  ਲੰਗਰ ਵਿੱਚ ਬੈਠੋ');
    expect(tr('Way to India Gate: 1.2 km, about 2 min by car')).toBe('ਇੰਡੀਆ ਗੇਟ ਦਾ ਰਾਹ: 1.2 km, ਗੱਡੀ ਨਾਲ ਲਗਭਗ 2 ਮਿੰਟ');
  });
  it.each(['hi', 'pa'] as Tongue[])('cover every job in Delhi and every word said in it: %s', (to) => {
    speak(to);
    const missing: string[] = [], look = (o: unknown): void => {
      if (Array.isArray(o)) o.forEach(look);
      else if (typeof o === 'object' && o !== null) for (const [k, v] of Object.entries(o)) {
        if (typeof v === 'string' && ['text', 'name', 'about', 'label', 'late', 'lost'].includes(k) && /[a-z]/.test(v) && tr(v) === v) missing.push(v);
        else if (k !== 'hides') look(v);
      }
    };
    look(missions);
    expect(missing).toEqual([]);
  });
  it.each(['hi', 'pa'] as Tongue[])('put every shout in the street in its own letters: %s', (to) => {
    speak(to);
    const said = Object.values(slang).flat().filter((w): w is string => typeof w === 'string');
    expect(said.length).toBeGreaterThan(40);
    expect(said.filter((w) => tr(w) === w)).toEqual([]);
  });
});
