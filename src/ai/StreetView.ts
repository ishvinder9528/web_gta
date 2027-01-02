import { InstancedMesh, Matrix4, type RawShaderMaterial, type Scene } from 'three';
import { drawPeople, outfitNamed, OUTFITS, PEOPLE_CLIPS, rowFor, streetPalette, wornSheets, type PeopleArt, type PeopleClip } from '../characters/PeopleArt';
import { facing } from '../characters/PlayerSprite';
import type { EventBus } from '../core/EventBus';
import { hexToRgb, lerp, type Vec3 } from '../core/math';
import cfg from '../data/people.json';
import type { FxLayer } from '../render/Fx';
import { MeshBuilder } from '../render/MeshBuilder';
import { LAYER, type PixelPipeline } from '../render/PixelPipeline';
import { SpriteBatch } from '../render/SpriteBatch';
import type { VehicleView } from '../vehicles/VehicleView';
import { SIGNAL } from '../world/Kit';
import type { Folk } from '../world/town/Bazaar';
import { drawEmotes, EMOTE_COLORS, type Emote } from './Emotes';
import type { Person } from './Pedestrians';
import type { Light } from './Signals';
import type { StreetLife } from './StreetLife';
import type { Visitor } from './Visitors';

const PERSON_IDS = 60000, GUEST_IDS = 60900, RIDER_IDS = 60500, EMOTE_IDS = 61000, FOLK_IDS = 61200, VISITOR_IDS = 61300, ACTOR_IDS = 62400;
const MOST_LAYERS = 5;
const MOST_EMOTES = 64;
const MOST_GUESTS = 8;
/** People at the stalls in view at once. */
const MOST_FOLK = 70;
const MOST_VISITORS = 260;
/** Everyone in the parade and a wedding besides. */
const MOST_ACTORS = 120;
/** Further than this from the middle of the view is off screen. */
const REACH = 42;
const LIGHTS: Record<Light, { color: string; lamp: number }> = { red: { color: '#ff5a4a', lamp: 0 }, amber: { color: '#ffb84a', lamp: 1 }, green: { color: '#5af0a0', lamp: 2 } };
const HORN_SECONDS = 0.7;
const HIP_HEIGHT = 0.64;
/** Too busy with their arms, or their balance, to hold an umbrella. */
const ONE_HANDED = new Set<PeopleClip>(['idle', 'walk', 'talk', 'phone']);

/** Draws people, whoever rides the open vehicles, the bubbles over their heads, and the lit traffic lights. */
export class StreetView {
  private readonly art: PeopleArt = drawPeople();
  private readonly crowd: SpriteBatch;
  private readonly emotes: SpriteBatch;
  private readonly bubbles = drawEmotes();
  private readonly directions: number[];
  private readonly lamps = new Map<Light, InstancedMesh>();
  private readonly dry = OUTFITS.map((o) => wornSheets(o, false));
  private readonly wet = OUTFITS.map((o) => wornSheets(o, true));
  private readonly folk: readonly (Folk & { wears: number })[];
  private readonly horns = new Map<number, number>();
  private readonly matrix = new Matrix4();
  private bubblesShown = 0;
  private drawn = 0;

  constructor(private readonly life: StreetLife, private readonly views: readonly VehicleView[], pipeline: PixelPipeline, events: EventBus) {
    const { people } = life.people, { shared, scene, instancedSurface } = pipeline, seats = life.traffic.cars.length + life.police.units.length;
    this.directions = people.map(() => 0);
    this.folk = life.streets.plan.folk.map((f) => ({ ...f, wears: outfitNamed(f.outfit) }));
    this.crowd = new SpriteBatch((people.length + seats + MOST_GUESTS * 2 + MOST_FOLK + MOST_VISITORS + MOST_ACTORS) * MOST_LAYERS, this.art.atlas, streetPalette(), shared, 0.55, false);
    this.emotes = new SpriteBatch(MOST_EMOTES, this.bubbles.atlas, [EMOTE_COLORS], shared, 3, false);
    this.addSprites(scene, this.crowd, true);
    this.addSprites(scene, this.emotes, false);
    for (const light of Object.keys(LIGHTS) as Light[]) this.lamps.set(light, this.lamp(scene, instancedSurface, LIGHTS[light].color));
    events.on('vehicle:horn', ({ id }) => this.horns.set(id, HORN_SECONDS));
  }

