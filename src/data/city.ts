import type { Pair } from '../world/Kit';
import kesarCast from './cast.json';
import delhiCast from './delhi/cast.json';
import delhiLook from './delhi/look.json';
import delhiMissions from './delhi/missions.json';
import delhiPickups from './delhi/pickups.json';
import delhiShops from './delhi/shops.json';
import delhiSides from './delhi/sideJobs.json';
import delhiStyles from './delhi/styles.json';
import delhiTown from './delhi/town.json';
import kesarStyles from './districts.json';
import type { Look } from './look';
import kesarMissions from './missions.json';
import kesarPickups from './pickups.json';
import police from './police.json';
import kesarShops from './shops.json';
import kesarSides from './sideJobs.json';
import kesarTown from './town.json';

export type CityId = 'kesar' | 'delhi';

/** What goes wrong on a job, and what things are called, in the words of each city. */
export interface Words {
  chased: string;
  chasedMeter: string;
  chasedLost: string;
  truckBurnt: string;
  truckSunk: string;
  truckLeft: string;
  boatSunk: string;
  boatLeft: string;
  boatBoarded: string;
  waterWay: string;
}

/** Everything that makes one city different from the other. All the rest of the game is shared. */
export interface City {
  id: CityId;
  name: string;
  /** Under the title. */
  about: string;
  town: unknown;
  styles: unknown;
  cast: unknown;
  missions: { rules: typeof kesarMissions.rules; fleet: typeof kesarMissions.fleet; missions: unknown };
  shops: unknown;
  sides: typeof kesarSides;
  pickups: readonly { tool: string; at: number[] }[];
  /** Where she comes round after an arrest or a knockout. */
  station: Pair;
  clinic: Pair;
  words: Words;
  /** Lines that replace those of a lesson. */
  lessons: Record<string, string>;
  /** Its own way with streets, if it has one. */
  look?: Look;
}

export const CITIES: Record<CityId, City> = {
  kesar: {
    id: 'kesar', name: 'Kesar Ghat', about: 'Kesar Ghat, by the river. It has rained for eleven days. Zoya Rane has a coat, a debt and no umbrella.',
    town: kesarTown, styles: kesarStyles, cast: kesarCast, missions: kesarMissions, shops: kesarShops.list, sides: kesarSides, pickups: kesarPickups,
    station: police.arrest.station as Pair, clinic: police.arrest.clinic as Pair, lessons: {},
    words: {
      chased: 'Jammer van', chasedMeter: 'Van', chasedLost: 'The van got away. The breathing sounds even smugger now.',
      truckBurnt: 'The truck has burnt out. Pim walked home, unaware.', truckSunk: 'The truck is in the marsh, with the frogs.', truckLeft: 'You left the truck on its own. Dace did not.',
      boatSunk: 'The boat is at the bottom, with the ledgers.', boatLeft: 'You left the boat, and Dace has it back.', boatBoarded: 'The harbour patrol climbed aboard. They were very wet about it.',
      waterWay: 'Up the river',
    },
  },
  delhi: {
    id: 'delhi', name: 'Delhi', about: 'Delhi, in the monsoon. Every road is a river and every kerb belongs to somebody. Zoya Rane has come to ask whom.',
    town: delhiTown, styles: delhiStyles, cast: delhiCast, missions: delhiMissions, shops: delhiShops, sides: delhiSides as unknown as typeof kesarSides, pickups: delhiPickups,
    look: delhiLook as unknown as Look, station: [175, -229.4], clinic: [-183, 385.6],
    lessons: {
      map: 'Look at the map. Real roads, real names. Only the distances have been sat on.',
      work: 'Nimmo Chachi at Chandni Chowk has work. She also has paranthas, so hurry.',
    },
    words: {
      chased: 'Vohra\'s man', chasedMeter: 'Getaway', chasedLost: 'They got away. Somewhere, a parking receipt is laughing.',
      truckBurnt: 'The truck has burnt out. So has the wedding band.', truckSunk: 'The truck is in the Yamuna, with the trombones.', truckLeft: 'You left the truck on its own. Vohra did not.',
      boatSunk: 'The boat is at the bottom, with the receipts.', boatLeft: 'You left the boat, and Vohra has it back.', boatBoarded: 'Vohra\'s launches climbed aboard. They charged you for the mooring.',
      waterWay: 'Up the river',
    },
  },
};

const KEY = 'monsoon-mile.city';
const known = (id: string | null): id is CityId => id !== null && id in CITIES;

/** From the address, or wherever she was last. Scripted runs begin in Kesar Ghat unless the address says otherwise. */
function chosen(): CityId {
  try {
    const query = new URLSearchParams(globalThis.location?.search ?? ''), asked = query.get('city');
    if (known(asked)) return asked;
    if (typeof document === 'undefined' || (query.has('test') && !query.has('save'))) return 'kesar';
    const last = localStorage.getItem(KEY);
    return known(last) ? last : 'kesar';
  } catch {
    return 'kesar';
  }
}

/** The city of this visit. Going to the other one loads the page again. */
export const CITY: City = CITIES[chosen()];
export const OTHER: City = CITIES[CITY.id === 'kesar' ? 'delhi' : 'kesar'];

export function travel(): void {
  const to = new URL(location.href);
  try {
    localStorage.setItem(KEY, OTHER.id);
    to.searchParams.delete('city');
  } catch {
    // Without storage the address has to remember it.
    to.searchParams.set('city', OTHER.id);
  }
  if (to.href === location.href) location.reload();
  else location.replace(to);
}
