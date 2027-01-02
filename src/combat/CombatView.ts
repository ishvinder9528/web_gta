import type { StreetLife } from '../ai/StreetLife';
import { screenAngle } from '../characters/PlayerSprite';
import type { EventBus } from '../core/EventBus';
import { hexToRgb, type Vec3 } from '../core/math';
import { Rng } from '../core/Rng';
import type { FxLayer } from '../render/Fx';
import { LAYER, type Lamp, type PixelPipeline } from '../render/PixelPipeline';
import { SpriteBatch } from '../render/SpriteBatch';
import type { Frame } from '../render/SpriteRaster';
import { along } from './Combat';
import { Smoke } from './Smoke';
import { drawWeapons, WEAPON_COLORS, WEAPON_DIRECTIONS, type WeaponArt } from './WeaponArt';

const BRASS = '#ffe7a0', FLARE = '#ff6a4a', PALE = '#f3ead0', DUST = '#b9b39a', SMOKE = ['#cfd6cc', '#b7c4bf', '#dde2d6'] as const;
const FLASH_SECONDS = 0.07;
const LYING = 40;
const PUFFS_PER_SECOND = 26;
const HELD_ID = 65001, LYING_IDS = 62000;
/** Further than this from the middle of the view is off screen. */
const REACH = 42;

const sixteenth = (heading: number): number => Math.round((screenAngle(heading) / (Math.PI * 2)) * WEAPON_DIRECTIONS);

/** Draws weapons in the hand, on the ground and in flight, with the flashes, sparks and smoke that go with them. */
export class CombatView {
  readonly art: WeaponArt = drawWeapons();
  readonly lights: Lamp[] = [];
  private readonly held: SpriteBatch;
  private readonly lying: SpriteBatch;
  private readonly rng = new Rng(717);
  private flash: { at: Vec3; left: number } | null = null;
  private kick = 0;
  private owed = 0;

  constructor(private readonly life: StreetLife, { scene, shared, fx, options }: PixelPipeline, events: EventBus) {
    this.held = new SpriteBatch(1, this.art.atlas, [WEAPON_COLORS], shared, 0.8, false);
    this.held.mesh.layers.set(LAYER.hero);
    this.lying = new SpriteBatch(LYING, this.art.atlas, [WEAPON_COLORS], shared, 1.2, true);
    this.lying.mesh.layers.set(LAYER.sprite);
    this.lying.shadow.layers.set(LAYER.spriteShadow);
    scene.add(this.held.mesh, this.lying.mesh, this.lying.shadow);
    events.on('weapon:fired', ({ kick, ...at }) => {
      if (options.flashes) this.flash = { at, left: FLASH_SECONDS };
      this.kick = kick;
      // The empty case hops out to the side.
      fx.burst({ x: at.x - Math.sin(at.heading) * 0.5, y: at.y - 0.1, z: at.z - Math.cos(at.heading) * 0.5 }, 1, BRASS, 1.4, 2.4, 1.6);
    });
    events.on('shot:fired', ({ by, ...at }) => fx.burst(at, by === 'zoya' ? 4 : 5, BRASS, 1.8, 0.8, 2, 2));
    events.on('shot:landed', ({ on, ...at }) => fx.burst(at, on === 'wall' ? 5 : 8, on === 'vehicle' ? BRASS : on === 'wall' ? DUST : PALE, on === 'wall' ? 2 : 3, 1.6, on === 'wall' ? 1.6 : 2.2, 7));
    events.on('blow:landed', ({ heavy, ...at }) => fx.burst(at, heavy ? 14 : 8, heavy ? BRASS : PALE, heavy ? 4 : 2.6, 1.4, heavy ? 2.8 : 2, 5));
    events.on('smoke:burst', (at) => fx.burst(at, 12, PALE, 3, 2, 2.4, 5));
    events.on('pickup:taken', () => {
      const { x, y, z } = life.combat.player.position;
      fx.burst({ x, y: y + 1, z }, 8, BRASS, 1.4, 2.4, 1.8, 4);
    });
  }

