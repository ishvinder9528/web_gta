import type { Vec3 } from '../core/math';
import type { Pose } from '../vehicles/Vehicle';
import type { Pair } from '../world/Kit';
import { MISSIONS, missionSpec, RULES, type CargoSpec, type ClockSpec, type MissionSpec, type Step } from './MissionData';
import type { Mark, Meter, Stage } from './Stage';
import { begin, type Task } from './Tasks';

/** Enough to go back to one step of a mission, even after the game has been closed. */
export interface Checkpoint {
  mission: string;
  step: number;
  at: [number, number, number];
  heading: number;
  /** The mission vehicle she was in, if any. */
  ride: string | null;
  clock: { name: string; left: number } | null;
  cargo: number;
  fleet: { id: string; at: Pair; heading: number }[];
}

interface Running {
  spec: MissionSpec;
  step: number;
  /** Null while the opening words are being said. */
  task: Task | null;
  clock: { spec: ClockSpec; left: number } | null;
  /** Per cent of the cargo that is left. */
  cargo: number;
  checkpoint: Checkpoint;
}

const G = 9.81;

/** Runs the story: which missions are open, the one under way, and what happens when it goes wrong. */
export class Missions {
  readonly done = new Set<string>();
  running: Running | null = null;
  /** The last attempt, while the player decides whether to try again. */
  failed: { spec: MissionSpec; reason: string; checkpoint: Checkpoint } | null = null;
  private pull = { x: 0, z: 0 };
  private before = { x: 0, z: 0 };

  constructor(private readonly stage: Stage) {
    const { events } = stage.world;
    events.on('player:arrested', () => this.fail('Arrested. The constables have your belt and your dignity.'));
    events.on('player:down', () => this.fail('You were knocked out.'));
    events.on('vehicle:impact', ({ id, force }) => {
      const { running } = this, cargo = running?.spec.cargo;
      if (running && cargo && id === stage.ride?.id && this.carrying) running.cargo -= force * cargo.bump;
    });
  }

  /** Whoever has work for her, and what it is. */
  get open(): MissionSpec[] {
    return MISSIONS.filter((m) => !this.done.has(m.id) && m.needs.every((n) => this.done.has(n)));
  }

  offerFrom(giver: string): MissionSpec | null {
    return this.running || this.failed ? null : this.open.find((m) => m.giver === giver) ?? null;
  }

  /** What a checkpoint is in the middle of. */
  nameOf({ mission, step }: Checkpoint): string {
    const { name, steps } = missionSpec(mission);
    return `${name}: ${steps[step]?.text}`;
  }

  start(id: string): void {
    const spec = missionSpec(id), { stage } = this, { here } = stage;
    stage.fleet.storeAll();
    this.failed = null;
    this.running = {
      spec, step: 0, task: null, clock: null, cargo: 100,
      checkpoint: { mission: id, step: 0, at: [here.x, here.y, here.z], heading: stage.world.player.heading, ride: null, clock: null, cargo: 100, fleet: [] },
    };
    this.prepare(spec);
    stage.talk.hush();
    stage.talk.say(spec.intro);
    stage.world.events.emit('mission:started', { id, name: spec.name });
  }

  /** Back to the last checkpoint, or right to the beginning. */
  retry(fromStart = false): void {
    if (!this.failed) return;
    const { checkpoint, spec } = this.failed;
    this.resume(fromStart ? { ...checkpoint, step: 0, clock: null, cargo: 100, fleet: [], ride: null, ...this.beginning(spec) } : checkpoint);
  }