  update(alpha: number, dt: number, focus: Vec3, time: number, fx: FxLayer): void {
    const raining = this.life.people.rain > 0.1, seen = (x: number, z: number): boolean => Math.hypot(x - focus.x, z - focus.z) < REACH;
    this.drawn = this.bubblesShown = 0;
    this.life.people.people.forEach((p, i) => {
      if (!p.active || !seen(p.x, p.z)) return;
      const { clip, index } = pose(p, time), d = (this.directions[i] = facing(this.directions[i] as number, p.heading));
      const at = { x: lerp(p.px, p.x, alpha), y: lerp(p.py, p.y, alpha), z: lerp(p.pz, p.z, alpha) };
      this.person(at, p.outfit, clip, index, d, raining, PERSON_IDS + i, i);
      const emote = emoteOf(p, time, this.life.police.spotted);
      if (emote) this.bubble(emote, { ...at, y: at.y + (raining && OUTFITS[p.outfit]?.umbrella && ONE_HANDED.has(clip) ? 2.5 : 2) });
    });
    this.life.guests?.people.slice(0, MOST_GUESTS).forEach((g, i) => {
      if (!seen(g.x, g.z)) return;
      const beat = time * (g.clip === 'talk' ? 1.3 : 0.6) + i * 0.4;
      this.person(g, g.outfit, g.clip, Math.floor((beat - Math.floor(beat)) * PEOPLE_CLIPS[g.clip]), facing(0, g.heading), raining, GUEST_IDS + i, i);
      if (g.clip === 'talk') this.bubble('talk', { x: g.x, y: g.y + 2.1, z: g.z });
    });
    let standing = 0;
    this.folk.forEach((f, i) => {
      if (standing >= MOST_FOLK || !seen(f.x, f.z)) return;
      const beat = time * (f.clip === 'talk' ? 1.1 : 0.55) + i * 0.37;
      this.person({ x: f.x, y: 0, z: f.z }, f.wears, f.clip, Math.floor((beat - Math.floor(beat)) * PEOPLE_CLIPS[f.clip]), facing(0, f.heading), raining, FOLK_IDS + standing++, i);
    });
    let visiting = 0;
    for (const v of this.life.visitors.all()) {
      if (visiting >= MOST_VISITORS) break;
      if (!seen(v.x, v.z)) continue;
      const { clip, index } = visitorPose(v, time);
      this.person({ x: lerp(v.px, v.x, alpha), y: lerp(v.py, v.y, alpha), z: lerp(v.pz, v.z, alpha) }, v.outfit, clip, index, facing(0, v.heading), !v.indoors && this.life.people.rain > 0.1 + v.phase * 0.08, VISITOR_IDS + visiting++, v.phase * 1000);
    }
    let playing = 0;
    for (const [k, a] of (this.life.bustle?.actors ?? []).entries()) {
      if (playing >= MOST_ACTORS || a.hollow || !seen(a.x, a.z)) continue;
      this.person({ x: lerp(a.px, a.x, alpha), y: lerp(a.py, a.y, alpha) + a.up, z: lerp(a.pz, a.z, alpha) }, a.outfit, a.clip, Math.floor((a.beat - Math.floor(a.beat)) * PEOPLE_CLIPS[a.clip]), facing(0, a.heading), raining && !a.holds, ACTOR_IDS + playing++, k);
    }
    for (const view of this.views) {
      const car = this.life.traffic.carOf(view.vehicle), { seat } = view.vehicle.spec;
      const outfit = car?.state === 'driven' ? car.outfit : this.life.police.driverOf(view.vehicle) ?? this.life.guests?.driverOf(view.vehicle) ?? null;
      view.manned = outfit !== null;
      if (!view.root.visible || outfit === null) continue;
      const honk = this.horns.get(view.vehicle.id) ?? 0;
      if (honk > 0) this.horns.set(view.vehicle.id, honk - dt);
      if (honk > 0) this.bubble('horn', view.point(0, view.vehicle.spec.size.height + 0.35, 0));
      if (!seat) continue;
      this.person(view.point(seat[0], seat[1] - HIP_HEIGHT, seat[2]), outfit, 'ride', 0, facing(0, view.vehicle.heading), false, RIDER_IDS + this.drawn, view.vehicle.id);
    }
    this.crowd.count = this.drawn;
    this.emotes.count = this.bubblesShown;
    this.showLights(seen, fx);
  }

  private person(at: Vec3, outfit: number, clip: PeopleClip, index: number, direction: number, raining: boolean, id: number, who: number): void {
    const sheets = ((raining && ONE_HANDED.has(clip) ? this.wet : this.dry)[outfit] ?? []), row = rowFor(outfit, who);
    for (const sheet of sheets) this.crowd.set(this.drawn++, at.x, at.y, at.z, this.art.frame(sheet, clip, index, direction), row, id);
  }

