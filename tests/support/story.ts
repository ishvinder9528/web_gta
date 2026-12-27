import type { PhysicsWorld } from '../../src/physics/PhysicsWorld';
import type { Town } from '../../src/world/town/Town';
import { Bot } from './bot';
import { LiveTown } from './streets';
import { makeTown } from './town';

/** One town shared by the tests of a file, and a fresh game in it for each. */
export class Playground {
  private physics: PhysicsWorld | null = null;
  private town: Town | null = null;
  private live: LiveTown | null = null;

  async build(): Promise<void> {
    ({ physics: this.physics, town: this.town } = await makeTown());
  }

  /** A game in which these missions are behind her. */
  open(done: string[] = [], parked: ConstructorParameters<typeof LiveTown>[3] = [], seed = 5): Bot {
    if (!this.physics || !this.town) throw new Error('Build it first');
    const live = this.live = new LiveTown(this.physics, this.town, { x: -212, y: 0.2, z: 348 }, parked, seed), game = live.withStory();
    for (const m of done) game.missions.done.add(m);
    return new Bot(live, game);
  }

  /** Clears the physics world of the last test's vehicles, even when it failed. */
  close(): void {
    for (const v of this.live?.vehicles ?? []) this.physics?.world.removeRigidBody(v.body);
    this.live?.player.setActive(false);
    this.live = null;
  }
}
