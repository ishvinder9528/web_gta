import RAPIER from '@dimforge/rapier3d-compat';
import type { Pedestrians, Person } from '../ai/Pedestrians';
import type { Traffic } from '../ai/Traffic';
import type { PlayerController } from '../characters/PlayerController';
import type { EventBus } from '../core/EventBus';
import { wrapAngle, type Vec3 } from '../core/math';
import data from '../data/weapons.json';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import type { Damage } from '../vehicles/Damage';
import { rotate, type Vehicle } from '../vehicles/Vehicle';
import { Arsenal, FISTS, type Gun, type Melee, type Thrown, type ToolId } from './Arsenal';
import type { Shots } from './Shots';
import type { Smoke } from './Smoke';
import { holyAt, type Holy } from '../world/town/Holy';

/** What the player asks for this step. */
export interface FightIntent {
  /** Where on the ground she is aiming, or null to go by the way she faces. */
  aim: { x: number; z: number } | null;
  /** The button is down, and it went down on this very step. */
  attack: boolean;
  pressed: boolean;
  reload: boolean;
  select: ToolId | null;
  cycle: number;
}

export const NO_FIGHT: FightIntent = { aim: null, attack: false, pressed: false, reload: false, select: null, cycle: 0 };

export interface Swing {
  fists: boolean;
  /** Which blow of the combo. */
  blow: number;
  time: number;
  every: number;
}

/** A canister in the air. */
export interface Canister {
  from: Vec3;
  to: Vec3;
  t: number;
  airtime: number;
}

/** Zoya's side of a fight: aiming, hitting, shooting, throwing and reloading. */
export class Combat {
  readonly arsenal = new Arsenal();
  /** Direction she is aiming in, whether or not she is facing it. */
  heading = 0;
  swing: Swing | null = null;
  /** 1 just after a shot, dying away. Moves the gun, not the aim. */
  kick = 0;
  readonly canisters: Canister[] = [];
  /** Turns her aim onto whoever is after her, when it is already close. */
  assist = false;
  /** Played with thumbs, which cannot point: finds her someone to aim at by itself. */
  thumbs = false;
  /** Whoever she has found that way. */
  target: Person | null = null;
  /** Whether officers are after her at the moment. */
  hunted = false;
  private melee: Melee = FISTS;
  private landed = false;
  private combo = 0;
  private comboLeft = 0;
  private cool = 0;
  private wanted = 0;
  private drawn = 0;
  private burst = 0;
  private burstIn = 0;
  private crimeIn = 0;
  /** The holy place she is in. Tools stay in her bag there, and blows are not struck. */
  sanctuary: Holy | null = null;
  private bagged: ToolId | null = null;
  private remindIn = 0;

  constructor(
    private readonly physics: PhysicsWorld, private readonly events: EventBus, readonly player: PlayerController,
    private readonly people: Pedestrians, private readonly traffic: Traffic, private readonly damage: Damage,
    private readonly shots: Shots, private readonly smoke: Smoke, private readonly holy: readonly Holy[] = [],
  ) {}

  /** Whether officers should treat her as armed. */
  get threatening(): boolean {
    return this.arsenal.tool?.gun !== undefined || this.drawn > 0;
  }

  /** Whether her gun is up. She lowers it to run. */
  get aiming(): boolean {
    return this.arsenal.tool?.gun !== undefined && this.player.state === 'ground' && (!this.player.sprinting || this.drawn > 0);
  }

