import RAPIER from '@dimforge/rapier3d-compat';
import type { Guests } from '../ai/StreetLife';
import { outfitNamed } from '../characters/PeopleArt';
import type { PhysicsWorld } from '../physics/PhysicsWorld';
import { CAST } from './MissionData';

export type Extra = Guests['people'][number];

/** People with names, who stand where they always stand. */
export class Cast {
  readonly people: Extra[];

  constructor(physics: PhysicsWorld, heightAt: (x: number, z: number) => number) {
    this.people = CAST.flatMap(({ id, at, heading, outfit }) => {
      if (!at || !outfit) return [];
      const [x, z] = at, y = heightAt(x, z);
      physics.world.createCollider(RAPIER.ColliderDesc.cylinder(0.85, 0.28).setTranslation(x, y + 0.85, z));
      return [{ id, x, y, z, heading: heading ?? 0, outfit: outfitNamed(outfit.name), clip: 'idle' as const }];
    });
  }

  /** Whoever is speaking uses their hands. */
  speak(who: string | null): void {
    for (const p of this.people) p.clip = p.id === who ? 'talk' : 'idle';
  }
}
