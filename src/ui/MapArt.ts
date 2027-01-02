import type { Search } from '../missions/Lanterns';
import type { MarkKind } from '../missions/Stage';
import type { Pair } from '../world/Kit';
import type { Police } from '../police/Police';
import { TOWN } from '../world/town/Town';
import type { Streets } from '../world/Area';
import { landmarkArea } from '../world/town/Landmarks';

/** Pixels of the stored picture for each metre of town. */
export const DETAIL = 2;
const SEA = '#14505b', SHORE = '#0c3a44', PLOT = '#27525a', ROAD = '#d9d2b8', LANE = '#a9aa98', DIRT = '#b59a6c', LOT = '#8c9a96', DECK = '#8f7a5c', SIGHT = '#a8705a';
export const HOLY = '#d9a93f';
/** Muted, so that marks stand out on all of them. */
const LAND: Record<string, string> = { terrace: '#4a7a70', bazaar: '#5b7560', ferry: '#466f7c', mill: '#6b6d72', marsh: '#4b7a55', old: '#7a6a55', lutyens: '#4f7d5a', centre: '#6d7a6a', colony: '#4f7468', east: '#66706f', works: '#6b6d72', village: '#5d7350', ridge: '#3f6f4b', lawn: '#548a5c' };
export const INK = '#e9efe2', EDGE = '#0b2c34', LANTERN = '#ffb04a';

/** A rectangle of the world, in metres. */
export interface Span {
  x: number;
  z: number;
  width: number;
  depth: number;
}

export const spanOf = (): Span => {
  const { min, max } = TOWN.play;
  return { x: min[0], z: min[1], width: max[0] - min[0], depth: max[1] - min[1] };
};

/** The fixed part of every map, north up, as one picture for the small map to turn about. */
export function drawTown(streets: Streets): HTMLCanvasElement {
  const { x, z, width, depth } = spanOf(), canvas = document.createElement('canvas');
  canvas.width = width * DETAIL;
  canvas.height = depth * DETAIL;
  const c = canvas.getContext('2d');
  if (!c) return canvas;
  c.setTransform(DETAIL, 0, 0, DETAIL, -x * DETAIL, -z * DETAIL);
  paintTown(c, streets);
  return canvas;
}

/** Water, land, buildings and roads, on a canvas measured in metres. */
export function paintTown(c: CanvasRenderingContext2D, { roads, plan }: Streets): void {
  const { x, z, width, depth } = spanOf();
  c.fillStyle = SEA;
  c.fillRect(x, z, width, depth);
  const box = (r: { min: readonly number[]; max: readonly number[] }, grow = 0): void => {
    const [x0 = 0, z0 = 0] = r.min, [x1 = 0, z1 = 0] = r.max;
    c.fillRect(x0 - grow, z0 - grow, x1 - x0 + grow * 2, z1 - z0 + grow * 2);
  };
  c.fillStyle = SHORE;
  for (const l of TOWN.land) box(l, 2.5);
  for (const d of TOWN.districts) for (const area of d.areas) {
    c.save();
    c.beginPath();
    c.rect(area.min[0], area.min[1], area.max[0] - area.min[0], area.max[1] - area.min[1]);
    c.clip();
    c.fillStyle = LAND[d.style ?? d.id] ?? LAND['ferry'] as string;
    for (const l of TOWN.land) box(l);
    c.restore();
  }
  c.fillStyle = PLOT;
  for (const p of plan.plots) box(p);
  c.fillStyle = DECK;
  for (const l of TOWN.landmarks) if (['jetty', 'ferry'].includes(l.kind)) box(landmarkArea(l));
  // Sights, so that the big ones can be found by their shape.
  for (const l of TOWN.landmarks) if (l.name) {
    c.fillStyle = l.holy ? HOLY : SIGHT;
    box(landmarkArea(l));
  }
  c.fillStyle = LOT;
  for (const p of TOWN.parking) {
    box(p);
    box(p.drive);
  }
  c.lineJoin = c.lineCap = 'round';
  // Casing first and all roads after it, so that junctions stay open. Narrow roads go under wide ones.
  const edges = [...roads.edges].sort((a, b) => a.kind.width - b.kind.width);
  for (const casing of [true, false]) for (const { kind, points, data } of edges) {
    c.beginPath();
    points.forEach((p, i) => (i === 0 ? c.moveTo(p.x, p.z) : c.lineTo(p.x, p.z)));
    c.lineWidth = kind.width + (casing ? 3 : 0);
    c.strokeStyle = casing ? EDGE : data.kind === 'dirt' ? DIRT : kind.open ? ROAD : LANE;
    c.stroke();
  }
}

/** The way to go, on a canvas measured in metres. */
export function drawRoute(c: CanvasRenderingContext2D, here: { x: number; z: number }, line: readonly Pair[], scale: number, color: string): void {
  if (line.length === 0) return;
  c.lineJoin = c.lineCap = 'round';
  for (const [width, style] of [[9, EDGE], [5, color]] as const) {
    c.beginPath();
    c.moveTo(here.x, here.z);
    for (const [x, z] of line) c.lineTo(x, z);
    c.lineWidth = width / scale;
    c.strokeStyle = style;
    c.stroke();
  }
}

