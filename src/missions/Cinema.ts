import data from '../data/delhi/films.json';
import type { Theatre } from '../world/town/Cinema';
import { FILMS, type Film } from '../world/town/Posters';
import type { Menu, MenuItem } from './Menu';
import type { Mark, Stage } from './Stage';

const REACH = 2.2;

/** An afternoon at the pictures. It costs a ticket and most of three hours, and mends nearly everything. */
export class Cinema {
  readonly theatres: readonly Theatre[];

  constructor(private readonly stage: Stage) {
    this.theatres = stage.world.life?.streets.theatres ?? [];
  }

  get here(): Theatre | null {
    const { stage } = this;
    return stage.ride ? null : this.theatres.find((t) => stage.away(...t.at) < REACH) ?? null;
  }

  get marks(): Mark[] {
    return this.theatres.map((t) => this.stage.mark(...t.at, 'cinema', t.name, 1.4, false));
  }

  open(at: Theatre): Menu {
    const { zoya, life } = this.stage.world, leave: MenuItem = { label: 'Leave', pick: () => null };
    if (life.police.heat.tier > 0) return { title: at.name, text: 'The man at the window looks at you, then at the road behind you. "House full."', items: [leave], back: () => null };
    return {
      title: at.name, text: 'Interval samosas are extra. Nobody has ever found their seat number.', back: () => null,
      items: [...at.showing.flatMap((i): MenuItem[] => {
        const film = FILMS[i];
        return film ? [{ label: film.name, price: data.price, off: zoya.cash < data.price, pick: () => { this.watch(film); return null; } }] : [];
      }), leave],
    };
  }

  watch(film: Film): boolean {
    const { zoya, events, sky } = this.stage.world;
    if (zoya.cash < data.price) return false;
    zoya.cash -= data.price;
    events.emit('cash:spent', { amount: data.price, what: film.name });
    sky.forward(data.hours);
    zoya.health.mend(data.mend);
    this.stage.news(film.review);
    return true;
  }
}
