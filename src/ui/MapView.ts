import type { Input } from '../core/Input';
import { clamp } from '../core/math';
import { label, tr } from '../core/Tongue';
import { MARK_COLORS, type MarkColors } from '../missions/MarkColors';
import type { MarkKind } from '../missions/Stage';
import type { Streets } from '../world/Area';
import type { Pair } from '../world/Kit';
import { landmarkArea } from '../world/town/Landmarks';
import { TOWN } from '../world/town/Town';
import { CITY } from '../data/city';
import { drawHero, drawLantern, drawMark, drawPolice, drawRoute, drawSearches, EDGE, HOLY, INK, paintTown, spanOf } from './MapArt';
import type { MapState } from './MiniMap';

const KINDS: Partial<Record<MarkKind, string>> = {
  story: 'Someone with work', goal: 'Where to go now', item: 'Something to collect', pin: 'Your mark', shop: 'Shop', house: 'Safe house', race: 'Race or rival', fare: 'Fare', metro: 'Metro', food: 'Lunch kitchen', cinema: 'Cinema',
};
const FONT = 'ui-monospace, Menlo, Consolas, monospace';
/** Page pixels for each metre, at the closest. */
const CLOSEST = 7;
/** Page pixels a finger or a mouse may wander and still have meant one place. */
const STILL = 7;
/** A press this close to a mark means the mark, in page pixels. */
const SNAP = 17;
/** Metres a second through town, lights and cows included. */
const USUAL_SPEED = 11;
/** Page pixels a second for the cursor, and zoom steps a second. */
const CURSOR_SPEED = 520, ZOOM_SPEED = 1.6;

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
const over = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Finds room for a name beside its mark: right, left, below, above. Null when every side is taken. */
export function fitLabel(x: number, y: number, w: number, h: number, gap: number, taken: readonly Box[], page: Box): Box | null {
  const tries: Box[] = [{ x: x + gap, y: y - h / 2, w, h }, { x: x - gap - w, y: y - h / 2, w, h }, { x: x - w / 2, y: y + gap, w, h }, { x: x - w / 2, y: y - gap - h, w, h }];
  return tries.find((b) => b.x >= page.x && b.y >= page.y && b.x + w <= page.x + page.w && b.y + h <= page.y + page.h && !taken.some((t) => over(t, b))) ?? null;
}

/** What part of the town a sheet shows: the place in its middle, and page pixels for each metre. */
export class Frame {
  x = 0;
  z = 0;
  scale = 1;
  width = 1;
  height = 1;

  /** The scale at which the whole town fits. */
  get least(): number {
    const { width, depth } = spanOf();
    return Math.min(this.width / width, this.height / depth);
  }

  /** Changes the size of the sheet, and starts from the whole town. */
  reset(width: number, height: number): void {
    Object.assign(this, { width, height });
    this.scale = this.least;
    this.settle();
  }

  /** Changes the size of the sheet, and looks at the same place from as near as before. */
  resize(width: number, height: number): void {
    Object.assign(this, { width, height });
    this.zoom(1);
  }

  at(x: number, z: number): Pair {
    return [this.width / 2 + (x - this.x) * this.scale, this.height / 2 + (z - this.z) * this.scale];
  }

  under(px: number, py: number): Pair {
    return [this.x + (px - this.width / 2) / this.scale, this.z + (py - this.height / 2) / this.scale];
  }

  /** Zooms while the place under a point stays under it. */
  zoom(by: number, px = this.width / 2, py = this.height / 2): void {
    const [x, z] = this.under(px, py);
    this.scale = clamp(this.scale * by, this.least, Math.max(this.least, CLOSEST));
    this.x = x - (px - this.width / 2) / this.scale;
    this.z = z - (py - this.height / 2) / this.scale;
    this.settle();
  }

  drag(dx: number, dy: number): void {
    this.x -= dx / this.scale;
    this.z -= dy / this.scale;
    this.settle();
  }

  /** Moves just far enough for a place to be well inside the sheet. */
  follow(x: number, z: number): void {
    const [px, py] = this.at(x, z), mx = this.width * 0.15, my = this.height * 0.15;
    this.x += (px - clamp(px, mx, this.width - mx)) / this.scale;
    this.z += (py - clamp(py, my, this.height - my)) / this.scale;
    this.settle();
  }

