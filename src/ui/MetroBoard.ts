import { inHindi, speaking, tr } from '../core/Tongue';
import type { MenuItem, TicketBoard } from '../missions/Menu';
import type { Leg } from '../missions/MetroMap';
import { METRO } from '../world/town/Metro';

const { size, river, routes, places } = METRO.map, [WIDE, HIGH] = size as [number, number];
type Side = 'left' | 'right' | 'above' | 'below' | 'upper';
const PLACES = places as unknown as Record<string, [number, number, Side]>;
const SVG = 'http://www.w3.org/2000/svg';

function draw(name: string, attributes: Record<string, string | number>, into?: Element): SVGElement {
  const e = document.createElementNS(SVG, name);
  for (const [k, v] of Object.entries(attributes)) e.setAttribute(k, String(v));
  into?.append(e);
  return e;
}

function make(name: string, kind: string, text = ''): HTMLElement {
  const e = document.createElement(name);
  if (kind) e.className = kind;
  e.textContent = text;
  return e;
}

/** The name of a line on its own colour. Yellow is too light for white letters. */
function chip(name: string, color: string): HTMLElement {
  const e = make('i', '', tr(name));
  e.style.background = color;
  if (name === 'Yellow Line') e.style.color = '#1d2433';
  return e;
}

/** Signs in the Metro carry two scripts: the one the player reads, and the other of Hindi and English. */
const second = (name: string): string => (speaking() === 'en' ? inHindi(name) : name);

const linesAt = (station: string): typeof routes => routes.filter((r, i) => r.stops.includes(station) && routes.findIndex((o) => o.line === r.line && o.stops.includes(station)) === i);

/** The line map on the wall of a station, with the ticket window under it. */
export class MetroBoard {
  /** The name over the entrance. */
  readonly sign: HTMLElement[];
  readonly parts: HTMLElement[];
  readonly start: number;
  private readonly lit = draw('g', { class: 'lit' });
  private readonly map = make('div', 'lines');
  private readonly ticket = make('div', 'ticket');
  private shown: string | null = null;

  constructor(private readonly board: TicketBoard, private readonly buttons: HTMLButtonElement[], private readonly items: readonly MenuItem[]) {
    const { from } = board;
    this.sign = [make('span', '', tr(from)), make('small', '', second(from)), ...linesAt(from).map((r) => chip(r.name, r.color))];
    this.map.append(this.drawing());
    const foot = make('div', 'window'), rest = make('div', 'choices');
    items.forEach((item, i) => {
      const button = buttons[i] as HTMLButtonElement, place = PLACES[item.label];
      if (!place) return rest.append(button);
      button.replaceChildren(make('span', '', tr(item.label)));
      button.setAttribute('aria-label', tr(item.label));
      this.pin(button, place);
    });
    const here = make('p', 'here', tr(from)), at = PLACES[from];
    here.append(make('b', '', tr('You are here')));
    if (at) this.pin(here, at);
    foot.append(this.ticket, rest);
    this.parts = [this.map, foot];
    const first = items.findIndex((i) => !PLACES[i.label]);
    this.start = board.to ? first + (items[first]?.off ? 1 : 0) : Math.max(0, this.nearest(from));
    if (board.to) this.map.classList.add('chosen');
    this.tell(board.to);
  }

  /** The row that is pointed at. Once a station is chosen, the ticket stays as it is. */
  look(i: number): void {
    if (this.board.to) return;
    const name = this.items[i]?.label ?? '';
    this.tell(PLACES[name] ? name : null);
  }

  /** Where the arrow keys lead: the nearest station that way, or the buttons below the map. */
  next(at: number, dx: number, dy: number): number {
    const here = PLACES[this.items[at]?.label ?? ''], first = this.items.findIndex((i) => !PLACES[i.label]), last = this.items.length - 1;
    if (!here) {
      if (dx !== 0) return Math.min(last, Math.max(first, at + dx));
      return dy < 0 && first > 0 ? Math.max(0, this.nearest(this.board.to ?? this.board.from, true)) : at;
    }
    let best = -1, least = Infinity;
    this.items.forEach((item, i) => {
      const p = PLACES[item.label];
      if (!p || i === at) return;
      const x = p[0] - here[0], y = p[1] - here[1], along = x * dx + y * dy, off = Math.abs(x * dy) + Math.abs(y * dx);
      if (along <= 4 || off > along * 2.5) return;
      const far = along + off * 2;
      if (far < least) [best, least] = [i, far];
    });
    if (best >= 0) return best;
    return dy > 0 ? first : at;
  }

  private nearest(name: string, itself = false): number {
    const from = PLACES[name], own = linesAt(name);
    let best = -1, least = Infinity;
    if (from) this.items.forEach((item, i) => {
      const p = PLACES[item.label], near = own.some((r) => r.stops.includes(item.label)) ? 1 : 3, d = p ? Math.hypot(p[0] - from[0], p[1] - from[1]) * near : Infinity;
      if (d < least && (itself || item.label !== name)) [best, least] = [i, d];
    });
    return best;
  }

  private pin(e: HTMLElement, [x, y, side]: [number, number, Side]): void {
    e.classList.add('stop', side);
    e.style.left = `${(x / WIDE) * 100}%`;
    e.style.top = `${(y / HIGH) * 100}%`;
    this.map.append(e);
  }

