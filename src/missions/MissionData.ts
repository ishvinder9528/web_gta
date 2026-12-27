import castData from '../data/cast.json';
import data from '../data/missions.json';
import type { Pair } from '../world/Kit';
import type { WeatherId } from '../world/Sky';

export interface Line {
  /** Id of someone in cast.json. */
  who: string;
  text: string;
}

export interface ClockSpec {
  name: string;
  seconds: number;
  /** Why it failed, when the time runs out. */
  late: string;
}

/** Where a mission wants a vehicle to stand. */
export interface Standing {
  vehicle: string;
  at: Pair;
  heading: number;
}

/** What every step may have, whatever it asks for. */
interface Common {
  /** The objective, as the player reads it. */
  text: string;
  /** Said as the step begins. */
  say?: Line[];
  /** Starts a countdown, which runs on through later steps. */
  clock?: ClockSpec;
  /** Failing later on brings her back to the start of this step. */
  checkpoint?: boolean;
}

/** How she has to be travelling. */
export type By = 'foot' | 'wheels' | 'boat';
interface Spot {
  at: Pair;
  radius: number;
  by?: By;
}

export type GoStep = Common & Spot & { do: 'go' };
export type TalkStep = Common & { do: 'talk'; who: string; lines: Line[] };
export type BoardStep = Common & { do: 'board'; vehicle: string };
export type CollectStep = Common & { do: 'collect'; items: { kind: ItemKind; name: string; at: Pair }[] };
/** Something that takes a moment to do, at a place or beside a vehicle. */
export type UseStep = Common & { do: 'use'; at?: Pair; vehicle?: string; radius: number; by?: By; label: string; seconds: number; /** Puts the crates aboard. */ loads?: boolean };
export type DeliverStep = Common & { do: 'deliver'; vehicle: string; at: Pair; radius: number };
export type SignalStep = Common & { do: 'signal'; vehicle: string; reach: number; range: number; hides: { at: Pair; heading: number; near: string }[] };
export type ChaseStep = Common & { do: 'chase'; vehicle: string; top: number; lose: number; route: Pair[] };
export type DefendStep = Common & { do: 'defend'; vehicle: string; top: number; route: Pair[]; waves: { from: number; jeeps: number }[] };
export type SteerStep = Common & { do: 'steer'; vehicle: string; radius: number; gates: Pair[]; hunters: (Standing & { from: number })[] };
export type EscapeStep = Common & { do: 'escape'; vehicle: string; beyond: number; seconds: number; at: Pair };
export type Step = GoStep | TalkStep | BoardStep | CollectStep | UseStep | DeliverStep | SignalStep | ChaseStep | DefendStep | SteerStep | EscapeStep;

/** Something that spills when it is thrown about. */
export interface CargoSpec {
  name: string;
  /** Sideways or lengthways pull, in g, at which it starts to spill. */
  from: number;
  /** Per cent lost each second for each g beyond that. */
  rate: number;
  /** Per cent lost for each m/s of a collision. */
  bump: number;
  /** Below this share there is no point in going on. */
  least: number;
  lost: string;
}

export interface MissionSpec {
  id: string;
  name: string;
  giver: string;
  /** Missions that have to be finished first. */
  needs: string[];
  reward: number;
  /** Paid in full if none of the cargo is lost. */
  bonus?: number;
  about: string;
  intro: Line[];
  outro: Line[];
  setup?: Standing[];
  cargo?: CargoSpec;
  weather?: WeatherId;
  /** Oriel has paid the constables to look the other way. */
  paid?: boolean;
  steps: Step[];
}

export type ItemKind = 'pump' | 'belt' | 'coil' | 'urn' | 'crate' | 'jammer' | 'lantern';

export interface FleetSpec {
  id: string;
  model: string;
  color: string;
  /** Outfit of whoever drives it. */
  driver?: string;
}

export interface CastSpec {
  id: string;
  name: string;
  at?: Pair;
  heading?: number;
  outfit?: { name: string };
}

export const RULES = data.rules;
export const MISSIONS = data.missions as unknown as MissionSpec[];
export const FLEET: readonly FleetSpec[] = data.fleet;
export const CAST = castData as unknown as CastSpec[];

export function castMember(id: string): CastSpec {
  const found = CAST.find((c) => c.id === id);
  if (!found) throw new Error(`Nobody called "${id}"`);
  return found;
}

export function missionSpec(id: string): MissionSpec {
  const found = MISSIONS.find((m) => m.id === id);
  if (!found) throw new Error(`No mission called "${id}"`);
  return found;
}
