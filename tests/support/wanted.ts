import data from '../../src/data/police.json';
import { LiveTown } from './streets';
import { makeTown } from './town';

/** The living town with Zoya already wanted. Traffic and people are optional, to keep a test to the point. */
export async function wantedAt(x: number, z: number, tier: number, { busy = false, seed = 5, parked = [] as { model: string; x: number; z: number; heading: number }[] } = {}): Promise<LiveTown> {
  const { physics, town } = await makeTown(), live = new LiveTown(physics, town, { x, y: 0.2, z }, parked, seed);
  if (busy) live.life.populate(live.here);
  else live.life.traffic.share = 0;
  raise(live, tier);
  return live;
}

export function raise(live: LiveTown, tier: number): void {
  const { heat } = live.life.police;
  heat.value = tier === 0 ? 0 : (data.heat.tiers[tier - 1] as number) + 4;
  heat.look = { coat: live.zoya.coat, vehicle: live.driving.vehicle?.id ?? null };
  heat.seenAt(live.here.x, live.here.z);
}