  private drawing(): SVGElement {
    const svg = draw('svg', { viewBox: `0 0 ${WIDE} ${HIGH}`, 'aria-hidden': 'true' }), all = draw('g', { class: 'all' }, svg);
    draw('path', { d: river, class: 'river' }, all);
    for (const r of routes) draw('path', { d: r.path, stroke: r.color, class: 'track' }, all);
    svg.append(this.lit);
    // Two trains to a line, each running to the end and back.
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) for (const r of routes) {
      const round = 12 + r.stops.length * 4;
      for (const k of [0.15, 0.6]) {
        const train = draw('g', { class: 'train' }, svg);
        draw('rect', { x: -13, y: -5.5, width: 26, height: 11, rx: 4, stroke: r.color }, train);
        for (const x of [-8, -2, 4]) draw('rect', { x, y: -2, width: 4, height: 4, class: 'pane' }, train);
        draw('animateMotion', { path: r.path, dur: `${round}s`, begin: `${-round * k}s`, rotate: 'auto', repeatCount: 'indefinite', calcMode: 'linear', keyPoints: '0;1;0', keyTimes: '0;0.5;1' }, train);
      }
    }
    for (const [name, [x, y]] of Object.entries(PLACES)) {
      const lines = linesAt(name), meets = lines.length > 1;
      draw('circle', { cx: x, cy: y, r: meets ? 10 : 7, class: meets ? 'meet' : 'dot', stroke: meets ? '#1d2433' : (lines[0]?.color ?? '#1d2433') }, svg);
    }
    const key = draw('g', { class: 'key' }, svg);
    routes.filter((r, i) => routes.findIndex((o) => o.line === r.line) === i).forEach((r, i) => {
      draw('path', { d: `M14 ${20 + i * 21} h26`, stroke: r.color, class: 'track' }, key);
      draw('text', { x: 50, y: 25 + i * 21 }, key).textContent = tr(r.name);
    });
    return svg;
  }

  private tell(to: string | null): void {
    if (to === this.shown && this.ticket.childElementCount > 0) return;
    this.shown = to;
    const trip = to ? this.board.trip(to) : null;
    this.map.classList.toggle('going', trip !== null);
    this.lit.replaceChildren(...(trip?.legs ?? []).map((l) => this.ridden(l)));
    this.buttons.forEach((b, i) => b.classList.toggle('way', this.items[i]?.label === to || (trip?.legs.some((l) => l.stops.includes(this.items[i]?.label ?? '')) ?? false)));
    if (!to || !trip) {
      this.ticket.replaceChildren(make('strong', '', tr('Choose your station')));
      return;
    }
    const name = make('strong', '', tr(to)), ride = make('span', 'ride');
    name.append(make('small', '', second(to)));
    trip.legs.forEach((l, i) => {
      if (i > 0) ride.append(make('em', '', tr(`Change at ${l.stops[0]}`)));
      ride.append(chip(l.line, l.color), make('span', '', tr(`towards ${l.towards}`)));
    });
    this.ticket.replaceChildren(name, make('b', '', `Rs ${trip.fare}`), make('b', '', tr(`${trip.minutes} min`)), ride);
  }

  /** The part of a line that is ridden, cut out of its own drawing. */
  private ridden({ stops, color, line }: Leg): SVGElement {
    const route = routes.find((r) => r.name === line && stops.every((s) => r.stops.includes(s))), ends = [stops[0], stops.at(-1)].map((s) => PLACES[s ?? '']);
    const [a, b] = ends;
    return draw('path', { d: route && a && b ? cut(corners(route.path), [a[0], a[1]], [b[0], b[1]]) : '', stroke: color, class: 'track' });
  }
}

type Point = [number, number];

/** The corners of a path made of M, L, H and V. */
function corners(d: string): Point[] {
  const out: Point[] = [];
  for (const [, kind, rest] of d.matchAll(/([MLHV])([^MLHV]*)/g)) {
    const [a = 0, b = 0] = (rest ?? '').trim().split(/\s+/).map(Number), was = out.at(-1) ?? [0, 0];
    out.push(kind === 'H' ? [a, was[1]] : kind === 'V' ? [was[0], a] : [a, b]);
  }
  return out;
}

/** The stretch of a path between two points on it, whichever comes first. */
function cut(path: readonly Point[], a: Point, b: Point): string {
  const along = ([x, y]: Point): number => {
    for (let i = 1; i < path.length; i++) {
      const [x0, y0] = path[i - 1] as Point, [x1, y1] = path[i] as Point, d = Math.hypot(x1 - x0, y1 - y0) || 1, t = ((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / d;
      if (t >= -1 && t <= d + 1 && Math.abs((x - x0) * (y1 - y0) - (y - y0) * (x1 - x0)) / d < 1) return i - 1 + Math.min(1, Math.max(0, t / d));
    }
    return 0;
  };
  const [from, to] = along(a) < along(b) ? [a, b] : [b, a], s = along(from), e = along(to);
  return `M${[from, ...path.filter((_, i) => i > s && i < e), to].map((p) => p.join(' ')).join(' L')}`;
}
