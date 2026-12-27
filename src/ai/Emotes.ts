import { regionIndex, type RegionColors } from '../render/SpriteBatch';
import { SpriteAtlasData, type Frame } from '../render/SpriteRaster';

export type Emote = 'alarm' | 'angry' | 'talk' | 'phone' | 'phoneRing' | 'horn' | 'halt' | 'search';

/** Bubbles drawn a texel at a time: # ink, o paper, r red, b blue, y yellow. */
const DRAWINGS: Record<Emote, string[]> = {
  alarm: ['.ooooo.', 'oorrroo', 'oorrroo', 'oorrroo', 'ooorooo', 'ooooooo', 'ooorooo', '.ooooo.', '...o...'],
  angry: ['.ooooooo.', 'oroooooro', 'ooroooroo', 'ooooooooo', 'ooroooroo', 'oroooooro', '.ooooooo.', '....o....'],
  talk: ['.ooooooo.', 'ooooooooo', 'o##o##o##', 'o##o##o##', 'ooooooooo', '.ooooooo.', '..o......'],
  phone: ['.ooooooo.', 'oobbbbboo', 'oobooobbo', 'oobbbbboo', 'ooobbbooo', 'oobbbbboo', '.ooooooo.', '....o....'],
  phoneRing: ['.ooooooo.', 'obbbbbooo', 'ooooobboo', 'ooobbbboo', 'oobbboooo', 'oobbbbboo', '.ooooooo.', '....o....'],
  halt: ['..ooooo..', '.ooroooo.', '.orororoo', '.orrrrroo', '.oorrrooo', '..ooooo..', '....o....'],
  search: ['.ooooooo.', 'ooobbbooo', 'ooooobboo', 'oooobbooo', 'ooooooooo', 'oooobbooo', '.ooooooo.', '....o....'],
  horn: ['....yy..y', '..yyyy...', 'yyyyyy.yy', 'yyyyyy...', '..yyyy.yy', '....yy...', '.......y.'],
};
const INK: Record<string, string> = { '#': 'eyes', o: 'primary', r: 'accent', b: 'secondary', y: 'fruit' };
export const EMOTE_COLORS: RegionColors = { eyes: '#1c1628', primary: '#f6f0dc', accent: '#d8402f', secondary: '#2f6f9c', fruit: '#ffd05a' };

/** Small signs over people's heads, so what they are up to can be read at a glance. */
export function drawEmotes(): { atlas: SpriteAtlasData; frames: Record<Emote, Frame> } {
  const names = Object.keys(DRAWINGS) as Emote[], atlas = new SpriteAtlasData(names.length * 12, 12), frames = {} as Record<Emote, Frame>;
  names.forEach((name, i) => {
    const rows = DRAWINGS[name], width = Math.max(...rows.map((r) => r.length));
    frames[name] = { x: i * 12, y: 0, width, height: rows.length, anchorX: Math.floor(width / 2), anchorY: 0 };
    rows.forEach((row, y) => [...row].forEach((c, x) => {
      const region = INK[c];
      // Facing up and towards the light, so a bubble is never drawn dark.
      if (region) atlas.pixels.set([regionIndex(region), 110, 190, 255], ((rows.length - 1 - y) * atlas.width + i * 12 + x) * 4);
    }));
  });
  return { atlas, frames };
}