  resume(checkpoint: Checkpoint): void {
    const { stage } = this, spec = missionSpec(checkpoint.mission), [x, y, z] = checkpoint.at;
    this.failed = null;
    stage.talk.hush();
    // Out of whatever she is in first, so that it can be put back where it belongs.
    if (stage.ride) stage.world.driving.eject();
    stage.fleet.storeAll();
    this.running = { spec, step: checkpoint.step, task: null, clock: null, cargo: checkpoint.cargo, checkpoint };
    this.prepare(spec, checkpoint.step === 0);
    for (const { id, at, heading } of checkpoint.fleet) {
      stage.clear(...at, 2.5);
      stage.fleet.place({ vehicle: id, at, heading });
    }
    stage.arrive({ x, y, z }, checkpoint.heading, checkpoint.ride ? stage.fleet.get(checkpoint.ride).vehicle : null);
    const clock = checkpoint.clock && spec.steps.find((s) => s.clock?.name === checkpoint.clock?.name)?.clock;
    if (clock && checkpoint.clock) this.running.clock = { spec: clock, left: checkpoint.clock.left };
    this.settle();
    this.enter(checkpoint.step, false);
  }

  /** Gives up on it for now. The giver will still have it. */
  abandon(): void {
    this.failed = null;
    if (this.running) this.close();
  }

  fail(reason: string): void {
    const { running } = this;
    if (!running) return;
    const { spec, checkpoint } = running;
    this.close();
    this.failed = { spec, reason, checkpoint };
    this.stage.world.events.emit('mission:failed', { id: spec.id, reason });
  }

  step(dt: number): void {
    const { running, stage } = this;
    if (!running) return;
    if (!running.task) {
      if (stage.talk.quiet) this.enter(0);
      return;
    }
    if (running.clock) {
      running.clock.left -= dt;
      if (running.clock.left <= 0) return this.fail(running.clock.spec.late);
    }
    if (running.spec.cargo) this.spill(running, running.spec.cargo, dt);
    if (this.running !== running) return;
    const outcome = running.task.step(dt);
    if (outcome === 'done') {
      if (running.step + 1 < running.spec.steps.length) this.enter(running.step + 1);
      else this.pass(running);
    } else if (outcome) this.fail(outcome.failed);
  }

  get objective(): { title: string; text: string; note: string } | null {
    const { running } = this;
    if (!running) return null;
    const { spec, task, step } = running;
    return { title: spec.name, text: task ? spec.steps[step]?.text ?? '' : spec.about, note: task?.note?.() ?? '' };
  }

  get marks(): Mark[] {
    return this.running?.task?.marks() ?? [];
  }

  get meters(): Meter[] {
    const { running } = this;
    if (!running?.task) return [];
    const { cargo } = running.spec, load = cargo ? [{ name: cargo.name, value: Math.max(0, running.cargo) / 100, good: true }, { name: 'Pull', value: Math.min(1, Math.hypot(this.pull.x, this.pull.z) / G / (cargo.from * 1.6)), good: false }] : [];
    return [...load, ...(running.task.meters?.() ?? [])];
  }

  get clock(): { name: string; left: number; share: number } | null {
    const clock = this.running?.clock;
    return clock ? { name: clock.spec.name, left: Math.max(0, clock.left), share: clock.left / clock.spec.seconds } : null;
  }

  /** What is on board at the moment, for drawing. */
  get load(): { vehicle: string; kind: 'urn' | 'crate' } | null {
    const { running } = this;
    if (!running) return null;
    if (running.spec.cargo) return { vehicle: 'urns', kind: 'urn' };
    return running.task && running.spec.steps.slice(0, running.step).some((s) => s.do === 'use' && s.loads) ? { vehicle: 'skiff', kind: 'crate' } : null;
  }

  private get carrying(): boolean {
    return this.running?.spec.steps[this.running.step]?.do === 'deliver';
  }

  // Steps

  private enter(step: number, fresh = true): void {
    const { running, stage } = this;
    if (!running) return;
    const s = running.spec.steps[step] as Step;
    running.step = step;
    if (s.clock && fresh) running.clock = { spec: s.clock, left: s.clock.seconds };
    else if (s.clock) running.clock ??= { spec: s.clock, left: s.clock.seconds };
    if (fresh && (s.checkpoint || step === 0)) this.record(running, step);
    if (s.say) stage.talk.say(s.say);
    running.task = begin(s, stage);
    stage.world.events.emit('mission:step', { id: running.spec.id, step });
  }