  /** `at` is where Zoya is drawn, or null while she is in a vehicle. Call after the street view, which starts the list of glints afresh. */
  update(at: Vec3 | null, dt: number, focus: Vec3, time: number, fx: FxLayer): void {
    const { shots, smoke, combat, pickups } = this.life, { player } = combat, glow = (p: Vec3, color: string, size: number, opacity: number): void => { fx.glints.push({ p, color: hexToRgb(color), size, opacity }); };
    this.lights.length = 0;
    this.hold(at, time);
    // A thumb has no pointer on the street, so a few dots show the way she is about to shoot.
    if (at && combat.thumbs && combat.aiming && player.aim !== null) for (let d = 1.6; d < 8; d += 1.3) glow({ x: at.x + Math.sin(combat.heading) * d, y: at.y + 1, z: at.z + Math.cos(combat.heading) * d }, PALE, 5, 0.55);

    if (this.flash) {
      glow(this.flash.at, BRASS, 34, 1);
      this.lights.push({ position: this.flash.at, radius: 7, color: '#ffd98a' });
      this.flash.left -= dt;
      if (this.flash.left <= 0) this.flash = null;
    }
    for (const { p, v, kind } of shots.flying) {
      if (kind === 'flare') {
        glow({ ...p }, FLARE, 40, 1);
        this.lights.push({ position: { ...p }, radius: 8, color: FLARE });
        fx.puff(p, { x: 0, y: 0.4, z: 0 }, SMOKE[1], 3, 0.6);
        continue;
      }
      glow({ ...p }, BRASS, 9, 1);
      glow({ x: p.x - v.x * 0.012, y: p.y - v.y * 0.012, z: p.z - v.z * 0.012 }, BRASS, 6, 0.6);
    }
    for (const e of shots.embers) {
      const flicker = this.rng.range(0.8, 1), low = Math.min(1, e.left);
      glow({ x: e.x, y: e.y + 0.15, z: e.z }, FLARE, Math.round(46 * flicker * low) + 4, 1);
      this.lights.push({ position: { x: e.x, y: e.y + 0.5, z: e.z }, radius: 7 * flicker * low, color: FLARE });
      if (this.rng.next() < dt * 14) fx.puff(e, { x: 0, y: 1, z: 0 }, SMOKE[1], 5, 1);
    }

    this.owed += smoke.clouds.length * PUFFS_PER_SECOND * dt;
    for (; this.owed >= 1; this.owed--) {
      const c = smoke.clouds[this.rng.int(0, smoke.clouds.length - 1)];
      if (!c) break;
      const a = this.rng.range(0, Math.PI * 2), d = Math.sqrt(this.rng.next()) * Smoke.size(c) * 0.85;
      fx.puff({ x: c.x + Math.cos(a) * d, y: c.y + this.rng.range(0.1, 1.3), z: c.z + Math.sin(a) * d }, { x: Math.cos(a) * 0.25, y: 0, z: Math.sin(a) * 0.25 }, this.rng.pick([...SMOKE]), 30, 1.9);
    }

    let n = 0;
    const lay = (frame: Frame, p: Vec3): void => { if (n < LYING) this.lying.set(n, p.x, p.y, p.z, frame, 0, LYING_IDS + n++); };
    for (const c of combat.canisters) lay(this.art.frame('smoke', Math.floor(c.t * 30)), along(c));
    for (const p of pickups.list) {
      if (p.away > 0 || Math.hypot(p.x - focus.x, p.z - focus.z) > REACH) continue;
      // Turning on the spot, so it is easy to pick out from the clutter.
      const y = p.y + 0.55 + Math.sin(time * 3 + p.x) * 0.08;
      lay(this.art.lying(p.tool, Math.floor(time * 9 + p.z)), { x: p.x, y, z: p.z });
      glow({ x: p.x, y, z: p.z }, BRASS, 30, 0.35);
    }
    this.lying.count = n;
  }

  private hold(at: Vec3 | null, time: number): void {
    const { combat } = this.life, { player, arsenal } = combat, tool = arsenal.current;
    this.held.count = 0;
    if (!at || !tool || player.state !== 'ground' || (combat.swing && !arsenal.tool?.gun)) return;
    const up = combat.aiming, h = up ? combat.heading : player.heading, x = Math.sin(h), z = Math.cos(h);
    // Raised, the gun is out in front. Lowered, it hangs at her right side and swings a little as she runs.
    const out = up ? 0.4 - combat.kick * this.kick : 0.12, side = up ? 0.05 : 0.3, sway = up ? 0 : Math.sin(player.stride * 2.4) * 0.08;
    const lower = arsenal.reloading > 0 && up ? 0.18 + Math.sin(time * 14) * 0.05 : 0, y = at.y + (up ? 1.07 : 0.75) - lower;
    this.held.set(0, at.x + x * (out + sway) - z * side, y, at.z + z * (out + sway) + x * side, this.art.frame(tool, sixteenth(h)), 0, HELD_ID);
    this.held.count = 1;
  }
}