  /** Call before the player moves. `able` is false in a vehicle, or when she is in no state to fight. */
  step(dt: number, intent: FightIntent, able: boolean, vehicles: readonly Vehicle[]): void {
    const { player, arsenal } = this, p = player.position;
    this.cool = Math.max(0, this.cool - dt);
    this.wanted = intent.pressed ? data.bufferSeconds : Math.max(0, this.wanted - dt);
    this.drawn = Math.max(0, this.drawn - dt);
    this.crimeIn = Math.max(0, this.crimeIn - dt);
    this.kick = Math.max(0, this.kick - dt * 9);
    this.comboLeft = Math.max(0, this.comboLeft - dt);
    this.fly(dt);
    player.aim = null;
    this.remindIn = Math.max(0, this.remindIn - dt);
    this.visit(holyAt(this.holy, p.x, p.z));
    if (this.sanctuary) {
      this.target = this.swing = null;
      this.burst = this.wanted = this.drawn = 0;
      if (able && (intent.pressed || intent.select || intent.cycle !== 0) && this.remindIn === 0) {
        this.remindIn = 2.5;
        this.events.emit('news', { text: 'No fighting in a holy place' });
      }
      return;
    }
    if (!able) {
      this.target = null;
      this.swing = null;
      this.burst = 0;
      return;
    }
    if (intent.select) arsenal.select(intent.select);
    if (intent.cycle !== 0) arsenal.cycle(intent.cycle);
    if (intent.select || intent.cycle !== 0) this.burst = 0;
    if (intent.reload && arsenal.reload()) this.events.emit('weapon:reload', { tool: arsenal.current as ToolId });
    arsenal.step(dt);

    const dx = (intent.aim?.x ?? p.x) - p.x, dz = (intent.aim?.z ?? p.z) - p.z;
    let far = Math.hypot(dx, dz);
    this.heading = far > 0.25 ? Math.atan2(dx, dz) : player.heading;
    const pointing = far > 0.25, firing = intent.attack || this.wanted > 0 || this.burst > 0 || this.drawn > 0;
    this.target = this.thumbs && arsenal.tool?.thrown === undefined ? this.seek(pointing, intent) : null;
    const helped = this.target ? this.lead(this.target) : this.assist && !this.thumbs && arsenal.tool?.thrown === undefined ? this.steady() : null;
    // A target found for her is only turned to once she fires, so that she can still walk where she likes.
    const turned = helped !== null && (pointing || firing || !this.thumbs);
    if (helped && turned) ({ heading: this.heading, far } = helped);
    this.strike(dt, vehicles);
    if (player.state !== 'ground') {
      this.burst = 0;
      return;
    }
    const { tool } = arsenal;
    if (tool?.gun) this.trigger(tool.gun, dt, far, intent);
    else if (tool?.thrown) {
      if (this.wanted > 0 && this.cool === 0) this.toss(tool.thrown, far, intent.aim);
    } else if ((this.wanted > 0 || intent.attack) && this.cool === 0) this.begin(tool?.melee ?? FISTS, tool === null);
    // She turns to what she aims at: always with a gun up, and for the length of a blow without one.
    // With nothing to aim at she faces the way she goes, or she could never turn round.
    if ((this.aiming || this.swing) && (pointing || turned)) player.aim = this.heading;
  }

  /** Puts away whatever she holds as she goes in, and takes it out again as she leaves. */
  private visit(place: Holy | null): void {
    if (place === this.sanctuary) return;
    const { arsenal } = this, was = this.sanctuary;
    this.sanctuary = place;
    if (place && !was) {
      this.bagged = arsenal.current;
      if (arsenal.current) arsenal.select(null);
    }
    if (place) this.events.emit('news', { text: this.hunted ? `${place.name}. The police will not come in` : `${place.name}. Everyone is welcome` });
    else {
      if (this.bagged) arsenal.select(this.bagged);
      this.bagged = null;
    }
  }

  private isFoe(q: Person): boolean {
    return q.mood === 'fight' || (q.officer && this.hunted);
  }

  /** Nothing solid between her and someone. */
  private sees(q: Person, near: number): boolean {
    const p = this.player.position, from = { x: p.x, y: p.y + data.aimHeight, z: p.z };
    return !this.physics.ray(from, { x: (q.x - p.x) / near, y: (q.y - p.y) / near, z: (q.z - p.z) / near }, near - 0.3, undefined, RAPIER.QueryFilterFlags.ONLY_FIXED);
  }

  /** Way and distance to where someone will be by the time a shot gets there. */
  private lead(q: Person): { heading: number; far: number } {
    const p = this.player.position, speed = this.arsenal.tool?.gun?.speed, t = speed ? Math.hypot(q.x - p.x, q.z - p.z) / speed : 0, dx = q.x + q.vx * t - p.x, dz = q.z + q.vz * t - p.z;
    return { heading: Math.atan2(dx, dz), far: Math.hypot(dx, dz) };
  }

  /**
   * Who a thumb means. Pointing, it is whoever is nearest to that line. Otherwise it is the closest foe on any side, or
   * failing that whoever she is facing, but a held trigger never moves on to a bystander by itself.
   */
  private seek(pointing: boolean, { attack, pressed }: FightIntent): Person | null {
    const p = this.player.position, gun = this.arsenal.tool?.gun, reach = gun ? Math.min(gun.range, data.thumbs.reach) : data.thumbs.arm, was = this.target, rad = Math.PI / 180;
    let best: Person | null = null, least = Infinity;
    for (const q of this.people.people) {
      if (!q.active || q.out || q.mood === 'tumble' || q.mood === 'down') continue;
      const near = Math.hypot(q.x - p.x, q.z - p.z), foe = this.isFoe(q);
      if (near > reach || near < 0.3 || (!foe && attack && !pressed && !pointing && q !== was)) continue;
      const off = Math.abs(wrapAngle(Math.atan2(q.x - p.x, q.z - p.z) - this.heading));
      if (pointing ? off > data.thumbs.degrees * rad * (foe ? 1 : 0.5) : !foe && off > data.thumbs.facing * rad) continue;
      // Foes come first, and she does not flit between two who are equally close.
      const score = (pointing ? off * 20 + near * 0.2 : near * (1 + off * 0.25)) * (q === was ? 0.7 : 1) + (foe ? 0 : 100);
      if (score >= least || !this.sees(q, near)) continue;
      least = score;
      best = q;
    }
    return best;
  }

