import { clamp, damp, type Vec3 } from '../core/math';
import { MARK_COLORS, type MarkColors } from '../missions/MarkColors';
import type { Mark } from '../missions/Stage';
import type { Police } from '../police/Police';
import type { Tracker } from '../missions/Lanterns';
import type { Pair } from '../world/Kit';
import { DETAIL, drawHero, drawMark, drawPolice, drawRoute, drawSearches, spanOf } from './MapArt';

const FULL = { width: 264, height: 168 }, SMALL = { width: 132, height: 84 };
/** Page pixels for each metre, on foot and at full speed. */
const CLOSE = 1.9, WIDE = 1;
const MARGIN = 13;
/** The view looks north-west, so the map is turned to match: up on the map is up on the screen. */
const TURN = Math.PI / 4;
const REACH = 190;

/** Page pixels from the middle of the map to a place some metres away. */
export const onMini = (dx: number, dz: number, scale: number): { x: number; y: number } =>
  ({ x: (dx - dz) * Math.SQRT1_2 * scale, y: (dx + dz) * Math.SQRT1_2 * scale });

/** Keeps a mark inside the frame, on the line to where it really is. */
export function hold(at: { x: number; y: number }, halfWidth: number, halfHeight: number): { x: number; y: number; held: boolean } {
  const k = Math.min(1, halfWidth / Math.max(1e-6, Math.abs(at.x)), halfHeight / Math.max(1e-6, Math.abs(at.y)));
  return { x: at.x * k, y: at.y * k, held: k < 1 };
}

export interface MapState {
  here: Vec3;
  heading: number;
  speed: number;
  marks: readonly Mark[];
  police: Police;
  /** The way to the place that matters most, by road. */
  route: readonly Pair[];
  /** The street she is in, if any. */
  street: string;
  lanterns: Tracker;
}

/** The small map in the corner: roads, marks, and what the police can see. */
export class MiniMap {
  readonly root = document.createElement('div');
  colors: MarkColors = MARK_COLORS;
  safe = false;
  /** Half the size, for phones, and drawn for it so that the marks stay clear. */
  small = false;
  private readonly canvas = document.createElement('canvas');
  private readonly street = document.createElement('p');
  private readonly c: CanvasRenderingContext2D | null;
  private scale = CLOSE;
  private skipped = 0;

  constructor(private readonly town: HTMLCanvasElement) {
    this.root.className = 'minimap';
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', 'Map of the streets nearby');
    this.root.append(this.canvas, this.street);
    this.c = this.canvas.getContext('2d', { alpha: false });
  }

  update({ here, heading, speed, marks, police, route, street, lanterns }: MapState, dt: number): void {
    const { c, canvas } = this, ratio = Math.min(2, devicePixelRatio || 1), { width, height } = this.small ? SMALL : FULL, size = this.small ? 0.75 : 1;
    this.scale = damp(this.scale, (CLOSE + (WIDE - CLOSE) * clamp(speed / 20, 0, 1)) * size, 1.6, dt);
    // Every other frame is plenty for a picture this small.
    this.skipped += dt;
    if (!c || (this.skipped < 1 / 40 && canvas.width === width * ratio)) return;
    this.skipped = 0;
    if (this.street.textContent !== street) this.street.textContent = street;
    if (canvas.width !== width * ratio) {
      canvas.width = width * ratio;
      canvas.height = height * ratio;
    }
    const { scale } = this, span = spanOf();
    c.setTransform(ratio, 0, 0, ratio, (width / 2) * ratio, (height / 2) * ratio);
    c.fillStyle = '#14505b';
    c.fillRect(-width / 2, -height / 2, width, height);
    c.save();
    c.scale(scale, scale);
    c.rotate(TURN);
    c.translate(-here.x, -here.z);
    // Only the part of the picture that can show, as a large source costs more to turn.
    const r = Math.hypot(width, height) / 2 / scale + 2, x0 = Math.max(span.x, here.x - r), z0 = Math.max(span.z, here.z - r), w = Math.min(span.x + span.width, here.x + r) - x0, d = Math.min(span.z + span.depth, here.z + r) - z0;
    if (w > 0 && d > 0) c.drawImage(this.town, (x0 - span.x) * DETAIL, (z0 - span.z) * DETAIL, w * DETAIL, d * DETAIL, x0, z0, w, d);
    drawSearches(c, lanterns.searches, scale);
    drawRoute(c, here, route, scale, this.colors[marks.some((m) => m.kind === 'pin') ? 'pin' : 'goal']);
    drawPolice(c, police, scale, this.safe, (x, z) => Math.hypot(x - here.x, z - here.z) < REACH);
    c.restore();

    const half = { x: width / 2 - MARGIN * size, y: height / 2 - MARGIN * size };
    // The one that matters goes on last, over the others.
    for (const m of [...marks].sort((a, b) => Number(a.main) - Number(b.main))) {
      const at = onMini(m.x - here.x, m.z - here.z, scale), { x, y, held } = hold(at, half.x, half.y);
      if (held && !m.main) continue;
      drawMark(c, m.kind, x, y, (m.main ? 7.5 : 5.5) * size, this.colors[m.kind]);
    }
    // Heading 0 is +z, which is down and to the left here.
    drawHero(c, 0, 0, 9 * size, Math.PI - heading + TURN);
    this.north(c, half, size);
  }

  private north(c: CanvasRenderingContext2D, half: { x: number; y: number }, size: number): void {
    const { x, y } = hold(onMini(0, -1e4, 1), half.x + 2, half.y + 2);
    c.font = `700 ${Math.round(13 * size)}px ui-monospace, Menlo, Consolas, monospace`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineWidth = 4;
    c.strokeStyle = '#0b2c34';
    c.strokeText('N', x, y);
    c.fillStyle = '#e9efe2';
    c.fillText('N', x, y);
  }
}