  private record(running: Running, step: number): void {
    const { stage } = this, { ride, here, fleet } = stage, { player } = stage.world, mine = fleet.of(ride);
    const other = ride && !mine ? (ride.spec.wheels ? 'loaner' : 'skiff') : null, spot = ({ position: { x, z } }: Pose): Pair => [x, z];
    const standing = fleet.hands.filter((h) => h.out && !h.foe && h.order?.kind !== 'hunt' && !h.leaving).map((h) => ({ id: h.id, at: spot(h.vehicle.current), heading: h.vehicle.heading }));
    if (ride && other) standing.push({ id: other, at: spot(ride.current), heading: ride.heading });
    // A clock that had nearly run out would make a checkpoint worthless.
    const { clock } = running, left = clock ? Math.max(clock.left, clock.spec.seconds * RULES.clockShare * (1 - step / running.spec.steps.length)) : 0;
    running.checkpoint = {
      mission: running.spec.id, step, at: [here.x, here.y, here.z], heading: ride?.heading ?? player.heading, ride: mine?.id ?? other,
      clock: clock ? { name: clock.spec.name, left } : null, cargo: Math.max(running.cargo, 60), fleet: standing,
    };
  }

  /** What the mission needs before it can begin. */
  private prepare(spec: MissionSpec, vehicles = true): void {
    const { stage } = this, { world } = stage;
    if (vehicles) for (const s of spec.setup ?? []) {
      stage.clear(...s.at, 2.5);
      stage.fleet.place(s);
    }
    world.life.police.paid = spec.paid === true;
    if (spec.weather) world.sky.turn(spec.weather);
    this.settle();
  }

  private beginning(spec: MissionSpec): { at: [number, number, number] } {
    const who = this.stage.world.life.guests?.people.find((p) => p.id === spec.giver), at: Vec3 = who ? { x: who.x + 1.3, y: who.y, z: who.z + 1.3 } : this.stage.here;
    return { at: [at.x, at.y, at.z] };
  }

  private pass(running: Running): void {
    const { spec, cargo } = running, { stage } = this, least = spec.cargo?.least ?? 0;
    const bonus = Math.round(((spec.bonus ?? 0) * Math.max(0, cargo - least)) / (100 - least)), cash = spec.reward + bonus;
    this.done.add(spec.id);
    this.close();
    stage.pay(cash, spec.name);
    stage.talk.say(spec.outro);
    stage.world.events.emit('mission:passed', { id: spec.id, name: spec.name, cash });
  }

  private close(): void {
    this.running = null;
    this.stage.talk.hush();
    this.stage.world.life.police.paid = false;
    this.stage.fleet.retireAll();
  }

  // Cargo

  /** Forgets how fast she was going, so being put somewhere else is not taken for a jolt. */
  private settle(): void {
    this.pull = { x: 0, z: 0 };
    const v = this.stage.ride?.velocity;
    this.before = { x: v?.x ?? 0, z: v?.z ?? 0 };
  }

  private spill(running: Running, cargo: CargoSpec, dt: number): void {
    const { ride } = this.stage;
    if (!ride || !this.carrying || this.stage.fleet.of(ride)?.id !== 'urns') return this.settle();
    // Smoothed over a sixth of a second: urns do not feel a pebble.
    const { x, z } = ride.velocity, k = 1 - Math.exp(-dt / 0.16);
    this.pull.x += ((x - this.before.x) / dt - this.pull.x) * k;
    this.pull.z += ((z - this.before.z) / dt - this.pull.z) * k;
    this.before = { x, z };
    running.cargo -= Math.max(0, Math.hypot(this.pull.x, this.pull.z) / G - cargo.from) * cargo.rate * dt;
    if (running.cargo < cargo.least) this.fail(cargo.lost);
  }
}