  /** The foe nearest to where she points, and how far off they are. Aims ahead of them if they are running. */
  private steady(): { heading: number; far: number } | null {
    const p = this.player.position;
    let best: { heading: number; far: number } | null = null, least = (data.assist.degrees * Math.PI) / 180;
    for (const q of this.people.people) {
      if (!q.active || q.out || q.mood === 'tumble' || q.mood === 'down' || !this.isFoe(q)) continue;
      const near = Math.hypot(q.x - p.x, q.z - p.z);
      if (near > data.assist.reach || near < 0.3) continue;
      const off = Math.abs(wrapAngle(Math.atan2(q.x - p.x, q.z - p.z) - this.heading));
      if (off >= least) continue;
      // Not through a wall.
      if (!this.sees(q, near)) continue;
      least = off;
      best = this.lead(q);
    }
    return best;
  }

  // Hands and wrench

  private begin(melee: Melee, fists: boolean): void {
    this.combo = this.comboLeft > 0 ? (this.combo + 1) % melee.blows.length : 0;
    this.comboLeft = melee.every + data.comboSeconds;
    this.cool = melee.every;
    this.wanted = 0;
    this.landed = false;
    this.melee = melee;
    this.swing = { fists, blow: this.combo, time: 0, every: melee.every };
    this.events.emit('weapon:swing', { ...this.player.position });
  }

  private strike(dt: number, vehicles: readonly Vehicle[]): void {
    const { swing, melee, player } = this;
    if (!swing) return;
    swing.time += dt;
    if (swing.time >= swing.every || player.state !== 'ground') this.swing = null;
    if (this.landed || swing.time < melee.lands) return;
    this.landed = true;
    const p = player.position, target = this.nearest(melee);
    if (target) {
      const way = Math.atan2(target.x - p.x, target.z - p.z), push = melee.push[swing.blow] ?? 0, last = swing.blow === melee.blows.length - 1;
      this.people.strike(target, { x: Math.sin(way) * push, z: Math.cos(way) * push }, melee.blows[swing.blow] ?? 0, last);
      this.events.emit('blow:landed', { x: target.x, y: target.y + 1.2, z: target.z, heavy: last });
      return;
    }
    const reach = { x: p.x + Math.sin(this.heading) * melee.reach, z: p.z + Math.cos(this.heading) * melee.reach };
    const vehicle = melee.vehicle > 0 ? vehicles.find((v) => Math.abs(v.current.position.y - p.y) < 1.2 && within(v, reach)) : undefined;
    if (!vehicle) return;
    this.damage.hurt(vehicle, melee.vehicle);
    this.shots.holed.set(vehicle.id, 'zoya');
    this.events.emit('blow:landed', { x: reach.x, y: p.y + 0.9, z: reach.z, heavy: false });
  }

  private nearest(melee: Melee): Person | null {
    const p = this.player.position;
    let best: Person | null = null, least = melee.reach;
    for (const q of this.people.people) {
      if (!q.active || q.mood === 'tumble' || q.mood === 'down' || Math.abs(q.y - p.y) > 1 || holyAt(this.holy, q.x, q.z)) continue;
      const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
      if (d >= least || (d > 0.4 && Math.abs(wrapAngle(Math.atan2(dx, dz) - this.heading)) > (melee.arc * Math.PI) / 180)) continue;
      least = d;
      best = q;
    }
    return best;
  }

  // Guns

  private trigger(gun: Gun, dt: number, far: number, intent: FightIntent): void {
    const { arsenal } = this;
    this.burstIn -= dt;
    if (this.burst > 0) {
      if (this.burstIn > 0) return;
      if (arsenal.use()) this.discharge(gun, far);
      else this.burst = 1;
      this.burst--;
      this.burstIn = gun.gap;
      return;
    }
    if (this.cool > 0 || arsenal.reloading > 0) return;
    // An empty gun is filled without asking.
    if (arsenal.loaded(arsenal.current as ToolId) === 0 && arsenal.reload()) this.events.emit('weapon:reload', { tool: arsenal.current as ToolId });
    if ((this.wanted <= 0 && !intent.attack) || arsenal.reloading > 0) return;
    if (arsenal.loaded(arsenal.current as ToolId) === 0) {
      this.wanted = 0;
      this.cool = 0.25;
      if (intent.pressed) this.events.emit('weapon:empty', { tool: arsenal.current as ToolId });
      return;
    }
    this.wanted = 0;
    this.cool = gun.every;
    this.burst = gun.burst;
    this.burstIn = 0;
    this.trigger(gun, 0, far, intent);
  }

