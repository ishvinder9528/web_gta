import type { Rng } from '../../core/Rng';
import { CITY } from '../../data/city';
import type { FloraKind } from '../FloraArt';
import type { Building, Pair, Rect } from '../Kit';
import type { Surface } from '../../render/shaders/common';
import type { Folk, Stall } from './Bazaar';
import type { HomeKind } from './Homes';
import { USE, type GroundMap } from './GroundMap';
import { offset, pointAt, type RoadGraph } from './RoadGraph';

interface Recipe {
  weight: number;
  /** `stepped` pulls each upper floor back, leaving terraces. */
  form: string;
  width: number[]; depth: number[]; storeys: number[];
  floor: number;
  wall: string; colors: string[];
  roof: string; roofColors: string[]; rise: number;
  door: string; doorColors: string[];
  /** Chances from 0 to 1. */
  awning: number; awnings: string[]; sign: number; lit: number;
  home?: HomeKind;
  /** Fewest floors worth building. */
  least?: number;
}

export interface District {
  lamp: string;
  /** Attempts per square metre at filling the inside of blocks. */
  fill: number;
  trees: { count: number; kinds: string[] };
  /** Attempts per square metre at leaving a small pile of things in the open. */
  clutter: { count: number; kinds: string[] };
  buildings: Recipe[];
}

export interface Plot extends Rect {
  building: Building;
  stepped: boolean;
  /** Faces a road whose pavement runs along its front. */
  shopfront: boolean;
}

export interface TownPlan {
  plots: Plot[];
  walls: Rect[];
  trees: { at: Pair; kind: FloraKind; wet: boolean }[];
  clutter: { at: Pair; kind: string }[];
  /** What stands along the pavements, and who is at it. */
  stalls: Stall[];
  folk: Folk[];
}

export const DISTRICTS: Record<string, District> = CITY.styles as Record<string, District>;

/** The camera looks down at 36.87 degrees along the diagonal: a metre back in x and z hides this much height. */
export const RISE_PER_METRE = Math.SQRT2 * 0.75;
/** How far back a building could hide a road: further where there are tall flats. */
const LOOK = CITY.look ? 26 : 16;
const LANE_ALLOWANCE = 3.6;

/**
 * Tallest thing that can stand on a rectangle without hiding a road from the camera. Main roads must
 * be clear right across. In lanes a single storey may cover the near half, or they could never be tight.
 */
export function heightLimit(map: GroundMap, r: Rect): number {
  let least = Infinity;
  const march = (x: number, z: number): void => {
    for (let i = 1; i <= LOOK; i++) {
      const use = map.useAt(x - i, z - i);
      if (use !== USE.road && use !== USE.lane) continue;
      least = Math.min(least, (i - 0.8 + (use === USE.lane ? LANE_ALLOWANCE : 0)) * RISE_PER_METRE);
      return;
    }
  };
  for (let x = r.min[0] + 0.25; x < r.max[0]; x += 0.5) march(x, r.min[1]);
  for (let z = r.min[1] + 0.25; z < r.max[1]; z += 0.5) march(r.min[0], z);
  return least;
}

/** The same for the sights: a neighbour may come up to the foot of one, and a little over the wall of its court, but not in front of it. */
export function sightLimit(map: GroundMap, { min: [x0, z0], max: [x1, z1] }: Rect): number {
  let least = Infinity;
  for (const { min: [a0, c0], max: [a1, c1] } of map.sights) {
    // Seen along the diagonal: walk back from the near corner until the two overlap.
    const back = Math.max(x0 - a1, z0 - c1);
    if (back > LOOK || x1 - Math.max(0, back) < a0 || z1 - Math.max(0, back) < c0) continue;
    least = Math.min(least, (Math.max(0, back) + SIGHT_ALLOWANCE) * RISE_PER_METRE);
  }
  return least;
}
const SIGHT_ALLOWANCE = 3;

