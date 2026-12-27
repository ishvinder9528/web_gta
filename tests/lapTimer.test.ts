import { describe, expect, it } from 'vitest';
import { lapText } from '../src/ui/Hud';
import { LapTimer } from '../src/world/LapTimer';
import { TrackPath } from '../src/world/TrackPath';

const track = new TrackPath({ width: 10, color: '#000000', points: [[0, 50], [50, 0], [0, -50], [-50, 0]] });
const follow = (timer: LapTimer, from: number, to: number, seconds: number): void => {
  const steps = Math.round(seconds * 60);
  for (let i = 0; i <= steps; i++) {
    const s = from + ((to - from) * i) / steps, p = track.along(((s % track.length) + track.length) % track.length);
    timer.update(p.x, p.z, 1 / 60);
  }
};

describe('LapTimer', () => {
  it('starts at the line and times whole laps', () => {
    const laps: number[] = [];
    const timer = new LapTimer(track, (s) => laps.push(s));
    follow(timer, -20, track.length + 20, 20);
    expect(laps).toHaveLength(1);
    expect(laps[0]).toBeCloseTo((20 * track.length) / (track.length + 40), 0);
    expect(timer.best).toBe(laps[0]);
  });
  it('ignores rocking over the line, and voids shortcuts', () => {
    const laps: number[] = [];
    const timer = new LapTimer(track, (s) => laps.push(s));
    follow(timer, -10, 10, 2);
    follow(timer, 10, -10, 2);
    follow(timer, -10, 40, 2);
    expect(laps).toHaveLength(0);
    timer.update(0, 0, 1 / 60);
    expect(timer.running).toBe(false);
  });
  it('formats times', () => {
    expect(lapText(null)).toBe('-:--.-');
    expect(lapText(75.26)).toBe('1:15.2');
  });
});
