import type { WeatherId } from '../world/Sky';
import type { SoundName } from '../audio/Mixer';
import type { ToolId } from '../combat/Arsenal';

export type DamageStage = 'sound' | 'loose' | 'smoking' | 'burning' | 'wreck';

export type CrimeKind = 'assault' | 'hitAndRun' | 'carTheft' | 'ramming' | 'explosion' | 'officerHurt' | 'policeRammed' | 'gunfire';

/** Typed publish/subscribe hub. Systems talk through this rather than importing each other. */
export interface GameEvents {
  'player:state': { from: string; to: string };
  'player:footstep': { x: number; y: number; z: number; speed: number; wet: number };
  'player:roll': { x: number; y: number; z: number; wet: number };
  'player:land': { x: number; y: number; z: number; speed: number; wet: number };
  'player:splash': { x: number; y: number; z: number; size: number };
  'player:exhausted': Record<string, never>;
  /** `way` points from the vehicle towards what it hit; `force` is the sudden change of speed in m/s. */
  'vehicle:impact': { id: number; x: number; y: number; z: number; wayX: number; wayZ: number; force: number };
  'vehicle:stage': { id: number; stage: DamageStage };
  'vehicle:exploded': { id: number; x: number; y: number; z: number };
  'vehicle:renewed': { id: number };
  'vehicle:recovered': { reason: 'overturned' | 'sunk' | 'aground' };
  'vehicle:entered': { id: number; name: string };
  'vehicle:left': { id: number; name: string };
  'vehicle:horn': { id: number; x: number; y: number; z: number };
  /** Someone at the wheel gets out in a hurry. `outfit` is the row they are dressed from. */
  'driver:out': { x: number; y: number; z: number; heading: number; outfit: number; why: 'robbed' | 'fire' };
  /** A vehicle, or the player at full tilt, knocks someone over. `by` is the vehicle, or null for the player on foot. */
  'person:hit': { id: number; x: number; y: number; z: number; speed: number; by: number | null };
  /** Something the player did that a witness could report, and a witness getting through to report it. */
  'crime:committed': { kind: CrimeKind; x: number; z: number };
  'crime:reported': { kind: CrimeKind; x: number; z: number; by: number };
  /** The tier the police are answering at has changed. */
  'heat:tier': { tier: number; was: number };
  'player:hurt': { amount: number; left: number };
  /** Out of health. */
  'player:down': { x: number; z: number };
  'player:arrested': { tier: number };
  /** Dragged out of a vehicle by an officer. */
  'player:pulled': Record<string, never>;
  /** Back on her feet, after an arrest or a night at the clinic. `paid` is what it cost. */
  'player:released': { from: 'station' | 'clinic'; paid: number };
  'player:coat': { coat: number };
  /** Put down somewhere else at once, as when a mission starts again. */
  'player:moved': Record<string, never>;
  'mission:started': { id: string; name: string };
  'mission:step': { id: string; step: number };
  'mission:passed': { id: string; name: string; cash: number };
  'mission:failed': { id: string; reason: string };
  /** Something gathered for a mission, or a lantern. */
  'item:taken': { x: number; y: number; z: number; name: string };
  'cash:earned': { amount: number; what: string };
  'cash:spent': { amount: number; what: string };
  'gate:passed': { x: number; z: number; last: boolean };
  'race:count': { left: number };
  /** Good news or bad in one line. */
  'news': { text: string };
  /** Something in the street makes itself heard. */
  'place:noise': { name: SoundName; x: number; z: number };
  'photo:taken': { name: string };
  /** A bus has opened its doors at a stop. */
  'bus:stopped': { x: number; z: number };
  'line:spoken': { who: string; text: string };
  'shot:fired': { x: number; y: number; z: number; by: 'zoya' | 'police'; kind: 'bullet' | 'flare' };
  'shot:landed': { x: number; y: number; z: number; on: 'wall' | 'vehicle' | 'player' | 'person'; by: 'zoya' | 'police' };
  /** Zoya's own weapon goes off. `kick` moves the gun and `shake` the view. */
  'weapon:fired': { x: number; y: number; z: number; heading: number; kick: number; shake: number };
  'weapon:swing': { x: number; y: number; z: number };
  'weapon:reload': { tool: ToolId };
  'weapon:empty': { tool: ToolId };
  'blow:landed': { x: number; y: number; z: number; heavy: boolean };
  'smoke:burst': { x: number; y: number; z: number };
  /** Zoya hurt someone. `out` when that finished them for now. */
  'person:struck': { id: number; x: number; y: number; z: number; out: boolean; officer: boolean };
  'officer:dropped': { x: number; y: number; z: number };
  'pickup:taken': { tool: ToolId; rounds: number; fresh: boolean };
  'sky:weather': { weather: WeatherId };
  /** Thunder follows after `delay` seconds. */
  'sky:lightning': { delay: number };
  'lap:finished': { seconds: number; best: boolean };
}

type Handler<T> = (payload: T) => void;

export class EventBus<E extends object = GameEvents> {
  private readonly handlers = new Map<keyof E, Set<Handler<never>>>();

  on<K extends keyof E>(type: K, handler: Handler<E[K]>): () => void {
    let set = this.handlers.get(type);
    if (!set) this.handlers.set(type, (set = new Set()));
    set.add(handler as Handler<never>);
    return () => set.delete(handler as Handler<never>);
  }

  emit<K extends keyof E>(type: K, payload: E[K]): void {
    const set = this.handlers.get(type);
    if (set) for (const handler of set) (handler as Handler<E[K]>)(payload);
  }
}