  private bubble(emote: Emote, at: Vec3): void {
    if (this.bubblesShown >= MOST_EMOTES) return;
    this.emotes.set(this.bubblesShown, at.x, at.y, at.z, this.bubbles.frames[emote], 0, EMOTE_IDS + this.bubblesShown);
    this.bubblesShown++;
  }

  private showLights(seen: (x: number, z: number) => boolean, fx: FxLayer): void {
    const count: Record<Light, number> = { red: 0, amber: 0, green: 0 };
    fx.glints.length = 0;
    for (const { x, y, z, junction, arm } of this.life.streets.lights) {
      const light = seen(x, z) ? this.life.signals.light(junction, arm) : null;
      if (!light) continue;
      const { color, lamp } = LIGHTS[light], h = y + (SIGNAL.lamps[lamp] as number);
      this.lamps.get(light)?.setMatrixAt(count[light]++, this.matrix.makeTranslation(x, h, z));
      fx.glints.push({ p: { x, y: h + SIGNAL.lamp / 2, z }, size: 22, color: hexToRgb(color), opacity: 0.6 });
    }
    for (const [light, mesh] of this.lamps) {
      mesh.count = count[light];
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  private lamp(scene: Scene, material: RawShaderMaterial, color: string): InstancedMesh {
    const m = new MeshBuilder(), wide = SIGNAL.half * 2 + 0.08;
    m.box({ x: 0, y: 0, z: 0 }, wide, SIGNAL.lamp, wide, { color, emissive: 1 });
    const mesh = new InstancedMesh(m.build(), material, this.life.streets.lights.length);
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.layers.set(LAYER.sprite);
    scene.add(mesh);
    return mesh;
  }

  private addSprites(scene: Scene, batch: SpriteBatch, shadows: boolean): void {
    batch.mesh.layers.set(LAYER.sprite);
    scene.add(batch.mesh);
    if (!shadows) return;
    batch.shadow.layers.set(LAYER.spriteShadow);
    scene.add(batch.shadow);
  }
}

function visitorPose(v: Visitor, time: number): { clip: PeopleClip; index: number } {
  const clip: PeopleClip = v.doing === 'stand' ? 'idle' : v.doing === 'photo' ? 'phone' : v.doing;
  const t = clip === 'run' ? v.stride / 2.3 : clip === 'walk' ? v.stride / 1.45 : time * (clip === 'talk' ? 1.1 : 0.55) + v.phase;
  return { clip, index: Math.floor((t - Math.floor(t)) * PEOPLE_CLIPS[clip]) };
}

function pose(p: Person, time: number): { clip: PeopleClip; index: number } {
  const speed = Math.hypot(p.vx, p.vz), cycle = (clip: PeopleClip, t: number): { clip: PeopleClip; index: number } =>
    ({ clip, index: Math.floor((t - Math.floor(t)) * PEOPLE_CLIPS[clip]) });
  if (p.mood === 'down') return { clip: 'down', index: 0 };
  if (p.mood === 'reel') return { clip: 'reel', index: 0 };
  if (p.mood === 'tumble') return { clip: 'tumble', index: p.vy > 0 ? 0 : 1 };
  if (p.arms !== 'down' && speed < 2.2) return { clip: p.arms, index: 0 };
  if (p.mood === 'fight' && p.cooldown > cfg.fight.every - 0.35) return { clip: 'shove', index: 0 };
  if (speed > 3) return cycle('run', p.stride / 2.3);
  if (speed > 0.25) return cycle('walk', p.stride / 1.45);
  if (p.calling) return { clip: 'phone', index: 0 };
  if (p.mood === 'chat' && talking(p)) return cycle('talk', time * 1.3 + p.id * 0.37);
  return cycle('idle', time * 0.6 + p.id * 0.29);
}

/** The two take turns. */
const talking = (p: Person): boolean => p.partner !== null && Math.floor(p.time / 2.2) % 2 === (p.id < p.partner.id ? 0 : 1);

function emoteOf(p: Person, time: number, spotted: boolean): Emote | null {
  if (p.mood === 'duty') return p.arms === 'grab' ? 'halt' : !spotted && time % 3 < 1.6 ? 'search' : null;
  if (p.calling) return Math.floor(time * 3) % 2 ? 'phone' : 'phoneRing';
  if (p.mood === 'fight') return 'angry';
  if (p.mood === 'flee' || p.mood === 'dodge') return p.time < 1.2 ? 'alarm' : null;
  return p.mood === 'chat' && talking(p) ? 'talk' : null;
}