/** Second and third steps of the layout: buildings along the roads, then behind them, then trees. */
export function planTown(roads: RoadGraph, map: GroundMap, districtAt: (x: number, z: number) => string, rng: Rng, area: Rect): TownPlan {
  const plan: TownPlan = { plots: [], walls: [], trees: [], clutter: [], stalls: [], folk: [] };
  const open = (use: number): boolean => use === USE.open;

  const recipeAt = (x: number, z: number): Recipe | null => {
    const list = DISTRICTS[districtAt(x, z)]?.buildings ?? [];
    let pick = rng.next() * list.reduce((sum, r) => sum + r.weight, 0);
    return list.find((r) => (pick -= r.weight) <= 0) ?? null;
  };
  const between = (range: number[]): number => rng.range(range[0] as number, range[1] as number);

  let lastColor = '';
  const build = (r: Rect, recipe: Recipe, shopfront: boolean): boolean => {
    const room = Math.min(heightLimit(map, r), sightLimit(map, r)) - recipe.rise * (recipe.roof === 'gable' ? 0.6 : 1);
    const [low, high] = recipe.storeys as [number, number];
    const storeys = Math.min(rng.int(low, high), Math.floor(room / recipe.floor));
    if (storeys < (recipe.least ?? 1)) return false;
    const w = r.max[0] - r.min[0];
    const chance = (p: number): boolean => rng.next() < p;
    // Neighbours are built one after another, so this keeps them from matching.
    const color = rng.pick(recipe.colors.filter((c) => c !== lastColor));
    lastColor = color;
    const building: Building = {
      min: r.min, max: r.max, height: storeys * recipe.floor, storeys,
      wall: recipe.wall as Surface, color,
      roof: recipe.roof as Building['roof'], roofColor: rng.pick(recipe.roofColors), rise: recipe.rise,
      door: recipe.door as Building['door'], doorColor: rng.pick(recipe.doorColors),
      windows: Math.max(2, Math.round(w / 2.8)), lit: chance(recipe.lit), tank: chance(0.75),
    };
    if (chance(recipe.awning)) building.awning = rng.pick(recipe.awnings);
    if (chance(recipe.sign)) building.sign = rng.pick(['#2f5f6b', '#8b3f3a', '#3f4d86', '#6b4a86', '#3f6b4d']);
    if (recipe.home) building.home = recipe.home;
    plan.plots.push({ min: r.min, max: r.max, building, stepped: recipe.form === 'stepped' && storeys > 1, shopfront });
    map.mark(r, USE.built);
    return true;
  };

  for (const edge of roads.edges) {
    if (edge.data.kind === 'causeway' || edge.data.kind === 'dirt') continue;
    const edgeOfRoad = edge.kind.width / 2 + edge.kind.pavement;
    for (const side of [-1, 1]) {
      let s = edge.start + 1;
      while (s < edge.end - 6) {
        const p = pointAt(edge.points, s), at = offset(p, side * (edgeOfRoad + 4));
        const recipe = recipeAt(at.x, at.z);
        if (!recipe || p.y > 0 || Math.max(Math.abs(p.tx), Math.abs(p.tz)) < 0.9999) {
          s += 2;
          continue;
        }
        const alongX = Math.abs(p.tx) > 0.5;
        const width = between(recipe.width), depth = between(recipe.depth);
        // Buildings between the camera and the road stand back, so they can be taller without hiding it.
        const out = { x: side * p.tz, z: -side * p.tx }, near = out.x + out.z > 0;
        const setbacks = near && edge.kind.open ? (rng.next() < 0.5 ? [3.2, 0.3] : [0.3, 3.2]) : [0.3];
        let placed = false;
        for (const setback of setbacks) {
          const front = edgeOfRoad + setback, back = front + depth;
          const corners = [offset(pointAt(edge.points, s), side * front), offset(pointAt(edge.points, Math.min(edge.end, s + width)), side * back)] as const;
          const r: Rect = {
            min: [Math.min(corners[0].x, corners[1].x), Math.min(corners[0].z, corners[1].z)],
            max: [Math.max(corners[0].x, corners[1].x), Math.max(corners[0].z, corners[1].z)],
          };
          const across = alongX ? r.max[0] - r.min[0] : r.max[1] - r.min[1];
          if (across < width - 0.1 || !map.every(r, 0, open)) continue;
          placed = build(r, recipe, !near && alongX && edge.kind.pavement > 0);
          if (!placed) continue;
          if (setback > 2 && rng.next() < 0.5) plan.walls.push(gardenWall(r, out, setback));
          break;
        }
        s += placed ? width + (rng.next() < 0.25 ? rng.range(2, 5) : 0.4) : 2;
      }
    }
  }

  const spot = (): Pair => [rng.range(area.min[0], area.max[0]), rng.range(area.min[1], area.max[1])];
  const size = (area.max[0] - area.min[0]) * (area.max[1] - area.min[1]);
  const most = (key: (d: District) => number): number => Math.max(...Object.values(DISTRICTS).map(key));

  const fill = most((d) => d.fill);
  for (let i = 0; i < size * fill; i++) {
    const [x, z] = spot(), d = DISTRICTS[districtAt(x, z)];
    if (!d || rng.next() > d.fill / fill || map.useAt(x, z) !== USE.open) continue;
    const recipe = recipeAt(x, z);
    if (!recipe) continue;
    const w = between(recipe.width), h = between(recipe.depth);
    const r: Rect = { min: [x - w / 2, z - h / 2], max: [x + w / 2, z + h / 2] };
    if (map.every(r, 1.5, open)) build(r, recipe, false);
  }

  const littered = most((d) => d.clutter.count);
  for (let i = 0; i < size * littered; i++) {
    const [x, z] = spot(), d = DISTRICTS[districtAt(x, z)];
    if (!d || rng.next() > d.clutter.count / littered) continue;
    const r: Rect = { min: [x - 1.4, z - 1.4], max: [x + 1.4, z + 1.4] };
    if (!map.every(r, 0.8, open)) continue;
    plan.clutter.push({ at: [x, z], kind: rng.pick(d.clutter.kinds) });
    map.mark(r, USE.built);
  }

  const density = most((d) => d.trees.count);
  for (let i = 0; i < size * density; i++) {
    const [x, z] = spot(), d = DISTRICTS[districtAt(x, z)];
    if (!d || rng.next() > d.trees.count / density) continue;
    let kind = rng.pick(d.trees.kinds) as FloraKind;
    const here: Rect = { min: [x, z], max: [x, z] };
    const shallows = kind === 'mangrove' && !map.isLand(x, z) && ([[-3, 0], [3, 0], [0, -3], [0, 3]] as const).some(([a, b]) => map.isLand(x + a, z + b));
    if (shallows ? !map.every(here, 1, (u) => u === USE.water || u === USE.open) : !map.every(here, 1.2, open)) continue;
    // Tall trees keep off the near side of roads, for the same reason as buildings.
    if (kind !== 'shrub' && Math.min(heightLimit(map, { min: [x - 1.5, z - 1.5], max: [x + 1.5, z + 1.5] }), sightLimit(map, { min: [x, z], max: [x, z] })) < 5) kind = 'shrub';
    if (kind === 'shrub' && !map.isLand(x, z)) continue;
    plan.trees.push({ at: [x, z], kind, wet: shallows });
    map.mark({ min: [x - 0.5, z - 0.5], max: [x + 0.5, z + 0.5] }, USE.built);
  }
  return plan;
}

/** Low wall along the pavement in front of a building that stands back. */
function gardenWall(r: Rect, out: { x: number; z: number }, setback: number): Rect {
  const near = setback - 0.4, far = setback - 0.75;
  return Math.abs(out.x) > 0.5
    ? { min: [r.min[0] - near, r.min[1]], max: [r.min[0] - far, r.max[1] - 1.8] }
    : { min: [r.min[0], r.min[1] - near], max: [r.max[0] - 1.8, r.min[1] - far] };
}
