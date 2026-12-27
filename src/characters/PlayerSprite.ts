import { FORWARD, RIGHT } from '../render/PixelGrid';
import { CLIPS, DIRECTIONS, type Clip } from './ZoyaArt';
import type { Combat } from '../combat/Combat';
import type { PlayerController } from './PlayerController';

const HYSTERESIS = 0.12;

/** Sector 0 faces the viewer, 2 faces screen right, 4 faces away. */
export function screenAngle(heading: number): number {
  const x = Math.sin(heading), z = Math.cos(heading);
  return Math.atan2(x * RIGHT.x + z * RIGHT.z, -(x * FORWARD.x + z * FORWARD.z));
}

/** One of eight directions to draw. Holds the current one until clearly past its edge, so diagonals do not flicker. */
export function facing(current: number, heading: number): number {
  const sector = (screenAngle(heading) / (Math.PI * 2)) * DIRECTIONS;
  const off = sector - current - DIRECTIONS * Math.round((sector - current) / DIRECTIONS);
  return Math.abs(off) > 0.5 + HYSTERESIS ? ((Math.round(sector) % DIRECTIONS) + DIRECTIONS) % DIRECTIONS : current;
}

/** Picks clip, frame and direction from the controller's state. */
export class PlayerAnimator {
  direction = 0;
  clip: Clip = 'idle';
  index = 0;

  /** Seated on an open vehicle. */
  ride(heading: number): void {
    this.face(heading);
    this.clip = 'ride';
    this.index = 0;
  }

  private face(heading: number): void {
    this.direction = facing(this.direction, heading);
  }

  /** `held` is a pose that overrides whatever she would be doing. */
  update(player: PlayerController, time: number, held: 'caught' | 'down' | null = null, combat: Combat | null = null): void {
    this.face(player.heading);
    const along = (clip: Clip, t: number): void => {
      this.clip = clip;
      this.index = Math.min(CLIPS[clip] - 1, Math.floor(t * CLIPS[clip]));
    };
    const cycle = (clip: Clip, t: number): void => along(clip, t - Math.floor(t));
    if (held && player.state === 'ground') return along(held, 0);
    if (combat && player.state === 'ground') {
      const { swing } = combat;
      if (swing) {
        const clip = swing.fists ? 'punch' : 'swing', each = CLIPS[clip] / 3, t = Math.min(0.999, swing.time / (swing.every * 0.75));
        this.clip = clip;
        this.index = swing.blow * each + Math.floor(t * each);
        return;
      }
      if (combat.aiming) return player.speed < 0.35 ? along('aim', 0) : cycle('aimWalk', player.stride / 1.65);
    }
    switch (player.state) {
      case 'roll': return along('roll', player.progress);
      case 'vault': return along('vault', player.progress);
      case 'fall': return along('fall', 0);
      case 'swim': return cycle('swim', time * (player.speed > 0.4 ? 1.15 : 0.55));
      case 'ground':
        if (player.speed < 0.35) return cycle('idle', time * 0.7);
        if (player.speed > 4.4) return cycle('run', player.stride / 2.6);
        return cycle('walk', player.stride / 1.65);
    }
  }
}