  private discharge(gun: Gun, far: number): void {
    const { player } = this, p = player.position, x = Math.sin(this.heading), z = Math.cos(this.heading);
    const chest = { x: p.x, y: p.y + data.aimHeight, z: p.z }, out = 0.75;
    // With a wall right in front of her the muzzle would be inside it.
    const room = this.physics.ray(chest, { x, y: 0, z }, out, player.collider)?.distance ?? out;
    const from = { x: p.x + x * Math.max(0, room - 0.1), y: chest.y, z: p.z + z * Math.max(0, room - 0.1) };
    // Dips towards the middle of whatever she points at, so that low cars are not shot over.
    // A flare is lobbed, to come down on the spot.
    const reach = Math.min(gun.range, Math.max(3, far)), dip = gun.kind === 'flare' ? (0.5 * gun.gravity * (reach / gun.speed) ** 2 - 0.5) / reach : -0.3 / Math.max(9, far);
    this.drawn = data.drawnSeconds;
    this.kick = 1;
    this.shots.shoot(from, { x, y: dip, z }, gun);
    this.events.emit('weapon:fired', { ...from, heading: this.heading, kick: gun.kick, shake: gun.shake });
    this.people.scare(p.x, p.z, data.alarm.people);
    this.traffic.alarm(p.x, p.z, data.alarm.traffic);
    if (this.crimeIn > 0) return;
    this.crimeIn = data.alarm.crimeEvery;
    this.events.emit('crime:committed', { kind: 'gunfire', x: p.x, z: p.z });
  }

  // Smoke

  private toss(thrown: Thrown, far: number, aim: { x: number; z: number } | null): void {
    this.wanted = 0;
    if (!this.arsenal.use()) {
      this.events.emit('weapon:empty', { tool: this.arsenal.current as ToolId });
      return;
    }
    this.cool = thrown.every;
    this.drawn = 0;
    const p = this.player.position, from = { x: p.x, y: p.y + 1.3, z: p.z }, x = Math.sin(this.heading), z = Math.cos(this.heading);
    const wish = aim ? Math.min(thrown.range, Math.max(1, far)) : 6, wall = this.physics.ray(from, { x, y: 0, z }, wish, this.player.collider), d = wall ? Math.max(0.3, wall.distance - 0.4) : wish;
    const floor = this.physics.ray({ x: p.x + x * d, y: p.y + 2, z: p.z + z * d }, { x: 0, y: -1, z: 0 }, 8, this.player.collider);
    this.canisters.push({ from, to: { x: p.x + x * d, y: floor?.point.y ?? p.y, z: p.z + z * d }, t: 0, airtime: thrown.airtime * (0.5 + (0.5 * d) / thrown.range) });
    this.swing = { fists: true, blow: 0, time: 0, every: 0.25 };
    this.landed = true;
    this.events.emit('weapon:swing', { ...p });
  }

  private fly(dt: number): void {
    const thrown = this.thrown;
    for (let i = this.canisters.length - 1; i >= 0; i--) {
      const c = this.canisters[i] as Canister;
      c.t += dt;
      if (c.t < c.airtime) continue;
      this.canisters.splice(i, 1);
      if (holyAt(this.holy, c.to.x, c.to.z, thrown.radius)) continue;
      this.smoke.add(c.to, thrown.radius, thrown.seconds);
      this.events.emit('smoke:burst', { ...c.to });
    }
  }

  private get thrown(): Thrown {
    return (data.tools.find((t) => t.id === 'smoke') as { thrown: Thrown }).thrown;
  }
}

/** Where a canister is, part of the way along its arc. */
export function along({ from, to, t, airtime }: Canister): Vec3 {
  const k = Math.min(1, t / airtime);
  return { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k + Math.sin(k * Math.PI) * airtime * 2.2, z: from.z + (to.z - from.z) * k };
}

/** Whether a point is over a vehicle, seen from above. */
function within(v: Vehicle, at: { x: number; z: number }): boolean {
  const c = v.current.position, q = v.current.rotation, local = rotate({ x: -q.x, y: -q.y, z: -q.z, w: q.w }, { x: at.x - c.x, y: 0, z: at.z - c.z });
  return Math.abs(local.x) < v.spec.size.width / 2 + 0.2 && Math.abs(local.z) < v.spec.size.length / 2 + 0.2;
}