/** Circles to search for lanterns, on a canvas measured in metres. */
export function drawSearches(c: CanvasRenderingContext2D, searches: readonly Search[], scale: number): void {
  c.lineWidth = 2.5 / scale;
  c.setLineDash([9 / scale, 6 / scale]);
  c.strokeStyle = LANTERN;
  c.fillStyle = 'rgb(255 176 74 / 20%)';
  for (const { x, z, r } of searches) {
    c.beginPath();
    c.arc(x, z, r, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  }
  c.setLineDash([]);
}

/** One she has lit. */
export function drawLantern(c: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  c.beginPath();
  c.roundRect(x - r * 0.62, y - r * 0.7, r * 1.24, r * 1.6, r * 0.35);
  c.lineWidth = Math.max(2, r * 0.4);
  c.strokeStyle = EDGE;
  c.stroke();
  c.fillStyle = LANTERN;
  c.fill();
  c.fillStyle = EDGE;
  c.fillRect(x - r * 0.4, y - r * 1.15, r * 0.8, r * 0.4);
}

/** The sign for a kind of place, `r` pixels from its middle to its edge. */
export function drawMark(c: CanvasRenderingContext2D, kind: MarkKind, x: number, y: number, r: number, color: string): void {
  const shape = (points: [number, number][]): void => {
    c.beginPath();
    points.forEach(([px, py], i) => (i === 0 ? c.moveTo(x + px * r, y + py * r) : c.lineTo(x + px * r, y + py * r)));
    c.closePath();
  };
  const fill = (): void => {
    c.stroke();
    c.fill();
  };
  c.fillStyle = color;
  c.strokeStyle = EDGE;
  c.lineWidth = Math.max(2, r * 0.45);
  c.lineJoin = 'round';
  switch (kind) {
    case 'story':
      shape([[-0.35, -1.2], [0.35, -1.2], [0.24, 0.3], [-0.24, 0.3]]);
      fill();
      shape([[-0.32, 0.6], [0.32, 0.6], [0.32, 1.2], [-0.32, 1.2]]);
      break;
    case 'goal':
      shape([[0, -1.15], [1.15, 0], [0, 1.15], [-1.15, 0]]);
      break;
    case 'item':
      shape([[0, -0.75], [0.75, 0], [0, 0.75], [-0.75, 0]]);
      break;
    case 'gate':
      shape([[-0.95, -0.9], [0, -0.35], [0.95, -0.9], [0.95, 0.25], [0, 0.9], [-0.95, 0.25]]);
      break;
    case 'shop':
      c.beginPath();
      c.arc(x, y, r * 0.92, 0, Math.PI * 2);
      break;
    case 'house':
      shape([[0, -1.1], [1.05, -0.1], [0.72, -0.1], [0.72, 0.95], [-0.72, 0.95], [-0.72, -0.1], [-1.05, -0.1]]);
      break;
    case 'race':
      shape([[-0.8, -1.1], [1, -0.55], [-0.45, 0.05], [-0.45, 1.2], [-0.8, 1.2]]);
      break;
    case 'pin':
      c.beginPath();
      c.moveTo(x, y + r * 1.25);
      c.lineTo(x - r * 0.8, y - r * 0.05);
      c.arc(x, y - r * 0.4, r * 0.85, Math.PI * 0.86, Math.PI * 0.14);
      c.closePath();
      break;
    case 'metro':
      shape([[-1, 0.95], [-1, -0.95], [-0.5, -0.95], [0, -0.1], [0.5, -0.95], [1, -0.95], [1, 0.95], [0.5, 0.95], [0.5, 0], [0, 0.75], [-0.5, 0], [-0.5, 0.95]]);
      break;
    case 'food':
      shape([[-1, -0.2], [1, -0.2], [0.6, 0.9], [-0.6, 0.9]]);
      fill();
      shape([[-0.6, -0.95], [0.6, -0.95], [0.8, -0.5], [-0.8, -0.5]]);
      break;
    case 'cinema':
      shape([[-1, -0.25], [1, -0.25], [1, 0.95], [-1, 0.95]]);
      fill();
      shape([[-1, -0.5], [0.9, -1.05], [1, -0.7], [-0.9, -0.3]]);
      break;
    case 'fare':
      shape([[-0.8, -1], [0.8, -1], [0, 0], [0.8, 1], [-0.8, 1], [0, 0]]);
      break;
  }
  fill();
}

/** Zoya: an arrow head. `turn` is clockwise from straight up. */
export function drawHero(c: CanvasRenderingContext2D, x: number, y: number, r: number, turn: number): void {
  c.save();
  c.translate(x, y);
  c.rotate(turn);
  c.beginPath();
  c.moveTo(0, -r);
  c.lineTo(r * 0.75, r * 0.85);
  c.lineTo(0, r * 0.4);
  c.lineTo(-r * 0.75, r * 0.85);
  c.closePath();
  c.lineJoin = 'round';
  c.lineWidth = 4;
  c.strokeStyle = EDGE;
  c.stroke();
  c.fillStyle = '#ffffff';
  c.fill();
  c.restore();
}

/** Everyone on duty and what they can see. Expects a canvas measured in metres, x to the east and z to the south. */
export function drawPolice(c: CanvasRenderingContext2D, police: Police, scale: number, safe: boolean, near: (x: number, z: number) => boolean): void {
  const share = police.sightShare, hunting = police.heat.value > 0;
  const seen = [...police.watchers()].filter((w) => near(w.x, w.z));
  c.fillStyle = hunting ? (safe ? 'rgb(255 255 255 / 42%)' : 'rgb(255 84 66 / 44%)') : 'rgb(255 255 255 / 20%)';
  for (const w of seen) {
    // Heading 0 faces +z, which is down the page, and grows towards +x.
    const ahead = Math.PI / 2 - w.heading, half = (w.cone * Math.PI) / 180;
    c.beginPath();
    c.moveTo(w.x, w.z);
    c.arc(w.x, w.z, w.range * share, ahead - half, ahead + half);
    c.closePath();
    c.fill();
  }
  c.lineWidth = 2.5 / scale;
  c.strokeStyle = '#ffffff';
  c.fillStyle = '#1f4fd0';
  for (const w of seen) {
    c.beginPath();
    c.arc(w.x, w.z, 4.5 / scale, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  }
}

