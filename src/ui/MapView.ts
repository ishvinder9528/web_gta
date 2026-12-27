import { MARK_COLORS, type MarkColors } from '../missions/MarkColors';
import type { MarkKind } from '../missions/Stage';
import { TOWN } from '../world/town/Town';
import { drawHero, drawMark, drawPolice, EDGE, INK, spanOf } from './MapArt';
import type { MapState } from './MiniMap';

const KINDS: Partial<Record<MarkKind, string>> = { story: 'Someone with work', goal: 'Where to go now', item: 'Something to collect', shop: 'Shop', house: 'Safe house', race: 'Race or rival', fare: 'Fare' };
const FONT = 'ui-monospace, Menlo, Consolas, monospace';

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

/** The whole town on one sheet, north up. */
export class MapView {
  colors: MarkColors = MARK_COLORS;
  safe = false;
  textScale = 1;
  open = false;
  private readonly root = document.createElement('div');
  private readonly canvas = document.createElement('canvas');
  private readonly legend = document.createElement('ul');
  private readonly close = document.createElement('p');
  /** Clicked shut. */
  private done = false;

  constructor(parent: HTMLElement, private readonly town: HTMLCanvasElement) {
    this.root.className = 'map';
    this.root.hidden = true;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'Map of Kesar Ghat');
    const title = document.createElement('h2'), foot = document.createElement('footer');
    title.textContent = 'Kesar Ghat';
    foot.append(title, this.legend, this.close);
    this.root.append(this.canvas, foot);
    this.root.addEventListener('click', () => { this.done = true; });
    parent.append(this.root);
  }

  show(state: MapState, keys: string): void {
    this.open = true;
    this.done = false;
    this.root.hidden = false;
    this.close.textContent = `${keys} to close`;
    this.list(state);
    this.draw(state);
  }

  /** True once, when it was clicked away. */
  get dismissed(): boolean {
    return this.done;
  }

  hide(): void {
    this.open = false;
    this.root.hidden = true;
  }

  private list({ marks }: MapState): void {
    const shown = new Set(marks.map((m) => m.kind)), size = 22, ratio = Math.min(2, devicePixelRatio || 1);
    const row = (name: string, draw: (c: CanvasRenderingContext2D) => void): HTMLLIElement => {
      const li = document.createElement('li'), icon = document.createElement('canvas'), c = icon.getContext('2d');
      icon.width = icon.height = size * ratio;
      icon.style.width = icon.style.height = `${size}px`;
      if (c) {
        c.setTransform(ratio, 0, 0, ratio, (size / 2) * ratio, (size / 2) * ratio);
        draw(c);
      }
      li.append(icon, name);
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
    );
  }

  private draw({ here, heading, marks, police }: MapState): void {
    const { canvas } = this, span = spanOf(), ratio = Math.min(2, devicePixelRatio || 1), box = canvas.getBoundingClientRect(), width = Math.max(1, box.width), height = Math.max(1, box.height);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const c = canvas.getContext('2d');
    if (!c) return;
    const scale = Math.min(width / span.width, height / span.depth), left = (width - span.width * scale) / 2, top = (height - span.depth * scale) / 2;
    const at = (x: number, z: number): [number, number] => [left + (x - span.x) * scale, top + (z - span.z) * scale];
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.imageSmoothingQuality = 'high';
    c.drawImage(this.town, left, top, span.width * scale, span.depth * scale);
    c.save();
    c.beginPath();
    c.rect(left, top, span.width * scale, span.depth * scale);
    c.clip();
    c.translate(left - span.x * scale, top - span.z * scale);
    c.scale(scale, scale);
    drawPolice(c, police, scale, this.safe, () => true);
    c.restore();

    const page: Box = { x: left, y: top, w: span.width * scale, h: span.depth * scale }, taken: Box[] = [];
    const write = (text: string, x: number, y: number, size: number, color: string): void => {
      c.font = `700 ${size}px ${FONT}`;
      c.textBaseline = 'middle';
      c.textAlign = 'left';
      c.lineJoin = 'round';
      c.lineWidth = 5;
      c.strokeStyle = EDGE;
      c.strokeText(text, x, y);
      c.fillStyle = color;
      c.fillText(text, x, y);
    };
    const spots = marks.map((m) => ({ m, p: at(m.x, m.z) })), [hx, hy] = at(here.x, here.z);
    taken.push({ x: hx - 12, y: hy - 12, w: 24, h: 24 }, ...spots.map(({ p: [x, y] }) => ({ x: x - 9, y: y - 9, w: 18, h: 18 })));
    for (const { m, p: [x, y] } of [...spots].sort((a, b) => Number(a.m.main) - Number(b.m.main))) drawMark(c, m.kind, x, y, m.main ? 10 : 7, this.colors[m.kind]);
    drawHero(c, hx, hy, 13, Math.PI - heading);

    // Names go where there is room, the most useful first.
    const names = 13 * this.textScale;
    c.font = `700 ${names}px ${FONT}`;
    for (const { m, p: [x, y] } of [...spots].sort((a, b) => Number(b.m.main) - Number(a.m.main))) {
      if (!m.name || m.kind === 'item') continue;
      const fit = fitLabel(x, y, c.measureText(m.name).width, names + 4, m.main ? 15 : 12, taken, page);
      if (!fit) continue;
      taken.push(fit);
      write(m.name, fit.x, fit.y + fit.h / 2, names, INK);
      c.font = `700 ${names}px ${FONT}`;
    }
    // Districts are written large and faint across whatever room is left near their middle.
    const large = Math.max(16, Math.min(26, width / 60)) * this.textScale;
    for (const d of TOWN.districts) {
      const area = d.areas[0];
      if (!area) continue;
      c.font = `700 ${large}px ${FONT}`;
      const w = c.measureText(d.name).width, [mx, my] = at((Math.max(area.min[0], span.x) + Math.min(area.max[0], span.x + span.width)) / 2, (Math.max(area.min[1], span.z) + Math.min(area.max[1], span.z + span.depth)) / 2);
      const spot = [0, -40, 40, -80, 80, -120, 120].map((dy): Box => ({ x: mx - w / 2, y: my + dy - large / 2, w, h: large })).find((b) => !taken.some((t) => over(t, b)));
      if (!spot) continue;
      taken.push(spot);
      write(d.name, spot.x, spot.y + large / 2, large, '#ffd98a');
    }
    write('N', left + 16, top + 34, 18, INK);
    c.beginPath();
    c.moveTo(left + 21, top + 8);
    c.lineTo(left + 28, top + 22);
    c.lineTo(left + 14, top + 22);
    c.fill();
  }
}