  /** Never further than the edge of the town, which sits in the middle where it is smaller than the sheet. */
  private settle(): void {
    const { x, z, width, depth } = spanOf(), halfW = this.width / 2 / this.scale, halfH = this.height / 2 / this.scale;
    this.x = halfW * 2 >= width ? x + width / 2 : clamp(this.x, x + halfW, x + width - halfW);
    this.z = halfH * 2 >= depth ? z + depth / 2 : clamp(this.z, z + halfH, z + depth - halfH);
  }
}

/** The whole town on one sheet, north up. It can be zoomed, moved about, and marked with a place to go. */
export class MapView {
  colors: MarkColors = MARK_COLORS;
  safe = false;
  textScale = 1;
  open = false;
  /** Hears where she wants to go, or null when she takes the mark away. */
  onPin: (at: Pair | null) => void = () => undefined;
  readonly frame = new Frame();
  private readonly root = document.createElement('div');
  private readonly canvas = document.createElement('canvas');
  private readonly legend = document.createElement('ul');
  private readonly help = document.createElement('p');
  private readonly tally = document.createElement('p');
  private readonly clear: HTMLButtonElement;
  private state: MapState | null = null;
  /** For keys and gamepads: a place on the sheet, once it has been moved. */
  private cursor: Pair | null = null;
  private usual = '';
  private readonly fingers = new Map<number, Pair>();
  private strayed = 0;
  private stale = false;
  /** Pressed shut. */
  private done = false;

  constructor(parent: HTMLElement, private readonly streets: Streets) {
    this.root.className = 'map';
    this.root.hidden = true;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', `Map of ${CITY.name}`);
    const title = document.createElement('h2'), foot = document.createElement('footer'), buttons = document.createElement('div');
    label(title, CITY.name);
    this.tally.className = 'tally';
    const button = (text: string, name: string, act: () => void): HTMLButtonElement => {
      const b = document.createElement('button');
      b.type = 'button';
      label(b, text);
      b.setAttribute('aria-label', name);
      // Kept out of reach of the keyboard, which has its own keys here: Space would press it as well as mark a place.
      b.tabIndex = -1;
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', act);
      buttons.append(b);
      return b;
    };
    buttons.className = 'buttons';
    this.clear = button('Clear mark', 'Clear your mark', () => this.pin(null));
    button('−', 'Zoom out', () => this.zoom(1 / 1.6));
    button('+', 'Zoom in', () => this.zoom(1.6));
    button('Close', 'Close the map', () => { this.done = true; });
    foot.append(title, this.legend, this.tally, this.help);
    this.root.append(this.canvas, buttons, foot);
    this.listen();
    parent.append(this.root);
    addEventListener('resize', () => { if (this.open) this.measure(); });
    // The words below take more or less room as the mark comes and goes.
    new ResizeObserver(() => {
      const { width, height } = this.canvas.getBoundingClientRect();
      if (!this.open || height < 1 || (width === this.frame.width && height === this.frame.height)) return;
      this.frame.resize(width, height);
      this.draw();
    }).observe(this.canvas);
  }

  show(state: MapState, help: string): void {
    this.open = true;
    this.done = false;
    this.cursor = null;
    this.fingers.clear();
    this.root.hidden = false;
    this.usual = help;
    this.refresh(state);
    this.measure();
  }

  /** The same sheet with something changed on it. */
  refresh(state: MapState): void {
    this.state = state;
    this.clear.hidden = !state.marks.some((m) => m.kind === 'pin');
    this.list(state);
    this.tell(state);
    this.stale = true;
  }

