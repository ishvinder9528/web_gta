import traffic from '../data/traffic.json';
import { hasSignals } from '../world/town/RoadPainter';
import type { Junction, RoadGraph } from '../world/town/RoadGraph';

export type Light = 'green' | 'amber' | 'red';

interface Plan {
  /** Which phase each arm belongs to. */
  phaseOf: number[];
  phases: number;
  /** Seconds ahead of the clock, so junctions do not all change together. */
  shift: number;
}

const { green, amber, allRed } = traffic.signals;
const PHASE = green + amber + allRed;

/** Traffic lights. Worked out from the clock alone, so there is no state to go wrong. */
export class Signals {
  time = 0;
  private readonly plans = new Map<Junction, Plan>();

  constructor(roads: RoadGraph) {
    roads.junctions.forEach((j, n) => {
      if (!hasSignals(j)) return;
      // Arms facing each other go together.
      const phaseOf: number[] = [];
      let phases = 0;
      j.arms.forEach((a, i) => {
        const facing = j.arms.findIndex((b, k) => k < i && a.x * b.x + a.z * b.z < -0.7);
        phaseOf.push(facing >= 0 ? (phaseOf[facing] as number) : phases++);
      });
      this.plans.set(j, { phaseOf, phases, shift: (n * 5.3) % (PHASE * phases) });
    });
  }

  get junctions(): Junction[] {
    return [...this.plans.keys()];
  }

  has(j: Junction): boolean {
    return this.plans.has(j);
  }

  /** What drivers arriving by an arm see. Null where there are no lights. */
  light(j: Junction, arm: number): Light | null {
    const plan = this.plans.get(j);
    if (!plan) return null;
    const t = this.into(plan, arm);
    return t < green ? 'green' : t < green + amber ? 'amber' : 'red';
  }

  /** Seconds for which an arm will certainly stay red. 0 when it is not red. */
  redLeft(j: Junction, arm: number): number {
    const plan = this.plans.get(j);
    if (!plan) return 0;
    const t = this.into(plan, arm);
    return t < green + amber ? 0 : PHASE * plan.phases - t;
  }

  /** Seconds since an arm last turned green. */
  private into(plan: Plan, arm: number): number {
    const cycle = PHASE * plan.phases, start = (plan.phaseOf[arm] as number) * PHASE;
    return (((this.time + plan.shift - start) % cycle) + cycle) % cycle;
  }
}
