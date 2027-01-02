import type { SoundName } from '../audio/Mixer';
import { CITY } from '../data/city';
import data from '../data/delhi/devotions.json';
import { landmarkArea } from '../world/town/Landmarks';
import type { Rect } from '../world/Kit';
import { TOWN } from '../world/town/Town';
import type { Stage } from './Stage';

interface Deed {
  text: string;
  price?: number;
  lines: string[];
  sound?: SoundName;
  /** Wears a scarf over her hair from now until she leaves. */
  cover?: boolean;
  mend: number;
}

const DEEDS = data.deeds as unknown as Record<string, Deed[]>;

interface Place extends Rect {
  name: string;
  /** Which faith's customs are kept here. */
  kind: string;
  deeds: Deed[];
}

/** What a visitor does at each kind of holy place. It does her good, and the police lose some of their interest. */
export class Devotions {
  /** Her hair is covered. */
  covered = false;
  /** Every holy place where she has stopped for a moment. */
  readonly visited = new Set<string>();
  readonly places: readonly Place[];
  private readonly done = new Map<Deed, number>();
  private at: Place | null = null;
  private clock = 0;
  private told = 0;

  constructor(private readonly stage: Stage) {
    const { look } = CITY, as = data.as as Record<string, string>;
    this.places = !look ? [] : TOWN.landmarks.filter((l) => l.holy).map((l) => {
      const kind = as[l.kind] ?? look.crowds.at[l.kind]?.[0] ?? '';
      return { ...landmarkArea(l), name: l.name ?? 'Holy place', kind, deeds: DEEDS[kind] ?? [] };
    });
  }

  step(dt: number): void {
    this.clock += dt;
    const { x, z } = this.stage.here, { ride } = this.stage;
    const at = ride ? null : this.places.find(({ min, max }) => x > min[0] - 1 && x < max[0] + 1 && z > min[1] - 1 && z < max[1] + 1) ?? null;
    if (at === this.at) return;
    this.at = at;
    if (!at) this.covered = false;
  }

  get here(): Deed | null {
    return this.at?.deeds.find((d) => this.clock - (this.done.get(d) ?? -Infinity) > data.again) ?? null;
  }

  prompt({ text, price }: Deed): string {
    return price ? `${text}, Rs ${price}` : text;
  }

  take(d: Deed): void {
    const { stage } = this, { zoya, events, life } = stage.world, price = d.price ?? 0;
    this.done.set(d, this.clock);
    if (zoya.cash < price) {
      stage.news('Keep your money. Come in anyway.');
      return;
    }
    if (price > 0) {
      zoya.cash -= price;
      events.emit('cash:spent', { amount: price, what: d.text });
    }
    if (d.cover) this.covered = true;
    if (d.sound) events.emit('place:noise', { name: d.sound, x: stage.here.x, z: stage.here.z });
    zoya.health.mend(d.mend);
    const { heat } = life.police;
    if (heat.value > 0) heat.value = Math.max(1, heat.value - data.ease);
    stage.news(d.lines[this.told++ % d.lines.length] as string);
    const { at } = this;
    if (!at || this.visited.has(at.name)) return;
    this.visited.add(at.name);
    stage.news(`${at.name}: ${this.visited.size} of ${this.places.length} holy places visited`);
  }
}