  /** Where the mark is, how far that is by road, and how long it takes. Otherwise, how the map works. */
  private tell({ marks, route, here }: MapState): void {
    const pin = marks.find((m) => m.kind === 'pin');
    this.help.classList.toggle('way', pin !== undefined);
    if (!pin) {
      this.help.textContent = tr(this.usual);
      return;
    }
    let long = 0, [x, z] = [here.x, here.z];
    for (const [nx, nz] of route.length > 0 ? route : [[pin.x, pin.z] as const]) {
      long += Math.hypot(nx - x, nz - z);
      [x, z] = [nx, nz];
    }
    const sight = TOWN.landmarks.find((l) => l.name && Math.hypot(l.at[0] - pin.x, l.at[1] - pin.z) < 1)?.name, other = marks.find((m) => m !== pin && m.name && Math.hypot(m.x - pin.x, m.z - pin.z) < 1)?.name;
    const far = long < 950 ? `${Math.round(long / 10) * 10} m` : `${(long / 1000).toFixed(1)} km`;
    this.help.textContent = tr(`Way to ${sight ?? other ?? 'your mark'}: ${far}, about ${Math.max(1, Math.round(long / USUAL_SPEED / 60))} min by car`);
  }

  /** True once, when it was closed from the page. */
  get dismissed(): boolean {
    return this.done;
  }

  hide(): void {
    this.open = false;
    this.root.hidden = true;
  }

  /** One frame of keys or gamepad: moves the cursor, zooms, and marks a place. */
  step(input: Input, dt: number): void {
    const { x, y } = input.move(), { frame, state } = this, zoom = input.value('zoomIn') - input.value('zoomOut');
    if (state && (x !== 0 || y !== 0)) {
      const [cx, cz] = this.cursor ?? [state.here.x, state.here.z], far = (CURSOR_SPEED * dt) / frame.scale, span = spanOf();
      this.cursor = [clamp(cx + x * far, span.x, span.x + span.width), clamp(cz - y * far, span.z, span.z + span.depth)];
      frame.follow(...this.cursor);
      this.stale = true;
    }
    if (zoom !== 0) this.zoom(Math.exp(zoom * ZOOM_SPEED * dt), this.cursor);
    if (input.consume('confirm') && state) {
      if (this.cursor) this.press(...frame.at(...this.cursor));
      else {
        this.cursor = [state.here.x, state.here.z];
        this.stale = true;
      }
    }
    if (this.stale) this.draw();
  }

  private zoom(by: number, about: Pair | null = null): void {
    this.frame.zoom(by, ...(about ? this.frame.at(...about) : [undefined, undefined]) as [number?, number?]);
    this.stale = true;
  }

  private pin(at: Pair | null): void {
    this.onPin(at);
    this.stale = true;
  }

  /** A press on her own mark takes it away. One on another mark means exactly that place. */
  private press(px: number, py: number): void {
    const near = (this.state?.marks ?? []).map((m) => {
      const [x, y] = this.frame.at(m.x, m.z);
      return { m, d: Math.hypot(x - px, y - py) };
    }).filter(({ d }) => d < SNAP).sort((a, b) => a.d - b.d)[0]?.m;
    const span = spanOf(), [x, z] = this.frame.under(px, py);
    // Her own mark on a sight is taken away by another press, like any other.
    const sight = TOWN.landmarks.find((l) => {
      if (!l.name) return false;
      const { min, max } = landmarkArea(l);
      return x > min[0] && x < max[0] && z > min[1] && z < max[1];
    });
    if (near?.kind === 'pin') this.pin(null);
    else if (near) this.pin([near.x, near.z]);
    else if (sight) this.pin(sight.at);
    else if (x >= span.x && z >= span.z && x <= span.x + span.width && z <= span.z + span.depth) this.pin([x, z]);
  }

  /** One finger or the mouse moves the sheet, two zoom it, and a press that stays put marks a place. */
  private listen(): void {
    const { canvas, fingers, frame } = this, spot = (e: PointerEvent | WheelEvent): Pair => {
      const box = canvas.getBoundingClientRect();
      return [e.clientX - box.left, e.clientY - box.top];
    };
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
      if (fingers.size === 0) this.strayed = 0;
      fingers.set(e.pointerId, spot(e));
      this.cursor = null;
      // Two fingers are never a press.
      if (fingers.size > 1) this.strayed = Infinity;
      this.stale = true;
    });
    canvas.addEventListener('pointermove', (e) => {
      const was = fingers.get(e.pointerId), now = spot(e);
      if (!was) return;
      const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1];
      this.strayed += Math.hypot(now[0] - was[0], now[1] - was[1]);
      if (other) {
        const before = Math.hypot(was[0] - other[0], was[1] - other[1]), after = Math.hypot(now[0] - other[0], now[1] - other[1]);
        frame.drag((now[0] - was[0]) / 2, (now[1] - was[1]) / 2);
        frame.zoom(after / Math.max(1, before), (now[0] + other[0]) / 2, (now[1] + other[1]) / 2);
      } else if (this.strayed > STILL) frame.drag(now[0] - was[0], now[1] - was[1]);
      fingers.set(e.pointerId, now);
      this.stale = true;
    });
    canvas.addEventListener('pointerup', (e) => {
      if (fingers.delete(e.pointerId) && fingers.size === 0 && this.strayed <= STILL) this.press(...spot(e));
    });
    canvas.addEventListener('pointercancel', (e) => {
      fingers.delete(e.pointerId);
      this.strayed = Infinity;
    });
    this.root.addEventListener('wheel', (e) => {
      e.preventDefault();
      frame.zoom(Math.exp(-clamp(e.deltaY, -120, 120) * 0.0032), ...spot(e));
      this.stale = true;
    }, { passive: false });
  }

  private measure(): void {
    const box = this.canvas.getBoundingClientRect();
    this.frame.reset(Math.max(1, box.width), Math.max(1, box.height));
    // On a small page the whole town is too small to read, so it opens around her.
    if (this.state && this.frame.least < 0.55) {
      const { here } = this.state, [px, py] = this.frame.at(here.x, here.z);
      this.frame.zoom(1.1 / this.frame.least, px, py);
      this.frame.follow(here.x, here.z);
    }
    this.draw();
  }

  private list({ marks, lanterns }: MapState): void {
    const shown = new Set(marks.map((m) => m.kind)), size = 22, ratio = Math.min(2, devicePixelRatio || 1);
    const row = (name: string, draw: (c: CanvasRenderingContext2D) => void): HTMLLIElement => {
      const li = document.createElement('li'), icon = document.createElement('canvas'), c = icon.getContext('2d');
      icon.width = icon.height = size * ratio;
      icon.style.width = icon.style.height = `${size}px`;
      if (c) {
        c.setTransform(ratio, 0, 0, ratio, (size / 2) * ratio, (size / 2) * ratio);
        draw(c);
      }
      li.append(icon, tr(name));
      return li;
    };
    this.legend.replaceChildren(
      row('You', (c) => drawHero(c, 0, 0, 8, 0)),
      ...(Object.keys(KINDS) as MarkKind[]).filter((k) => shown.has(k)).map((k) => row(KINDS[k] as string, (c) => drawMark(c, k, 0, 0, 7, this.colors[k]))),
      row('Police, and what they can see', (c) => {
        c.fillStyle = 'rgb(255 255 255 / 35%)';
        c.beginPath();
        c.moveTo(-6, 0);
        c.arc(-6, 0, 16, -0.8, 0.8);
        c.fill();
        c.beginPath();
        c.arc(-6, 0, 4, 0, Math.PI * 2);
        c.fillStyle = '#1f4fd0';
        c.strokeStyle = '#ffffff';
        c.lineWidth = 2;
        c.fill();
        c.stroke();
      }),
      ...(lanterns.lit.length > 0 ? [row('Lantern you found', (c) => drawLantern(c, 0, 1, 7))] : []),
      ...(TOWN.landmarks.some((l) => l.holy) ? [row('Holy place: no fighting, no police', (c) => { c.fillStyle = HOLY; c.fillRect(-7, -7, 14, 14); })] : []),
      ...(lanterns.searches.length > 0 ? [row('A lantern is in here', (c) => drawSearches(c, [{ x: 0, z: 0, r: 8 }], 1.6))] : []),
    );
    const { tally } = lanterns, sum = (key: 'found' | 'all'): number => tally.reduce((n, t) => n + t[key], 0);
    this.tally.textContent = `Lanterns ${sum('found')} of ${sum('all')}:  ${tally.filter((t) => t.all > 0).map((t) => `${t.name} ${t.found}/${t.all}`).join(',  ')}`;
  }

  private draw(): void {
    const { canvas, frame, state } = this;
    this.stale = false;
    if (!state) return;
    const { here, heading, marks, police, route, lanterns } = state, { width, height, scale } = frame, ratio = Math.min(2, devicePixelRatio || 1), span = spanOf();
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    const c = canvas.getContext('2d');
    if (!c) return;
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.clearRect(0, 0, width, height);
    const [left, top] = frame.at(span.x, span.z);
    c.save();
    c.beginPath();
    c.rect(left, top, span.width * scale, span.depth * scale);
    c.clip();
    c.translate(left - span.x * scale, top - span.z * scale);
    c.scale(scale, scale);
    paintTown(c, this.streets);
    drawSearches(c, lanterns.searches, scale);
    drawRoute(c, here, route, scale, this.colors[marks.some((m) => m.kind === 'pin') ? 'pin' : 'goal']);
    drawPolice(c, police, scale, this.safe, () => true);
    c.restore();

    const x0 = Math.max(0, left), y0 = Math.max(0, top), page: Box = { x: x0, y: y0, w: Math.min(width, left + span.width * scale) - x0, h: Math.min(height, top + span.depth * scale) - y0 }, taken: Box[] = [];
    const spots = marks.map((m) => ({ m, p: frame.at(m.x, m.z) })).filter(({ p: [x, y] }) => x > -20 && y > -20 && x < width + 20 && y < height + 20), [hx, hy] = frame.at(here.x, here.z);
    taken.push({ x: hx - 12, y: hy - 12, w: 24, h: 24 }, ...spots.map(({ p: [x, y] }) => ({ x: x - 9, y: y - 9, w: 18, h: 18 })));
    for (const [x, z] of lanterns.lit) {
      const [px, py] = frame.at(x, z);
      drawLantern(c, px, py, 6);
      taken.push({ x: px - 7, y: py - 8, w: 14, h: 16 });
    }
    for (const { m, p: [x, y] } of [...spots].sort((a, b) => Number(a.m.main) - Number(b.m.main))) drawMark(c, m.kind, x, y, m.main ? 10 : 7, this.colors[m.kind]);
    drawHero(c, hx, hy, 13, Math.PI - heading);

    // Names go where there is room, the most useful first.
    const names = 13 * this.textScale;
    c.font = `700 ${names}px ${FONT}`;
    for (const { m, p: [x, y] } of [...spots].sort((a, b) => Number(b.m.main) - Number(a.m.main))) {
      if (!m.name || m.kind === 'item') continue;
      const name = tr(m.name), fit = fitLabel(x, y, c.measureText(name).width, names + 4, m.main ? 15 : 12, taken, page);
      if (!fit) continue;
      taken.push(fit);
      write(c, name, fit.x, fit.y + fit.h / 2, names, INK);
    }
    // Sights stand out without a mark, so their names are enough.
    const small = 11 * this.textScale;
    c.font = `700 ${small}px ${FONT}`;
    for (const l of TOWN.landmarks) {
      if (!l.name || scale < 0.75 || TOWN.districts.some((d) => d.name === l.name)) continue;
      const [x, y] = frame.at(...l.at), name = tr(l.name), w = c.measureText(name).width, box: Box = { x: x - w / 2, y: y - small / 2, w, h: small };
      if (box.x < page.x || box.x + w > page.x + page.w || taken.some((t) => over(t, box))) continue;
      taken.push(box);
      write(c, name, box.x, y, small, '#bfeee0', 4);
    }
    // Districts are written large and faint across whatever room is left near their middle.
    const large = Math.max(16, Math.min(26, width / 60)) * this.textScale;
    if (scale < 2.2) for (const d of TOWN.districts) {
      const area = d.areas[0];
      if (!area) continue;
      c.font = `700 ${large}px ${FONT}`;
      const w = c.measureText(tr(d.name)).width, [mx, my] = frame.at((Math.max(area.min[0], span.x) + Math.min(area.max[0], span.x + span.width)) / 2, (Math.max(area.min[1], span.z) + Math.min(area.max[1], span.z + span.depth)) / 2);
      const spot = [0, -40, 40, -80, 80, -120, 120].map((dy): Box => ({ x: mx - w / 2, y: my + dy - large / 2, w, h: large })).find((b) => !taken.some((t) => over(t, b)));
      if (!spot) continue;
      taken.push(spot);
      write(c, tr(d.name), spot.x, spot.y + large / 2, large, '#ffd98a');
    }
    this.streetNames(c, page, taken);
    if (this.cursor) this.cross(c, ...frame.at(...this.cursor));
    write(c, 'N', page.x + 16, page.y + 34, 18, INK);
    c.beginPath();
    c.moveTo(page.x + 21, page.y + 8);
    c.lineTo(page.x + 28, page.y + 22);
    c.lineTo(page.x + 14, page.y + 22);
    c.fill();
  }

  /** Along the longest straight of each street in view, wide roads first, and again only a good way off. */
  private streetNames(c: CanvasRenderingContext2D, page: Box, taken: Box[]): void {
    const { frame } = this, size = 11.5 * this.textScale, done = new Map<string, Pair[]>();
    c.font = `700 ${size}px ${FONT}`;
    for (const { points, data: { name }, kind } of [...this.streets.roads.edges].sort((a, b) => b.kind.width - a.kind.width)) {
      if (kind.width < 6 && frame.scale < 1.7) continue;
      const w = c.measureText(name).width;
      let best: { x: number; y: number; long: number; steep: boolean } | null = null;
      for (let i = 0, k = 1; k < points.length; i = k++) {
        const a = points[i], next = points[k];
        if (!a || !next) continue;
        // On for as long as it stays straight.
        while (points[k + 1] && Math.abs(turn(a, next, points[k + 1] as typeof a)) < 0.02) k++;
        const b = points[k] as typeof a, [ax, ay] = frame.at(a.x, a.z), [bx, by] = frame.at(b.x, b.z), steep = Math.abs(by - ay) > Math.abs(bx - ax);
        const x0 = clamp(ax, page.x, page.x + page.w), x1 = clamp(bx, page.x, page.x + page.w), y0 = clamp(ay, page.y, page.y + page.h), y1 = clamp(by, page.y, page.y + page.h), long = Math.hypot(x1 - x0, y1 - y0);
        // Only what is on the sheet, and only streets that run along or across it.
        const level = steep ? x0 === ax && x1 === bx : y0 === ay && y1 === by;
        if (level && Math.min(Math.abs(bx - ax), Math.abs(by - ay)) < 6 && long > (best?.long ?? w + 14)) best = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, long, steep };
      }
      if (!best) continue;
      const { x, y, steep } = best, box: Box = steep ? { x: x - size / 2, y: y - w / 2, w: size, h: w } : { x: x - w / 2, y: y - size / 2, w, h: size };
      if (taken.some((t) => over(t, box)) || (done.get(name) ?? []).some(([px, py]) => Math.hypot(px - x, py - y) < 340)) continue;
      taken.push(box);
      done.set(name, [...(done.get(name) ?? []), [x, y]]);
      c.save();
      c.translate(x, y);
      if (steep) c.rotate(-Math.PI / 2);
      write(c, name, -w / 2, 0, size, '#ffffff', 3.5);
      c.restore();
    }
  }

  private cross(c: CanvasRenderingContext2D, x: number, y: number): void {
    for (const [width, color] of [[6, EDGE], [2.5, '#ffffff']] as const) {
      c.beginPath();
      c.arc(x, y, 11, 0, Math.PI * 2);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        c.moveTo(x + dx * 6, y + dy * 6);
        c.lineTo(x + dx * 18, y + dy * 18);
      }
      c.lineWidth = width;
      c.strokeStyle = color;
      c.stroke();
    }
  }
}

interface Point {
  x: number;
  z: number;
}
/** Sine of the turn from one stretch to the next. */
function turn(a: Point, b: Point, c: Point): number {
  const ux = b.x - a.x, uz = b.z - a.z, vx = c.x - b.x, vz = c.z - b.z;
  return (ux * vz - uz * vx) / (Math.hypot(ux, uz) * Math.hypot(vx, vz) || 1);
}

function write(c: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, color: string, edge = 5): void {
  c.font = `700 ${size}px ${FONT}`;
  c.textBaseline = 'middle';
  c.textAlign = 'left';
  c.lineJoin = 'round';
  c.lineWidth = edge;
  c.strokeStyle = EDGE;
  c.strokeText(text, x, y);
  c.fillStyle = color;
  c.fillText(text, x, y);
}
